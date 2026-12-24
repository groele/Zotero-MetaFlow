import { afterEach, expect, it, vi } from "vitest";
import { nativeDuplicateGroups } from "./duplicate-groups";

afterEach(() => vi.unstubAllGlobals());

function host(ids: unknown[], group: (id: number) => unknown[], onScan = () => {}) {
  const search = vi.fn();
  const query = vi.fn();
  class Detector {
    constructor(readonly libraryID: number) {}
    async _findDuplicates() {
      expect(this.libraryID).toBe(42);
      onScan();
    }

    _sets = { findAll: (asIDs: boolean) => asIDs ? ids : [] };
    getSetItemsByItemID = group;
    getSearchObject = search;
  }
  vi.stubGlobal("Zotero", { Duplicates: Detector, DB: { queryAsync: query }, Promise: { delay: vi.fn() } });
  return { search, query };
}

it("reads host groups once without allocating a search or issuing plugin SQL", async () => {
  const group = vi.fn((id: number) => id === 1 ? [1, 4] : [2, 3]);
  const { search, query } = host([1, 2, 3, 4], group);
  expect(await nativeDuplicateGroups(42)).toEqual([[1, 4], [2, 3]]);
  expect(group).toHaveBeenCalledTimes(2);
  expect(search).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();
});

it("returns an empty plan for an empty library", async () => {
  host([], () => []);
  expect(await nativeDuplicateGroups(42)).toEqual([]);
});

it("rejects an unknown detector instead of falling back to a search", async () => {
  vi.stubGlobal("Zotero", { Duplicates: class {} });
  await expect(nativeDuplicateGroups(42)).rejects.toThrow("Unsupported");
});

it("honors cancellation after a native scan", async () => {
  const controller = new AbortController();
  const group = vi.fn(() => [1, 2]);
  host([1, 2], group, () => controller.abort());
  await expect(nativeDuplicateGroups(42, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(group).not.toHaveBeenCalled();
});

it("rejects duplicate, missing and unexpected group IDs", async () => {
  for (const group of [[1, 1], [2], [1, 3], [1, -1]]) {
    host([1, 2], () => group);
    await expect(nativeDuplicateGroups(42)).rejects.toThrow("Inconsistent");
  }
});
