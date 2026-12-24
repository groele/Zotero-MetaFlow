import { afterEach, expect, it, vi } from "vitest";
import { isDirectEntry, isMissingWindowsEntry } from "./cache-entry";

afterEach(() => vi.unstubAllGlobals());

const path = "C:\\Research\\Cache";

it("forces Gecko resolution on the same handle before comparing Windows targets", async () => {
  for (const target of [path, "D:\\Other", "", "\\\\server\\share"]) {
    let resolved = false;
    const entry = {
      path,
      isSymlink: () => false,
      get fileSize() {
        resolved = true;
        return 0;
      },
      get target() {
        return resolved ? target : path;
      },
    };
    vi.stubGlobal("IOUtils", { getFile: async () => entry });
    expect(await isDirectEntry(path)).toBe(target === path);
    expect(resolved).toBe(true);
  }
});

it("rejects missing Windows resolution data and ordinary symbolic links", async () => {
  vi.stubGlobal("IOUtils", { getFile: async () => ({ path, target: path, isSymlink: () => false }) });
  expect(await isDirectEntry(path)).toBe(false);
  vi.stubGlobal("IOUtils", { getFile: async () => ({ isSymlink: () => true }) });
  expect(await isDirectEntry("/tmp/link")).toBe(false);
});

it("distinguishes a dangling Windows entry from a new path", async () => {
  vi.stubGlobal("PathUtils", { parent: () => "C:\\Research" });
  vi.stubGlobal("IOUtils", { getChildren: async () => ["c:/Research/CACHE"] });
  expect(await isMissingWindowsEntry(path)).toBe(false);
  expect(await isMissingWindowsEntry("C:\\Research\\New")).toBe(true);
});

it("does not interpret inaccessible directories as absent", async () => {
  vi.stubGlobal("PathUtils", { parent: () => "C:\\Research" });
  vi.stubGlobal("IOUtils", {
    getChildren: async () => {
      throw new Error("denied");
    },
  });
  await expect(isMissingWindowsEntry(path)).rejects.toThrow("denied");
});
