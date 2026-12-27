import type { TrackEntry } from "../storage/tracking-data";
import type { TransformedData } from "./tool-update-metadata/services/base-service";
import type { CrossrefWork } from "./tool-update-metadata/services/crossref-service";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { executeRule } from "../../utils/rule-execution";
import { groupHasExclusions } from "../duplicates/non-duplicates";
import { beginTrackingLoad, decodeTracking, replaceTracking, trackingEntries, trackKey } from "../storage/tracking-data";
import * as store from "../storage/tracking-store";
import { isFieldProtected } from "./field-protection";
import * as grants from "./open-access-grants";
import { currentRecord, stamp, trackPublications } from "./publication-tracker";
import { noticeFields, planPublication, restoredCoverage, trackDue } from "./tracking-policy";
import { isWatched, setProtected, setWatched, watchingCollection } from "./tracking-session";

vi.mock("../../utils/locale", () => ({ getString: (key: string) => key }));
const DOI = "10.1234/example";
const title = "Excitons in the 1T′-MoTe₂ phase";
const work: CrossrefWork = {
  DOI,
  "title": [title],
  "type": "journal-article",
  "author": [{ family: "Wang", given: "Wei" }],
  "published-online": { "date-parts": [[2025, 12, 20]] },
  "published-print": { "date-parts": [[2026]] },
  "volume": "42",
  "article-number": "e123",
};
const local: TransformedData = { DOI, title, date: "2025-12-20", creators: [{ lastName: "Wang", firstName: "Wei", creatorType: "author" }] };
const prefs = new Map<string, boolean>();
const signal = () => new AbortController().signal;
function paper(id = 1, editable = true) {
  const data = { ...local } as Record<string, unknown>;
  return {
    key: String(id).padStart(8, "A"),
    libraryID: 1,
    id,
    dateModified: "initial",
    version: 1,
    itemType: "journalArticle",
    isEditable: () => editable,
    getCollections: () => [42],
    toJSON: () => ({ ...data }),
    getField: (field: string) => data[field],
    setField: (field: string, value: string) => { data[field] = value; },
  } as unknown as Zotero.Item;
}
const collection = { key: "BBBBBBBB", libraryID: 1, library: { editable: true } } as Zotero.Collection;
const add = vi.fn(async ({ items, rules }: any) => {
  const changes: Array<{ saved: boolean; itemID: number }> = [];
  const rule = rules[0];
  const options = await rule.prepare({ items });
  for (const item of items) {
    await rule.apply({ item, options, report: (r: any) => changes.push({ ...r, saved: true, itemID: item.id }) });
  }
  return { changes };
});

beforeEach(() => {
  prefs.clear();
  add.mockClear();
  replaceTracking(new Map());
  vi.stubGlobal("addon", { runner: { add } });
  vi.stubGlobal("Zotero", {
    Collections: { get: () => collection },
    Prefs: { get: (key: string) => [...prefs].find(([suffix]) => key.endsWith(`.${suffix}`))?.[1] },
  });
  vi.spyOn(grants, "fetchCrossrefWorkByDOI").mockResolvedValue(work);
  vi.spyOn(grants, "fetchOpenAlexMetadataByDOI").mockResolvedValue(null);
  vi.spyOn(store, "editTracking").mockImplementation(async (mutate) => {
    const rows = new Map(trackingEntries());
    mutate(rows);
    replaceTracking(decodeTracking({ version: 1, entries: [...rows.values()] }));
  });
});
afterEach(() => {
  replaceTracking(new Map());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("publication maintenance", () => {
  it("keeps online and print dates separate and never fills a missing issue just because pages exist", () => {
    expect(planPublication(local, work)).toEqual({ fields: { pages: "e123", volume: "42" }, online: "2025-12-20", printed: "2026", status: "current" });
    const online = { ...work, "article-number": undefined, "volume": undefined, "published-print": undefined };
    expect(planPublication(local, online).status).toBe("waiting");
    expect(planPublication(local, { ...online, "published-online": { "date-parts": [[2025, 2, 29]] } }).status).toBe("current");
    expect(planPublication(local, work, ["pages=e123"]).fields).toEqual({ volume: "42" });
  });
  it("rejects identity, marker, authorship and volume conflicts", () => {
    for (const patch of [{ DOI: "10.1111/conflict" }, { title: title.replace("′", "") }, { creators: [] }, { volume: "43" }])
      expect(planPublication({ ...local, ...patch }, work)).toEqual({ fields: {}, status: "conflict" });
  });
  it("deduplicates selected items and lookups, never persisting an online preview", async () => {
    const first = paper();
    const result = await trackPublications([first, first, paper(2)], "preview", signal());
    expect(result).toHaveLength(2);
    expect(result[0].fields.pages).toBe("e123");
    expect(grants.fetchCrossrefWorkByDOI).toHaveBeenCalledTimes(1);
    expect(store.editTracking).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });
  it("writes verified gaps only once using the review runner and leaves the precise local date intact", async () => {
    const item = paper();
    await trackPublications([item], "refresh", signal());
    expect(item.toJSON()).toMatchObject({ date: "2025-12-20", volume: "42", pages: "e123" });
    expect(trackingEntries().get(trackKey(item))?.changes).toEqual(["volume=42", "pages=e123"]);
    await trackPublications([item], "refresh", signal());
    expect(add).toHaveBeenCalledTimes(1);
  });
  it("stops when an item changes during the request or the scope is disabled", async () => {
    const item = paper();
    vi.mocked(grants.fetchCrossrefWorkByDOI).mockImplementationOnce(async () => {
      Object.assign(item, { dateModified: "changed" });
      return work;
    });
    expect(await trackPublications([item], "refresh", signal())).toEqual([]);
    prefs.set("maintenance.tracking", false);
    expect(await trackPublications([item], "refresh", signal())).toEqual([]);
    expect(grants.fetchCrossrefWorkByDOI).toHaveBeenCalledTimes(1);
    expect(trackingEntries().size).toBe(0);
    expect(add).not.toHaveBeenCalled();
  });
  it("aborts in transit before launching another provider, committing or tracking", async () => {
    const ctl = new AbortController();
    prefs.set("maintenance.integrity", true);
    vi.mocked(grants.fetchCrossrefWorkByDOI).mockImplementationOnce(async () => {
      ctl.abort();
      return work;
    });
    await expect(trackPublications([paper()], "refresh", ctl.signal)).rejects.toThrow();
    expect(grants.fetchOpenAlexMetadataByDOI).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
    expect(store.editTracking).not.toHaveBeenCalled();
  });
  it("retries only missing coverage and preserves earlier alerts", async () => {
    const item = paper();
    prefs.set("maintenance.integrity", true);
    await trackPublications([item], "refresh", signal());
    const row = trackingEntries().get(trackKey(item))!;
    expect(row.missing).toEqual(["openalex"]);
    expect(restoredCoverage(row)?.sources.crossref?.level).toBe("clean");
    vi.mocked(grants.fetchOpenAlexMetadataByDOI).mockResolvedValue({ doi: DOI, is_retracted: true });
    await trackPublications([item], "retry", signal());
    expect(grants.fetchCrossrefWorkByDOI).toHaveBeenCalledTimes(1);
    expect(grants.fetchOpenAlexMetadataByDOI).toHaveBeenCalledTimes(2);
    const updated = trackingEntries().get(trackKey(item))!;
    expect(updated.notices).toContain("retracted:");
    expect(trackDue(updated, stamp(item), Date.now(), true)).toBe(false);
    expect(noticeFields(updated, { doi: DOI, coverage: "unavailable", missing: ["openalex", "crossref"], sources: {}, assessment: { level: "unchecked", reasons: [], relatedDOIs: [] } }).notices).toEqual(updated.notices);
  });
  it("skips scheduled transfers by default, then respects both membership and next check", async () => {
    const item = paper();
    await setWatched([], [collection], true);
    expect(watchingCollection(collection)).toBe(true);
    expect(isWatched(item)).toBe(true);
    await trackPublications([item], "scheduled", signal(), undefined, isWatched);
    expect(grants.fetchCrossrefWorkByDOI).not.toHaveBeenCalled();
    prefs.set("maintenance.background", true);
    for (let pass = 0; pass < 2; pass++)
      await trackPublications([item], "scheduled", signal(), undefined, isWatched);
    await setWatched([], [collection], false);
    expect(isWatched(item)).toBe(false);
    expect(grants.fetchCrossrefWorkByDOI).toHaveBeenCalledTimes(1);
  });
  it("does not write read-only items, when bibliographic updates are off, or when a lock cannot be read", async () => {
    await trackPublications([paper(2, false)], "refresh", signal());
    expect(store.editTracking).not.toHaveBeenCalled();
    prefs.set("workflow.updateBibliographic", false);
    await trackPublications([paper()], "refresh", signal());
    expect(add).not.toHaveBeenCalled();
    replaceTracking(new Map(), true);
    expect(isFieldProtected(paper(), "title")).toBe(true);
    expect(await trackPublications([paper()], "refresh", signal())).toEqual([]);
  });
  it("isolates field locks by library and item and leaves independent fields editable", async () => {
    const item = paper();
    await setProtected(item, "title", true);
    expect(groupHasExclusions([paper(7), item])).toBe(true);
    await executeRule(item, async (guarded) => {
      guarded.setField("title", "discard");
      guarded.setField("volume", "42");
    }, 1000, () => new AbortController(), (apply, field) => field && isFieldProtected(item, field) ? false : apply());
    expect(item.getField("title")).toBe(title);
    expect(item.getField("volume")).toBe("42");
    expect(isFieldProtected(Object.assign(paper(), { libraryID: 2 }), "title")).toBe(false);
    await setProtected(item, "title", false);
    expect(trackingEntries().size).toBe(0);
  });
  it("never treats a verify action as consent to fill gaps, and hides notices when the DOI changes", async () => {
    const item = paper();
    await trackPublications([item], "verify", signal());
    expect(add).not.toHaveBeenCalled();
    expect(currentRecord(item)?.doi).toBe(DOI);
    item.setField("DOI", "10.5000/other");
    expect(currentRecord(item)).toBeUndefined();
    prefs.set("workflow.updateBibliographic", false);
    vi.mocked(grants.fetchCrossrefWorkByDOI).mockImplementationOnce(async () => {
      prefs.set("workflow.updateBibliographic", true);
      return work;
    });
    await trackPublications([paper(3)], "refresh", signal());
    expect(add).not.toHaveBeenCalled();
  });
  it("retains OpenAlex evidence when only Crossref fails, then retires stale coverage when checks are disabled", async () => {
    const item = paper();
    prefs.set("maintenance.integrity", true);
    vi.mocked(grants.fetchOpenAlexMetadataByDOI).mockResolvedValue({ doi: DOI, is_retracted: true });
    vi.mocked(grants.fetchCrossrefWorkByDOI).mockResolvedValueOnce(null);
    await trackPublications([item], "refresh", signal());
    expect(currentRecord(item)?.missing).toEqual(["crossref"]);
    await trackPublications([item], "retry", signal());
    expect(grants.fetchOpenAlexMetadataByDOI).toHaveBeenCalledTimes(1);
    expect(grants.fetchCrossrefWorkByDOI).toHaveBeenCalledTimes(2);
    expect(currentRecord(item)?.missing).toEqual([]);
    prefs.set("maintenance.integrity", false);
    await trackPublications([item], "refresh", signal());
    expect(currentRecord(item)?.sources).toBeUndefined();
    expect(currentRecord(item)?.notices).toContain("retracted:");
    expect(trackDue(currentRecord(item), stamp(item), Date.now(), true)).toBe(false);
  });
  it("never submits a pasted string with multiple identifiers to a provider", async () => {
    const item = paper();
    item.setField("DOI", "10.1234/aaa;10.4321/bbb");
    await trackPublications([item], "refresh", signal());
    expect(grants.fetchCrossrefWorkByDOI).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });
  it("recovers 500 persisted checks with one failed source at item 450 and retries that source alone", async () => {
    const items = Array.from({ length: 500 }, (_, index) => {
      const item = paper(index + 1);
      item.setField("DOI", `10.1234/paper${index + 1}`);
      return item;
    });
    prefs.set("maintenance.integrity", true);
    prefs.set("workflow.updateBibliographic", false);
    vi.mocked(grants.fetchCrossrefWorkByDOI).mockImplementation(async DOI => ({ ...work, DOI }));
    vi.mocked(grants.fetchOpenAlexMetadataByDOI).mockImplementation(async doi =>
      doi === "10.1234/paper450" ? null : { doi, is_retracted: false });
    await trackPublications(items, "refresh", signal());
    const data = JSON.stringify({ version: 1, entries: [...trackingEntries().values()] });
    replaceTracking(new Map());
    replaceTracking(decodeTracking(JSON.parse(data)));
    expect(trackingEntries().size).toBe(500);
    expect(currentRecord(items[449])?.missing).toEqual(["openalex"]);
    vi.mocked(grants.fetchCrossrefWorkByDOI).mockClear();
    vi.mocked(grants.fetchOpenAlexMetadataByDOI).mockClear().mockImplementation(async doi => ({ doi, is_retracted: false }));
    const retried = await trackPublications(items, "retry", signal());
    expect(retried.map(c => c.item.id)).toEqual([450]);
    expect(grants.fetchOpenAlexMetadataByDOI).toHaveBeenCalledTimes(1);
    expect(grants.fetchCrossrefWorkByDOI).not.toHaveBeenCalled();
    expect(currentRecord(items[449])?.missing).toEqual([]);
    expect(add).not.toHaveBeenCalled();
  });
  it.each(["DOI", "title", "creators", "scope", "restore"])("drops in-flight evidence after a same-second %s change", async (source) => {
    prefs.set("maintenance.integrity", true);
    prefs.set("maintenance.background", true);
    const item = paper();
    let watched = true;
    vi.mocked(grants.fetchCrossrefWorkByDOI).mockImplementationOnce(async () => {
      if (source === "scope") {
        watched = false;
      }
      else if (source === "restore") {
        beginTrackingLoad();
        replaceTracking(new Map());
      }
      else if (source === "creators") {
        const snapshot = { ...item.toJSON(), creators: [] };
        vi.spyOn(item, "toJSON").mockReturnValue(snapshot);
      }
      else {
        item.setField(source as "DOI" | "title", "changed");
      }
      return work;
    });
    expect(await trackPublications([item], "scheduled", signal(), undefined, () => watched)).toEqual([]);
    expect(grants.fetchOpenAlexMetadataByDOI).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
    expect(store.editTracking).not.toHaveBeenCalled();
  });

  it("rechecks eligibility for an overlapping background request after a foreground update", async () => {
    prefs.set("maintenance.background", true);
    const item = paper();
    const first = trackPublications([item], "refresh", signal());
    const next = trackPublications([item], "scheduled", signal(), undefined, () => true);
    expect(await first).toHaveLength(1);
    expect(await next).toEqual([]);
    expect(grants.fetchCrossrefWorkByDOI).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledTimes(1);
  });

  it("checks undo exclusions again in the write queue and retains unrelated field history", async () => {
    const item = paper();
    const key = trackKey(item);
    const initial = { key, checked: 1, doi: DOI.toLowerCase(), changes: ["issue=3", "volume=42"] };
    replaceTracking(new Map([[key, initial]]));
    const run = add.getMockImplementation()!;
    add.mockImplementationOnce(async (job) => {
      replaceTracking(new Map([[key, { ...initial, suppressed: ["volume=42"], changes: ["issue=3"] }]]));
      return run(job);
    });
    await trackPublications([item], "refresh", signal());
    expect(item.getField("volume")).toBeUndefined();
    expect(item.getField("pages")).toBe("e123");
    expect(trackingEntries().get(key)).toMatchObject({ suppressed: ["volume=42"], changes: ["issue=3", "pages=e123"] });
  });

  it("rejects duplicate keys, embedded controls and out-of-schema fields", () => {
    const valid: TrackEntry = { key: "1:AAAAAAAA", watched: true };
    for (const entries of [[valid, valid], [{ ...valid, apiKey: "x" }], [{ ...valid, online: "\n" }], [{ ...valid, locks: ["DOI"] }]])
      expect(() => decodeTracking({ version: 1, entries })).toThrow();
  });
});
