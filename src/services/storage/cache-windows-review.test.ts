import { createHash } from "node:crypto";
import { win32 } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resetCacheAuditSession } from "./cache-audit";
import { switchCacheDirectory } from "./cache-directory-migration";

vi.mock("./service-cache-storage", () => ({ flushServiceCache: vi.fn(), resetServiceCacheSession: vi.fn() }));
vi.mock("../journals/journal-ranking-index", () => ({ flushJournalRankingIndex: vi.fn(), resetJournalRankingIndex: vi.fn() }));
vi.mock("./runtime-data-storage", () => ({ flushRuntimeData: vi.fn(), resetRuntimeDataSession: vi.fn() }));
vi.mock("../publication-timeline/store", () => ({ flushTimelineStore: vi.fn(), resetTimelineMemoryForTests: vi.fn() }));

// A Windows path model. No NTFS or Gecko APIs are used by the fixture.
const profile = "C:\\Users\\测试 用户\\Profile";
const def = win32.join(profile, "metaflow-data");
const dest = "D:\\期刊 库\\缓存";
const files = new Map<string, string>();
const redirects = new Map<string, string>();
const api = (p: string) => win32.join(p, "api-cache.json");
const history = (p: string) => win32.join(p, "operation-history.json");
const oldValue = JSON.stringify({ version: 3, entries: [["previous", {}]] });
const latest = JSON.stringify({ version: 3, entries: [["current", {}]] });
let custom = "";
let diskFailure = false;
let rollbackFailure = false;
let denied = "";
const missing = () => new DOMException("missing", "NotFoundError");

beforeEach(() => {
  files.clear();
  redirects.clear();
  files.set(api(def), oldValue);
  custom = "";
  diskFailure = rollbackFailure = false;
  denied = "";
  vi.stubGlobal("Zotero", {
    Profile: { dir: profile },
    DataDirectory: { dir: "C:\\Research" },
    Prefs: { get: () => custom, set: (_: string, value: string) => { custom = value; } },
    Utilities: { randomString: () => "review" },
  });
  vi.stubGlobal("PathUtils", {
    join: win32.join,
    normalize: win32.normalize,
    parent: (p: string) => {
      if (/^[a-z]:\\?$/i.test(p))
        throw new Error("volume root has no parent");
      return win32.dirname(p);
    },
  });
  vi.stubGlobal("IOUtils", {
    stat: async (p: string) => {
      if (p === denied)
        throw new DOMException("permission", "NotAllowedError");
      if (redirects.get(p) === "missing")
        throw missing();
      if (files.has(p))
        return { type: "regular", size: files.get(p)!.length };
      if (p.includes(".json"))
        throw missing();
      return { type: "directory", size: 0 };
    },
    getChildren: async (p: string) => [...files.keys(), ...redirects.keys()].filter(f => win32.dirname(f) === p),
    getFile: async (p: string) => {
      let resolved = false;
      return {
        path: p,
        isSymlink: () => false,
        get fileSize() {
          resolved = true;
          return 0;
        },
        get target() { return resolved ? redirects.get(p) ?? p : p; },
      };
    },
    exists: async (p: string) => files.has(p),
    makeDirectory: vi.fn(),
    createUniqueDirectory: async (p: string) => win32.join(p, ".stage"),
    readJSON: async (p: string) => JSON.parse(files.get(p)!),
    writeJSON: async (p: string, value: unknown) => files.set(p, JSON.stringify(value)),
    computeHexDigest: async (p: string) => createHash("sha256").update(files.get(p)!).digest("hex"),
    copy: async (from: string, to: string) => files.set(to, files.get(from)!),
    move: async (from: string, to: string, options?: { noOverwrite?: boolean }) => {
      if ((diskFailure && to === history(def)) || (rollbackFailure && from.endsWith(".backup")))
        throw new Error("simulated I/O failure");
      if (files.has(to) && options?.noOverwrite)
        throw new Error("file exists");
      files.set(to, files.get(from)!);
      files.delete(from);
    },
    remove: async (p: string) => files.delete(p),
  });
});

afterEach(() => {
  resetCacheAuditSession();
  vi.unstubAllGlobals();
});

it("moves across drive letters with spaces and CJK names, preserves the source, and resets", async () => {
  await expect(switchCacheDirectory(dest)).resolves.toEqual({ auditSaved: true });
  expect(custom).toBe(dest);
  expect(files.get(api(def))).toBe(oldValue);
  expect(files.get(api(dest))).toBe(oldValue);
  files.set(api(dest), latest);
  await switchCacheDirectory("");
  expect(custom).toBe("");
  expect(files.get(api(def))).toBe(latest);
  expect(files.get(api(dest))).toBe(latest);
});

it.each(["D:\\", "\\\\server\\share", "c:\\RESEARCH\\Storage\\papers", "C:\\Research", "D:\\folder\\..\\cache"])("rejects invalid or protected location %s", async (path) => {
  await expect(switchCacheDirectory(path)).rejects.toThrow("unsafe-path");
  expect(custom).toBe("");
  expect(files.get(api(def))).toBe(oldValue);
});

it.each([dest, win32.dirname(dest), api(dest), `${api(dest)}.bak`, `${api(dest)}.tmp`])("rejects redirected entries %s", async (path) => {
  redirects.set(path, "E:\\Elsewhere");
  if (path.includes(".json"))
    files.set(path, oldValue);
  await expect(switchCacheDirectory(dest)).rejects.toThrow("unsafe-path");
  expect(custom).toBe("");
  expect(files.get(api(def))).toBe(oldValue);
});

it("rejects a dangling destination file even when stat reports it missing", async () => {
  redirects.set(history(dest), "missing");
  await expect(switchCacheDirectory(dest)).rejects.toThrow("unsafe-path");
  expect(custom).toBe("");
  expect(files.has(api(dest))).toBe(false);
});

it("keeps a conflicting destination and leaves the selected directory unchanged", async () => {
  files.set(api(dest), latest);
  await expect(switchCacheDirectory(dest)).rejects.toThrow("destination-conflict");
  expect(files.get(api(dest))).toBe(latest);
  expect(custom).toBe("");
});

it("retains the selected directory when an ancestor cannot be read", async () => {
  denied = win32.dirname(dest);
  await expect(switchCacheDirectory(dest)).rejects.toThrow("io-error");
  expect(custom).toBe("");
  expect(files.has(api(dest))).toBe(false);
});

it.each([false, true])("keeps previous data after a partial reset, including a failed restore (%s)", async (failedRestore) => {
  custom = dest;
  files.set(api(dest), latest);
  files.set(history(dest), JSON.stringify({ version: 1, runs: [] }));
  diskFailure = true;
  rollbackFailure = failedRestore;
  await expect(switchCacheDirectory("")).rejects.toThrow("io-error");
  expect(custom).toBe(dest);
  expect(files.get(api(dest))).toBe(latest);
  const recovery = win32.join(def, ".stage", "0.backup");
  expect(files.get(failedRestore ? recovery : api(def))).toBe(oldValue);
  if (!failedRestore)
    expect(files.has(recovery)).toBe(false);
});
