import { afterEach, describe, expect, it, vi } from "vitest";
import { canUndoLastBatch, undoLastBatch } from "./batch-undo";

describe("batch-undo", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reverts saved field and creator changes when current values still match post-batch values, and skips manually edited fields", async () => {
    const fields = new Map<string, string>([
      ["title", "Normalized Title After Batch"],
      ["publicationTitle", "Manually Edited By User After Batch"],
    ]);
    let creators = [{ firstName: "Jane", lastName: "Doe", creatorType: "author" }];
    const saveTx = vi.fn(async () => {});
    const item = {
      id: 101,
      deleted: false,
      itemType: "journalArticle",
      isRegularItem: () => true,
      isEditable: () => true,
      getField: (field: string) => fields.get(field) || "",
      setField: (field: string, value: string) => { fields.set(field, value); },
      getCreators: () => creators,
      setCreators: (next: typeof creators) => { creators = next; },
      toJSON: () => ({ creators }),
      saveTx,
    };
    vi.stubGlobal("Zotero", {
      Items: { get: (id: number) => (id === 101 ? item : undefined) },
      ItemTypes: { getID: () => 1 },
      ItemFields: { getID: () => 1, isValidForType: () => true },
    });
    vi.stubGlobal("addon", {
      data: { alive: false },
      runner: {
        exclusive: async (fn: () => Promise<unknown>) => fn(),
      },
    });

    const result: any = {
      changes: [
        {
          itemID: 101,
          ruleID: "correct-title-sentence-case",
          field: "title",
          before: "ORIGINAL RAW TITLE",
          after: "Normalized Title After Batch",
          saved: true,
        },
        {
          itemID: 101,
          ruleID: "correct-publication-title-case",
          field: "publicationTitle",
          before: "Original Journal",
          after: "Normalized Journal",
          saved: true,
        },
        {
          itemID: 101,
          ruleID: "correct-creators-case",
          field: "creators",
          before: [{ firstName: "JANE", lastName: "DOE", creatorType: "author" }],
          after: [{ firstName: "Jane", lastName: "Doe", creatorType: "author" }],
          saved: true,
        },
      ],
    };

    expect(canUndoLastBatch(result)).toBe(true);
    const outcome = await undoLastBatch(result);
    expect(outcome).toEqual({ restored: 0, skipped: 0, partial: 1, conflicts: 1 });
    expect(fields.get("title")).toBe("ORIGINAL RAW TITLE");
    expect(fields.get("publicationTitle")).toBe("Manually Edited By User After Batch");
    expect(creators).toEqual([{ firstName: "JANE", lastName: "DOE", creatorType: "author" }]);
    expect(saveTx).toHaveBeenCalledTimes(1);
    expect(canUndoLastBatch(result)).toBe(true);
  });

  it("reverts newly added fields (before: null) to empty string and chains multi-rule edits back to original value", async () => {
    const fields = new Map<string, string>([
      ["DOI", "10.1000/added-doi"],
      ["title", "Final Title"],
    ]);
    const saveTx = vi.fn(async () => {});
    const item = {
      id: 102,
      deleted: false,
      itemType: "journalArticle",
      isRegularItem: () => true,
      isEditable: () => true,
      getField: (field: string) => fields.get(field) || "",
      setField: (field: string, value: string) => { fields.set(field, value); },
      getCreators: () => [],
      setCreators: vi.fn(),
      toJSON: () => ({ creators: [] }),
      saveTx,
    };
    vi.stubGlobal("Zotero", {
      Items: { get: (id: number) => (id === 102 ? item : undefined) },
      ItemTypes: { getID: () => 1 },
      ItemFields: { getID: () => 1, isValidForType: () => true },
    });
    vi.stubGlobal("addon", {
      data: { alive: false },
      runner: { exclusive: async (fn: () => Promise<unknown>) => fn() },
    });

    const result: any = {
      changes: [
        { itemID: 102, ruleID: "tool-update-metadata", field: "DOI", before: null, after: "10.1000/added-doi", saved: true },
        { itemID: 102, ruleID: "rule-a", field: "title", before: "Original Title", after: "Intermediate Title", saved: false },
        { itemID: 102, ruleID: "rule-b", field: "title", before: "Intermediate Title", after: "Final Title", saved: true },
      ],
    };

    const outcome = await undoLastBatch(result);
    expect(outcome).toEqual({ restored: 1, skipped: 0, partial: 0, conflicts: 0 });
    expect(fields.get("DOI")).toBe("");
    expect(fields.get("title")).toBe("Original Title");
    expect(saveTx).toHaveBeenCalledTimes(1);
  });

  it("reverts itemType first so original itemType fields (e.g. publicationTitle) are restored without loss, supports tags, and preserves lastUndoableResult across empty runs", async () => {
    const fields = new Map<string, string>([
      ["proceedingsTitle", "Proc. ICML"],
    ]);
    let currentType = "conferencePaper";
    let tags = [{ tag: "auto-tag" }];
    const saveTx = vi.fn(async () => {});
    const item = {
      id: 103,
      deleted: false,
      get itemType() { return currentType; },
      isRegularItem: () => true,
      isEditable: () => true,
      setType: (typeID: number) => {
        if (typeID === 10)
          currentType = "journalArticle";
      },
      getField: (field: string) => fields.get(field) || "",
      setField: (field: string, value: string) => { fields.set(field, value); },
      getCreators: () => [],
      setCreators: vi.fn(),
      getTags: () => tags,
      setTags: (next: typeof tags) => { tags = next; },
      toJSON: () => ({ creators: [], tags }),
      saveTx,
    };
    vi.stubGlobal("Zotero", {
      Items: { get: (id: number) => (id === 103 ? item : undefined) },
      ItemTypes: { getID: (name: string) => (name === "journalArticle" ? 10 : name === "conferencePaper" ? 20 : 0) },
      ItemFields: {
        getID: (field: string) => (field === "publicationTitle" ? 1 : field === "proceedingsTitle" ? 2 : 3),
        isValidForType: (fieldID: number, typeID: number) => {
          if (fieldID === 1)
            return typeID === 10; // publicationTitle ONLY valid on journalArticle!
          if (fieldID === 2)
            return typeID === 20; // proceedingsTitle ONLY valid on conferencePaper!
          return true;
        },
      },
    });
    const undoableBatch: any = {
      changes: [
        { itemID: 103, ruleID: "tool-update-metadata", field: "publicationTitle", before: "J. Mach. Learn. Res.", after: "", saved: true },
        { itemID: 103, ruleID: "tool-update-metadata", field: "itemType", before: "journalArticle", after: "conferencePaper", saved: true },
        { itemID: 103, ruleID: "tool-update-metadata", field: "proceedingsTitle", before: null, after: "Proc. ICML", saved: true },
        { itemID: 103, ruleID: "tool-update-metadata", field: "tags", before: [{ tag: "original-tag" }], after: [{ tag: "auto-tag" }], saved: true },
      ],
    };
    const emptySubsequentRun: any = { changes: [] };
    vi.stubGlobal("addon", {
      data: { alive: false },
      runner: {
        lastResult: emptySubsequentRun,
        lastUndoableResult: undoableBatch,
        exclusive: async (fn: () => Promise<unknown>) => fn(),
      },
    });

    expect(canUndoLastBatch()).toBe(true);
    const outcome = await undoLastBatch();
    expect(outcome).toEqual({ restored: 1, skipped: 0, partial: 0, conflicts: 0 });
    expect(currentType).toBe("journalArticle");
    expect(fields.get("publicationTitle")).toBe("J. Mach. Learn. Res.");
    expect(fields.get("proceedingsTitle")).toBe("");
    expect(tags).toEqual([{ tag: "original-tag" }]);
    expect(canUndoLastBatch()).toBe(false);
  });

  it("limits sidebar undo to its captured batch and item, then restores the remainder", async () => {
    const values = new Map<number, string>([1, 2, 3, 4, 5].map(id => [id, "B"] as const));
    vi.stubGlobal("addon", { data: { alive: false } });
    vi.stubGlobal("Zotero", { ItemTypes: { getID: () => 1 }, ItemFields: { getID: () => 1, isValidForType: () => true }, Items: { get: (id: number) => ({
      id,
      itemType: "journalArticle",
      isRegularItem: () => true,
      isEditable: () => true,
      getField: () => values.get(id),
      setField: (_: string, value: string) => values.set(id, value),
      saveTx: async () => {},
    }) } });
    const batch: any = { changes: [...values.keys()].map(itemID => ({ itemID, field: "title", before: "A", after: "B", saved: true })) };
    expect((await undoLastBatch(batch, 2)).restored).toBe(1);
    expect([...values.values()]).toEqual(["B", "A", "B", "B", "B"]);
    expect((await undoLastBatch(batch)).restored).toBe(4);
    expect(canUndoLastBatch(batch)).toBe(false);
  });
});
