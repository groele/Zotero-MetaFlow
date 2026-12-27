import type { StoredTimelineEntry } from "../publication-timeline/store";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dashboardData } from "../publication-timeline/dashboard-data";
import { buildNoTimelineDrillRow, extractItemPublicationYear, listLibraryCollections, loadScopedAuthorPapers } from "./author-scope-loader";

function mockItem(opts: {
  id: number;
  key: string;
  itemType?: string;
  title?: string;
  journal?: string;
  date?: string;
  year?: string;
  doi?: string;
  creators?: Array<{ firstName?: string; lastName?: string; name?: string; creatorType?: string }>;
  deleted?: boolean;
  inTrash?: boolean;
  regular?: boolean;
}) {
  return {
    id: opts.id,
    key: opts.key,
    itemType: opts.itemType ?? "journalArticle",
    deleted: Boolean(opts.deleted),
    inTrash: Boolean(opts.inTrash),
    isRegularItem: () => opts.regular ?? !["attachment", "note", "annotation"].includes(opts.itemType ?? "journalArticle"),
    getCreators: () => opts.creators ?? [],
    getField: (field: string) => {
      if (field === "title")
        return opts.title ?? "";
      if (field === "publicationTitle")
        return opts.journal ?? "";
      if (field === "date")
        return opts.date ?? "";
      if (field === "year")
        return opts.year ?? "";
      if (field === "DOI")
        return opts.doi ?? "";
      return "";
    },
  };
}

describe("author-scope-loader", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ignores other libraries and old cached spans when a DOI changes or is cleared", async () => {
    const items = [
      { ...mockItem({ id: 8, key: "OTHER" }), libraryID: 2 },
      mockItem({ id: 9, key: "CHANGED", doi: "10.1000/new", journal: "Local" }),
      mockItem({ id: 10, key: "CLEARED" }),
    ];
    vi.stubGlobal("Zotero", { Items: { getAll: async () => items } });
    const rows = dashboardData(["CHANGED", "CLEARED"].map(itemKey => ({
      libraryID: 1,
      key: `1:${itemKey}`,
      itemKey,
      journalTitle: "Previous",
      itemType: "journalArticle",
      doi: "10.1000/old",
      manual: { received: "2024-01-01", accepted: "2024-02-01", updatedAt: 1 },
    })), 1).rows;
    const scope = await loadScopedAuthorPapers({ libraryID: 1, timelineRows: rows, isStale: () => false });
    expect(scope?.papers).toMatchObject([
      { itemKey: "CHANGED", hasTimeline: false, journal: "Local", doi: "10.1000/new", span: null },
      { itemKey: "CLEARED", hasTimeline: false, doi: undefined, span: null },
    ]);
  });

  it("loads regular library papers without timelines asynchronously, excludes non-regular/trashed items, and never fabricates dates", async () => {
    const itemsById = new Map<number, any>([
      [1, mockItem({ id: 1, key: "T1", title: "Timeline Paper", journal: "Nature", date: "2024-05-01", doi: "10.1000/t1", creators: [{ firstName: "Wei", lastName: "Zhang" }] })],
      [2, mockItem({ id: 2, key: "R1", title: "Regular No Timeline", journal: "Science", date: "2023-11", creators: [{ firstName: "Lin", lastName: "Chen" }] })],
      [3, mockItem({ id: 3, key: "R2", title: "Undated Paper", journal: "PRL", date: "", creators: [{ firstName: "Lin", lastName: "Chen" }] })],
      [4, mockItem({ id: 4, key: "ATT1", itemType: "attachment", title: "PDF" })],
      [5, mockItem({ id: 5, key: "TRASH1", title: "Trashed", inTrash: true, creators: [{ name: "Ghost" }] })],
    ]);
    vi.stubGlobal("Zotero", {
      Libraries: { get: () => ({ name: "My Library" }) },
      Items: {
        getAll: vi.fn(async () => [1, 2, 3, 4, 5]),
        getAsync: vi.fn(async (ids: number[]) => ids.map(id => itemsById.get(id)).filter(Boolean)),
      },
    });

    const timelineEntries: StoredTimelineEntry[] = [
      { libraryID: 1, key: "1:T1", itemKey: "T1", journalTitle: "Nature", itemType: "journalArticle", doi: "10.1000/t1", manual: { received: "2024-01-01", accepted: "2024-02-15", updatedAt: 1 } },
    ];
    const model = dashboardData(timelineEntries, 1);

    const loaded = await loadScopedAuthorPapers({
      libraryID: 1,
      timelineRows: model.rows,
      isStale: () => false,
    });

    expect(loaded).not.toBeNull();
    expect(loaded!.scopeKind).toBe("library");
    expect(loaded!.scopeLabel).toBe("My Library");
    expect(loaded!.papers.map(p => p.itemKey)).toEqual(["T1", "R1", "R2"]);
    expect(loaded!.papersWithTimeline).toBe(1);
    expect(loaded!.papersWithoutTimeline).toBe(2);

    const r1 = loaded!.papers.find(p => p.itemKey === "R1")!;
    expect(r1.hasTimeline).toBe(false);
    expect(r1.year).toBe("2023");
    expect(r1.yearSource).toBe("item-date");
    expect(r1.exactCycleDays).toBeNull();
    expect(r1.cycleKind).toBe("missing");

    const r2 = loaded!.papers.find(p => p.itemKey === "R2")!;
    expect(r2.year).toBe("");
    expect(r2.yearSource).toBe("missing");

    const drillRow = buildNoTimelineDrillRow(r2);
    expect(drillRow.entry.itemKey).toBe("R2");
    expect(drillRow.source).toBe("unknown");
    expect(drillRow.span).toBeNull();
    expect(drillRow.view.received).toBeUndefined();
    expect(drillRow.view.accepted).toBeUndefined();
    expect(drillRow.view.published).toBeUndefined();
  });

  it("loads collection scope asynchronously including recursive subcollections when enabled and aborts cleanly when stale", async () => {
    const itemsById = new Map<number, any>([
      [10, mockItem({ id: 10, key: "C1", journal: "Nature", date: "2025", creators: [{ name: "Alice Smith" }] })],
      [11, mockItem({ id: 11, key: "C2", journal: "Science", date: "2024", creators: [{ name: "Bob Lee" }] })],
    ]);
    const subCol = { id: 202, name: "Sub", deleted: false, getChildItems: () => [11], getChildCollections: () => [] };
    const parentCol = { id: 201, name: "Group A", deleted: false, getChildItems: () => [10], getChildCollections: () => [subCol] };
    vi.stubGlobal("Zotero", {
      Libraries: { get: () => ({ name: "My Library" }) },
      Prefs: { get: (k: string) => k === "recursiveCollections" },
      Collections: { getAsync: vi.fn(async (id: number) => (id === 201 ? parentCol : null)) },
      Items: { getAsync: vi.fn(async (ids: number[]) => ids.map(id => itemsById.get(id)).filter(Boolean)) },
    });

    const loaded = await loadScopedAuthorPapers({
      libraryID: 1,
      collectionID: 201,
      timelineRows: [],
      isStale: () => false,
    });
    expect(loaded?.scopeKind).toBe("collection");
    expect(loaded?.scopeLabel).toBe("My Library / Group A");
    expect(loaded?.papers.map(p => p.itemKey)).toEqual(["C1", "C2"]);

    // Stale request must immediately return null
    const stale = await loadScopedAuthorPapers({
      libraryID: 1,
      collectionID: 201,
      timelineRows: [],
      isStale: () => true,
    });
    expect(stale).toBeNull();
    expect(extractItemPublicationYear(mockItem({ id: 99, key: "U", date: "n.d." }) as any)).toBe("");
  });

  it("does not widen an unavailable collection to the library", async () => {
    const getAll = vi.fn();
    vi.stubGlobal("Zotero", { Items: { getAll }, Collections: { get: () => ({ id: 5, libraryID: 2 }) } });
    await expect(loadScopedAuthorPapers({ libraryID: 1, collectionID: 5, timelineRows: [], isStale: () => false })).rejects.toThrow("unavailable");
    expect(getAll).not.toHaveBeenCalled();
  });

  it("preserves mixed identifiers and live objects across subcollections, without duplicates or foreign nodes", async () => {
    const direct = mockItem({ id: 12, key: "DIRECT" });
    const foreign = { id: 3, libraryID: 2, getChildItems: vi.fn(() => [14]) };
    const entries = [11, direct, 11, direct, { ...direct, libraryID: 2, key: "OTHER" }, { ...direct, key: "TRASH", deleted: true }];
    const col = { id: 1, libraryID: 1, getChildItems: () => entries, getChildCollections: () => [foreign] };
    const getAsync = vi.fn(async (ids: number[]) => ids.map(id => mockItem({ id, key: String(id) })));
    vi.stubGlobal("Zotero", { Prefs: { get: () => true }, Collections: { get: () => col }, Items: { getAsync } });
    const scope = await loadScopedAuthorPapers({ libraryID: 1, collectionID: 1, timelineRows: [], isStale: () => false });
    expect(scope?.papers.map(p => p.itemKey).sort()).toEqual(["11", "DIRECT"]);
    expect(foreign.getChildItems).not.toHaveBeenCalled();
    expect(getAsync).toHaveBeenCalledExactlyOnceWith([11]);
  });

  it("stops walking a collection as soon as a newer scope takes over", async () => {
    let stale = false;
    const getChildItems = vi.fn(() => [2]);
    const root = {
      id: 1,
      getChildItems: () => {
        stale = true;
        return [1];
      },
      getChildCollections: () => [{ id: 2, getChildItems }],
    };
    vi.stubGlobal("Zotero", { Collections: { get: () => root } });
    const result = await loadScopedAuthorPapers({ libraryID: 1, collectionID: 1, recursive: true, timelineRows: [], isStale: () => stale });
    expect(result).toBeNull();
    expect(getChildItems).not.toHaveBeenCalled();
  });

  it("yields during a large recursive scan before loading any host items", async () => {
    const getAsync = vi.fn(async () => []);
    const root = { id: 1, getChildItems: () => Array.from({ length: 5000 }, (_, i) => i + 1) };
    vi.stubGlobal("Zotero", { Collections: { get: () => root }, Items: { getAsync } });
    let stale = false;
    const cancel = setTimeout(() => {
      stale = true;
    }, 0);
    try {
      const result = await loadScopedAuthorPapers({ libraryID: 1, collectionID: 1, recursive: true, timelineRows: [], isStale: () => stale });
      expect(result).toBeNull();
      expect(getAsync).not.toHaveBeenCalled();
    }
    finally {
      clearTimeout(cancel);
    }
  });

  it("lists deeply nested collections in one library without recursive stack overflow", () => {
    const cols = Array.from({ length: 12000 }, (_, i) => ({ id: i + 1, parentID: i, libraryID: 1, name: String(i) }));
    cols.push({ id: 12001, parentID: 0, libraryID: 2, name: "foreign" });
    vi.stubGlobal("Zotero", { Collections: { getByLibrary: () => cols } });
    const options = listLibraryCollections(1);
    expect(options).toHaveLength(12000);
    expect(options.at(-1)).toMatchObject({ collectionID: 12000, depth: 11999 });
  });

  it("rejects a different collection returned for the requested ID", async () => {
    const getChildItems = vi.fn(() => []);
    vi.stubGlobal("Zotero", { Collections: { get: () => ({ id: 3, libraryID: 1, getChildItems }) } });
    await expect(loadScopedAuthorPapers({ libraryID: 1, collectionID: 1, timelineRows: [], isStale: () => false })).rejects.toThrow("unavailable");
    expect(getChildItems).not.toHaveBeenCalled();
  });

  it("projects the first chunk before fetching the next and discards cancelled results", async () => {
    const entry = mockItem({ id: 1, key: "A" });
    const spy = vi.spyOn(entry, "getCreators");
    let stop = false;
    const getAsync = vi.fn(async (ids: number[]) => {
      if (ids[0] > 160) {
        expect(spy).toHaveBeenCalledTimes(1);
        stop = true;
      }
      return [entry];
    });
    vi.stubGlobal("Zotero", { Items: { getAll: async () => Array.from({ length: 501 }, (_, i) => i + 1), getAsync } });
    expect(await loadScopedAuthorPapers({ libraryID: 1, timelineRows: [], isStale: () => stop })).toBeNull();
    expect(getAsync).toHaveBeenCalledTimes(2);
  });

  it("joins the selected axis before filtering papers by year", async () => {
    const items = ["A", "B", "C"].map((key, id) => mockItem({ id, key, year: "2023" }));
    vi.stubGlobal("Zotero", { Items: { getAll: async () => items } });
    const entries = ["A", "B"].map((itemKey, i) => ({
      key: itemKey,
      itemKey,
      libraryID: 1,
      manual: { received: i ? "2023-01-01" : "2021-01-01", published: "2023-05-01", updatedAt: 1 },
    }));
    for (const published of [false, true]) {
      const model = dashboardData(entries, 1, "", "2023", published);
      const scope = await loadScopedAuthorPapers({ libraryID: 1, timelineRows: model.allRows, yearFilter: "2023", isStale: () => false });
      expect(scope?.papers.map(p => p.itemKey)).toEqual(published ? ["A", "B", "C"] : ["B", "C"]);
      expect(scope?.papersWithoutTimeline).toBe(1);
    }
  });
});
