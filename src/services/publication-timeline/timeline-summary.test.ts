import type { ManualTimelineOverride, StoredTimelineEntry } from "./timeline-types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveTimelineView } from "./store";
import { currentTimelineEntry, openTimelinePdf, timelineSummary } from "./timeline-summary";

const state = vi.hoisted(() => ({ entry: undefined as StoredTimelineEntry | undefined }));
vi.mock("./store", async (original) => {
  const mod = await original<typeof import("./store")>();
  return { ...mod, getTimelineEntrySync: () => state.entry };
});

function fixture(dates: Omit<ManualTimelineOverride, "updatedAt">): StoredTimelineEntry {
  return {
    key: "1:ARTICLE1",
    itemKey: "ARTICLE1",
    libraryID: 1,
    journalTitle: "Research Reports",
    doi: "10.1234/article",
    manual: { ...dates, updatedAt: 1 },
  };
}

afterEach(() => {
  state.entry = undefined;
  vi.unstubAllGlobals();
});

describe("article history summary", () => {
  it("counts a same-day acceptance and labels multiple revisions in order", () => {
    const first = resolveTimelineView(fixture({ received: "2025-01-01", accepted: "2025-01-01" }));
    expect(timelineSummary(first)).toMatchObject({ days: 0, missing: ["revised", "online", "published"], review: false });
    const series = timelineSummary(resolveTimelineView(fixture({
      received: "2024-02-28",
      revisions: ["2024-02-29", "2024-03-01"],
      accepted: "2024-03-06",
      published: "2024-04-01",
    })));
    expect(series.days).toBe(7);
    expect(series.rows.map(r => r.gap)).toEqual([null, 1, 1, 5, 26]);
    expect(series.rows.filter(r => r.label === "revised").map(r => r.ordinal)).toEqual([1, 2]);
    expect(series.missing).toEqual(["online"]);
  });

  it("distinguishes elapsed days from a missing or disputed acceptance date", () => {
    const incomplete = resolveTimelineView(fixture({ received: "2024-01-01", online: "2024-01-20", published: "2024-02-01" }));
    const result = timelineSummary(incomplete);
    expect(result.days).toBeNull();
    expect(result.rows.map(r => r.gap)).toEqual([null, 19, 12]);
    expect(result.missing).toContain("accepted");
    const complete = resolveTimelineView(fixture({ received: "2024-01-01", accepted: "2024-01-20" }));
    for (const effectiveStatus of ["needs-review", "doi-mismatch"] as const) {
      const blocked = timelineSummary({ ...complete, effectiveStatus });
      expect(blocked.review).toBe(true);
      expect(blocked.days).toBeNull();
      expect(blocked.rows.every(r => r.gap === null)).toBe(true);
    }
    expect(timelineSummary({ ...complete, metrics: { ...complete.metrics, hasDateInversion: true } }).days).toBeNull();
  });

  it("never uses an obsolete source after an item, attachment or selection changed", async () => {
    const entry = state.entry = fixture({});
    entry.auto = { libraryID: 1, itemKey: entry.itemKey, attachmentKey: "PDF00001", extractedAt: 1, parserVersion: "test", status: "partial", revisions: [], issues: [] };
    let doi = entry.doi;
    const item = { libraryID: 1, key: entry.itemKey, id: 12, getField: () => doi } as unknown as Zotero.Item;
    const att = { id: 34, libraryID: 1, key: "PDF00001", parentItemID: 12, isAttachment: () => true, attachmentContentType: "application/pdf" };
    const open = vi.fn();
    const lookup = vi.fn(async () => att);
    vi.stubGlobal("Zotero", { Items: { getByLibraryAndKeyAsync: lookup }, Reader: { open } });
    expect(await openTimelinePdf(item, entry, () => true)).toBe(true);
    expect(open).toHaveBeenCalledExactlyOnceWith(34);
    expect(await openTimelinePdf(item, entry, () => false)).toBe(false);
    att.parentItemID++;
    expect(await openTimelinePdf(item, entry, () => true)).toBe(false);
    att.parentItemID--;
    const pending = openTimelinePdf(item, entry, () => true);
    doi = "10.1234/other";
    expect(await pending).toBe(false);
    expect(currentTimelineEntry(item)).toBeUndefined();
    doi = entry.doi;
    state.entry = { ...entry, libraryID: 2 };
    expect(currentTimelineEntry(item)).toBeUndefined();
    expect(open).toHaveBeenCalledOnce();
  });
});
