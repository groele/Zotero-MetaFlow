import type { StoredTimelineEntry } from "../publication-timeline/store";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dashboardData } from "../publication-timeline/dashboard-data";
import { buildNoTimelineDrillRow, extractItemPublicationYear, loadScopedAuthorPapers } from "./author-scope-loader";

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
});
