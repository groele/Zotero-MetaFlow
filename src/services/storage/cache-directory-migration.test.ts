import { createHash } from "node:crypto";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const current = "/profile/metaflow-data";
const destination = "/new-cache";
const files = new Map<string, string>();
const links = new Set<string>();
let custom = "";

vi.mock("./service-cache-storage", () => ({ flushServiceCache: vi.fn(), resetServiceCacheSession: vi.fn() }));
vi.mock("../journals/journal-ranking-index", () => ({ flushJournalRankingIndex: vi.fn(), resetJournalRankingIndex: vi.fn() }));
vi.mock("./runtime-data-storage", () => ({ flushRuntimeData: vi.fn(), resetRuntimeDataSession: vi.fn() }));

beforeEach(() => {
  files.clear();
  links.clear();
  custom = "";
  vi.stubGlobal("Zotero", {
    Profile: { dir: "/profile" },
    DataDirectory: { dir: "/data" },
    Prefs: { get: () => custom, set: (_key: string, value: string) => { custom = value; } },
    Utilities: { randomString: () => "fixture" },
  });
  vi.stubGlobal("PathUtils", { join: path.posix.join, normalize: path.posix.normalize, parent: (p: string) => p === "/" ? null : path.posix.dirname(p) });
  vi.stubGlobal("IOUtils", {
    exists: async (p: string) => files.has(p),
    stat: async (p: string) => ({ type: links.has(p) ? "other" : files.has(p) ? "regular" : ["api-cache.json", "api-responses-v1.json", "operation-history-v1.json", "journal-rankings.json", "operation-history.json", "cache-audit.json", "publication-timeline.json", "supplementary-manifest.json", "attachment-recovery.json", "publication-tracking.json"].some(name => path.posix.basename(p).startsWith(name)) ? (() => { throw new DOMException("", "NotFoundError"); })() : "directory", size: files.get(p)?.length || 0 }),
    getFile: async (p: string) => ({ path: p, normalize() {}, isSymlink: () => links.has(p) }),
    readUTF8: async (p: string) => files.get(p)!,
    readJSON: async (p: string) => JSON.parse(files.get(p)!),
    writeJSON: async (p: string, value: unknown) => files.set(p, JSON.stringify(value)),
    computeHexDigest: async (p: string) => createHash("sha256").update(files.get(p)!).digest("hex"),
    makeDirectory: async () => {},
    createUniqueDirectory: async (p: string) => `${p}/.metaflow-migration-test`,
    copy: async (from: string, to: string) => files.set(to, files.get(from)!),
    move: async (from: string, to: string, options?: { noOverwrite?: boolean }) => {
      if (options?.noOverwrite !== false && files.has(to))
        throw new Error("EEXIST");
      files.set(to, files.get(from)!);
      files.delete(from);
    },
    remove: async (p: string) => files.delete(p),
  });
  const api = JSON.stringify({ version: 3, entries: [] });
  files.set(`${current}/api-cache.json`, api);
  files.set(`${current}/operation-history-v1.json`, JSON.stringify({ version: 1, runs: [] }));
});

afterEach(async () => {
  const { resetCacheAuditSession } = await import("./cache-audit");
  resetCacheAuditSession();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("moves verified snapshots into service while retaining original and legacy files", async () => {
  const { switchCacheDirectory } = await import("./cache-directory-migration");
  const parent = vi.spyOn(PathUtils, "parent");
  const source = files.get(`${current}/api-cache.json`);
  await expect(switchCacheDirectory(destination)).resolves.toEqual({ auditSaved: true });
  expect(custom).toBe(destination);
  expect(parent).not.toHaveBeenCalledWith("/");
  expect(files.get(`${destination}/api-cache.json`)).toBe(source);
  expect(files.get(`${current}/api-cache.json`)).toBe(source);
  expect(files.has(`${destination}/operation-history.json`)).toBe(false);
  expect(files.has(`${current}/operation-history-v1.json`)).toBe(true);
  expect(JSON.parse(files.get(`${destination}/cache-audit.json`)!).events[0].action).toBe("directory-changed");
});

it("retains both locations when the destination has different data or its ancestor is linked", async () => {
  const { switchCacheDirectory } = await import("./cache-directory-migration");
  const conflict = JSON.stringify({ version: 3, entries: [["other", {}]] });
  files.set(`${destination}/api-cache.json`, conflict);
  await expect(switchCacheDirectory(destination)).rejects.toThrow("destination-conflict");
  expect(files.get(`${destination}/api-cache.json`)).toBe(conflict);
  links.add(destination);
  await expect(switchCacheDirectory(`${destination}/nested`)).rejects.toThrow("unsafe-path");
  expect(custom).toBe("");
});

it("rolls back files published before an I/O error and queues writers until the rollback ends", async () => {
  const { switchCacheDirectory } = await import("./cache-directory-migration");
  const { cacheMutation } = await import("./cache-mutation");
  files.set(`${current}/operation-history.json`, JSON.stringify({ version: 1, runs: [] }));
  const move = IOUtils.move;
  vi.spyOn(IOUtils, "move").mockImplementation(async (from, to, options) => {
    if (to.endsWith("operation-history.json"))
      throw new Error("disk full");
    return move(from, to, options);
  });
  const result = switchCacheDirectory(destination);
  const writer = cacheMutation(async () => [custom, files.has(`${destination}/api-cache.json`)])();
  await expect(result).rejects.toThrow("io-error");
  await expect(writer).resolves.toEqual(["", false]);
});

it("allows resetting back to the default directory even when the custom directory received newer writes", async () => {
  const { switchCacheDirectory } = await import("./cache-directory-migration");
  await expect(switchCacheDirectory(destination)).resolves.toEqual({ auditSaved: true });
  expect(custom).toBe(destination);
  // Directory switch appended directory-changed to destination/cache-audit.json, making it differ from any stale copy or letting reset migrate cleanly back
  files.set(`${current}/cache-audit.json`, JSON.stringify({ version: 1, events: [] }));
  await expect(switchCacheDirectory("")).resolves.toEqual({ auditSaved: true });
  expect(custom).toBe("");
});

it("restores overwritten default-directory files when reset rollback triggers after a move error", async () => {
  const { switchCacheDirectory } = await import("./cache-directory-migration");
  const originalDefault = JSON.stringify({ version: 3, entries: [["existing", {}]] });
  const updatedCustom = JSON.stringify({ version: 3, entries: [["updated", {}]] });
  custom = destination;
  files.set(`${current}/api-cache.json`, originalDefault);
  files.set(`${destination}/api-cache.json`, updatedCustom);
  files.set(`${destination}/operation-history.json`, JSON.stringify({ version: 1, runs: [] }));
  const move = IOUtils.move;
  vi.spyOn(IOUtils, "move").mockImplementation(async (from, to, options) => {
    if (to === `${current}/operation-history.json`)
      throw new Error("disk full");
    return move(from, to, options);
  });
  await expect(switchCacheDirectory("")).rejects.toThrow("io-error");
  expect(custom).toBe(destination);
  expect(files.get(`${current}/api-cache.json`)).toBe(originalDefault);
});

it("moves tracking locks and file records without changing the original files", async () => {
  const { switchCacheDirectory } = await import("./cache-directory-migration");
  const { trackingEntries } = await import("./tracking-data");
  for (const name of ["publication-tracking.json", "supplementary-manifest.json", "attachment-recovery.json"]) {
    const entries = name.startsWith("publication") ? [{ key: "1:ABCD1234", locks: ["title"] }] : [];
    files.set(`${current}/${name}`, JSON.stringify({ version: 1, entries }));
  }
  await switchCacheDirectory(destination);
  for (const name of ["publication-tracking.json", "supplementary-manifest.json", "attachment-recovery.json"])
    expect(files.get(`${destination}/${name}`)).toBe(files.get(`${current}/${name}`));
  expect(trackingEntries().get("1:ABCD1234")?.locks).toEqual(["title"]);
});
