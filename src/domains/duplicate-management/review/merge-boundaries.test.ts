import type { DuplicateRecord } from "./duplicate-matching";
import { afterEach, expect, it, vi } from "vitest";
import { bulkMergeDuplicates } from "./duplicate-batch";
import { duplicatePairs } from "./duplicate-matching";
import { mergeNativeDuplicates } from "./native-duplicates";

const actions = vi.hoisted(() => ({ apply: vi.fn(), merge: vi.fn(), exclusions: "[]" }));
vi.mock("./duplicates", () => ({
  applyDuplicateDecision: actions.apply,
  duplicateRecord: (item: Zotero.Item) => ({ id: item.id, libraryID: item.libraryID, data: item.toJSON(), preprint: false }),
}));
vi.mock("../../../services/preferences/prefs", () => ({
  getPref: (key: string, fallback: unknown) => key === "duplicates.nonDuplicatePairs" ? actions.exclusions : fallback,
}));
vi.mock("../../../utils/item-value-refresh", () => ({ redrawItemValues: vi.fn() }));
vi.mock("../../../services/storage/runtime-data-storage", () => ({ recordRuntimeResult: vi.fn() }));

function fixture(data: DuplicateRecord["data"][]) {
  const items = data.map((value, index) => ({
    id: index + 1,
    key: `ABCDEFG${index + 1}`,
    libraryID: 1,
    itemTypeID: 2,
    isEditable: () => true,
    isRegularItem: () => true,
    hasChanged: () => false,
    getNotes: () => [],
    getAttachments: () => [],
    getCreators: () => [],
    getField: () => "",
    setField: vi.fn(),
    toJSON: () => value,
  }));
  const records = items.map(item => ({ id: item.id, libraryID: item.libraryID, preprint: false, data: item.toJSON() }));
  const ids = items.map(item => item.id);
  const plan = { libraryID: 1, strategy: "oldest" as const, groups: [{ ids, snapshots: data.map(d => JSON.stringify(d)) }] };
  vi.stubGlobal("addon", { data: { alive: true } });
  vi.stubGlobal("Zotero", {
    Items: { get: (id: number) => items[id - 1], getAsync: async (ids: number[]) => ids.map(id => items[id - 1]), merge: actions.merge },
    ItemFields: { getID: () => 0 },
    Libraries: { get: () => ({ editable: true }) },
    Promise: { delay: vi.fn() },
  });
  const signal = new AbortController().signal;
  return {
    runBulk: () => bulkMergeDuplicates(duplicatePairs(new Set(ids), records), signal, undefined, undefined, false),
    runNative: () => mergeNativeDuplicates(plan, signal),
  };
}

afterEach(() => {
  actions.exclusions = "[]";
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const paper = { itemType: "journalArticle", DOI: "10.1234/duplicate" } as const;

it.each(["identifier", "exclusion"])("checks the whole component before either merge path writes (%s)", async (why) => {
  if (why === "exclusion")
    actions.exclusions = JSON.stringify([{ libraryID: 1, key1: "ABCDEFG1", key2: "ABCDEFG3" }]);
  const f = fixture([
    { ...paper, extra: "PMID: 1234567" },
    paper,
    { ...paper, extra: why === "identifier" ? "PMID: 1234568" : "" },
  ]);
  expect(await f.runBulk()).toMatchObject({ merged: 0, skipped: 2, errors: [] });
  expect(await f.runNative()).toMatchObject({ merged: 0, skipped: 1, errors: [] });
  expect(actions.apply).not.toHaveBeenCalled();
  expect(actions.merge).not.toHaveBeenCalled();
});

it("does not merge distinct chapters even if Zotero proposes the same group", async () => {
  const book = { itemType: "bookSection", ISBN: "9780306406157" } as const;
  const f = fixture([{ ...book, pages: "1–10", title: "Introduction" }, { ...book, pages: "331–355", title: "Conclusions" }]);
  expect(await f.runNative()).toMatchObject({ merged: 0, skipped: 1 });
  expect(actions.merge).not.toHaveBeenCalled();
});

it("allows a consistent pair through both paths", async () => {
  const f = fixture([paper, paper]);
  expect(await f.runBulk()).toMatchObject({ merged: 1, skipped: 0, errors: [] });
  expect(await f.runNative()).toMatchObject({ merged: 1, skipped: 0, errors: [] });
  expect(actions.apply).toHaveBeenCalledOnce();
  expect(actions.merge).toHaveBeenCalledOnce();
});
