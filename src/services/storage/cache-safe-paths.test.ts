import { posix } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isFieldProtected } from "../metadata/field-protection";
import { safeDirectory } from "./cache-safe-paths";
import { replaceTracking, TRACKING_FILE, trackingBlocked, trackingEntries } from "./tracking-data";
import { loadTracking } from "./tracking-store";

const profile = "/home/researcher/profile";
const folder = posix.join(profile, "metaflow-data");
const documentPath = posix.join(folder, TRACKING_FILE);
const item = { libraryID: 1, key: "ABCD1234" } as Zotero.Item;
const directories = new Set<string>();
const files = new Map<string, string>();
const links = new Set<string>();
let denied = "";

function checkPath(path: string) {
  if (path === denied)
    throw new DOMException("Access denied", "NotAllowedError");
  if (!directories.has(path) && !files.has(path))
    throw new DOMException("Missing", "NotFoundError");
}

beforeEach(() => {
  directories.clear();
  for (const path of ["/", "/home", "/home/researcher", profile])
    directories.add(path);
  files.clear();
  links.clear();
  denied = "";
  vi.stubGlobal("Zotero", { Profile: { dir: profile }, Prefs: { get: () => undefined } });
  vi.stubGlobal("PathUtils", {
    join: posix.join,
    filename: posix.basename,
    parent: (path: string) => path === "/" ? null : posix.dirname(path),
    normalize(path: string) {
      // Gecko uses realpath on Unix, so even the final path component must exist.
      checkPath(path);
      return posix.normalize(path);
    },
  });
  vi.stubGlobal("IOUtils", {
    async stat(path: string) {
      checkPath(path);
      return { type: directories.has(path) ? "directory" : "regular", size: files.get(path)?.length ?? 0 };
    },
    async getFile(path: string) {
      checkPath(path);
      return { isSymlink: () => links.has(path) };
    },
    async getChildren(path: string) {
      checkPath(path);
      const entries = new Set([...directories, ...files.keys(), ...links]);
      return [...entries].filter(entry => entry !== path && posix.dirname(entry) === path);
    },
    async readUTF8(path: string) {
      checkPath(path);
      return files.get(path);
    },
  });
});

afterEach(() => {
  replaceTracking(new Map());
  vi.unstubAllGlobals();
});

async function expectTrackingBlocked() {
  await loadTracking();
  expect(trackingBlocked()).toBe(true);
  expect(isFieldProtected(item, "title")).toBe(true);
}

describe("publication tracking on POSIX cache paths", () => {
  it("allows title formatting on a fresh profile before the first cache write", async () => {
    await loadTracking();
    expect(trackingBlocked()).toBe(false);
    expect(trackingEntries().size).toBe(0);
    expect(isFieldProtected(item, "title")).toBe(false);
    expect(directories.has(folder)).toBe(false);
  });

  it("preserves all missing components below an existing ancestor", async () => {
    const nested = posix.join(profile, "research", "journal cache", "new");
    await expect(safeDirectory(nested)).resolves.toBe(nested);
  });

  it.each([true, false])("rejects a linked ancestor when the cache directory exists=%s", async (exists) => {
    if (exists)
      directories.add(folder);
    links.add(profile);
    await expect(safeDirectory(folder)).rejects.toThrow();
    await expectTrackingBlocked();
  });

  it("rejects a dangling link in place of a missing cache directory", async () => {
    links.add(folder);
    await expect(safeDirectory(folder)).rejects.toThrow();
    await expectTrackingBlocked();
  });

  it("keeps protection enabled when an ancestor cannot be inspected", async () => {
    directories.add(folder);
    denied = profile;
    await expect(safeDirectory(folder)).rejects.toThrow();
    await expectTrackingBlocked();
  });

  it("keeps protection enabled when the existing tracking file is damaged", async () => {
    directories.add(folder);
    files.set(documentPath, "{");
    await expect(safeDirectory(folder)).resolves.toBe(folder);
    await expectTrackingBlocked();
  });

  it("honors an existing title lock without blocking unrelated fields", async () => {
    directories.add(folder);
    files.set(documentPath, JSON.stringify({ version: 1, entries: [{ key: "1:ABCD1234", locks: ["title"] }] }));
    await loadTracking();
    expect(trackingBlocked()).toBe(false);
    expect(isFieldProtected(item, "title")).toBe(true);
    expect(isFieldProtected(item, "date")).toBe(false);
  });
});
