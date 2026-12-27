import { afterEach, describe, expect, it, vi } from "vitest";
import { resetTimelineMemoryForTests, setManualTimelineOverride } from "../publication-timeline/store";
import { replaceTracking, trackKey } from "../storage/tracking-data";
import { auditSubmission } from "./submission-audit";

vi.mock("../../utils/locale", () => ({
  getString: (id: string, options?: { args?: { fields?: string } }) => options?.args?.fields ?? id,
}));

afterEach(() => {
  replaceTracking(new Map());
  resetTimelineMemoryForTests();
  vi.unstubAllGlobals();
});

function paper(id: number, fields: Record<string, string> = {}, overrides = {}) {
  const data: Record<string, string> = {
    title: "Example Paper",
    publicationTitle: "Nature",
    journalAbbreviation: "Nature",
    ISSN: "0028-0836",
    date: "2025",
    volume: "640",
    pages: "e123",
    DOI: `10.1234/paper${id}`,
    ...fields,
  };
  return {
    id,
    libraryID: 1,
    key: String(id).padStart(8, "A"),
    itemType: "journalArticle",
    isRegularItem: () => true,
    isEditable: () => false,
    getField: (name: string) => data[name],
    getCreators: () => [{ lastName: "Smith" }],
    ...overrides,
  } as unknown as Zotero.Item;
}

describe("offline submission checks", () => {
  it("keeps read-only items, drops duplicates, non-regular and deleted items, and performs no writes or requests", async () => {
    const mutation = vi.fn();
    vi.stubGlobal("Zotero", { HTTP: { request: mutation }, Items: { get: mutation, getAsync: mutation }, Prefs: { set: mutation } });
    const a = paper(1, { DOI: "not-a-doi" }, { setField: mutation, saveTx: mutation, getCreators: () => [{ lastName: "et al." }] });
    const results = await auditSubmission([
      a,
      a,
      paper(2, { title: "" }, { deleted: true }),
      paper(3, { title: "" }, { isRegularItem: () => false }),
      paper(4, { title: "" }, { inTrash: true }),
    ], "ieee-acm");
    expect(results.map(row => row.message)).toEqual(["submission-placeholder-author", "submission-invalid-doi"]);
    expect(results.every(row => row.level === "review" && row.item === a)).toBe(true);
    expect(mutation).not.toHaveBeenCalled();
  });

  it("separates recoverable DOI formatting from contradictory identifiers and only compares within the library", async () => {
    const items = [
      paper(1, { DOI: "https://doi.org/10.1234/Paper2" }),
      paper(2, { extra: "DOI: 10.1234/other" }),
      paper(3, { DOI: "10.1234/paper2" }, { libraryID: 2 }),
      paper(4, { DOI: "", url: "https://doi.org/10.1234/alt" }),
      paper(5, { url: "https://doi.org/10.1234/mismatch" }),
    ];
    const rows = await auditSubmission(items, "ieee-acm");
    expect(rows.filter(r => r.level === "fix").map(r => r.message)).toEqual(["diag-non-standard-doi", "submission-elsewhere-doi"]);
    expect(rows.filter(r => r.message === "submission-conflicting-doi").map(r => r.item.id)).toEqual([2, 5]);
    expect(rows.filter(r => r.message === "submission-repeated-doi").map(r => r.item.id)).toEqual([1, 2]);
    expect(rows).toHaveLength(6);
  });

  it("does not conflate a correction, concern and retraction or reuse evidence for a changed DOI", async () => {
    const a = paper(1, { extra: "Editorial Notice: Correction (10.1234/notice)\nIntegrity Alert: correction" });
    const b = paper(2, { extra: "Editorial Notice: Retracted (10.1234/paper2)" });
    replaceTracking(new Map([
      [trackKey(a), { key: trackKey(a), doi: "10.1234/paper1", notices: ["correction:10.1234/notice", "concern:"], missing: ["openalex"] }],
      [trackKey(b), { key: trackKey(b), doi: "10.1234/stale", notices: ["retracted:10.1234/notice"] }],
    ]));
    expect((await auditSubmission([a, b], "apa7")).map(r => r.message)).toEqual([
      "submission-incomplete-coverage",
      "diag-editorial-correction",
      "diag-editorial-concern",
    ]);
  });

  it("warns about both linked versions only when they are selected in the same library", async () => {
    const formal = paper(1);
    const preprint = paper(2, { DOI: "", url: "https://arxiv.org/abs/2512.01234" }, { itemType: "preprint", relatedItems: [formal.key] });
    const other = paper(3, { DOI: "10.1101/example" }, { itemType: "preprint", libraryID: 2, relatedItems: [formal.key] });
    const rows = await auditSubmission([preprint, other, formal], "ieee-acm");
    expect(rows.map(r => r.item.id)).toEqual([2, 1]);
    expect(rows.every(r => r.message === "submission-linked-versions")).toBe(true);
    expect(await auditSubmission([preprint], "ieee-acm")).toEqual([]);
  });

  it("rejects stale publication links for a preprint without a DOI", async () => {
    const formal = paper(1);
    const preprint = paper(2, { DOI: "" }, { itemType: "preprint", version: 9, dateModified: "2025-05-01" });
    const row = { key: trackKey(preprint), stamp: "9|2025-05-01|0|1", doi: "", status: "version" as const, publishedDOI: "10.1234/paper1" };
    replaceTracking(new Map([[row.key, row]]));
    expect((await auditSubmission([formal, preprint], "apa7")).map(r => r.message)).toEqual(["submission-linked-versions", "submission-linked-versions"]);
    replaceTracking(new Map([[row.key, { ...row, stamp: "8|2025-04-01|0|1" }]]));
    expect(await auditSubmission([formal, preprint], "apa7")).toEqual([]);
  });

  it("highlights scientifically conflicting titles for the same DOI", async () => {
    const items = [paper(1, { title: "Redox of Fe²⁺" }), paper(2, { title: "Redox of Fe²⁻", DOI: "10.1234/paper1" })];
    const rows = await auditSubmission(items, "apa7");
    expect(rows.map(r => r.message)).toEqual(["submission-conflicting-titles", "submission-conflicting-titles"]);
  });

  it("requires agreement on journal name and a valid shared ISSN before reporting an abbreviation conflict", async () => {
    const items = [
      paper(1),
      paper(2, { journalAbbreviation: "Nat." }),
      paper(3, { publicationTitle: "Different" }),
      paper(4, { ISSN: "1234-5678" }),
      paper(5, { journalAbbreviation: "Nat. (London)" }, { libraryID: 2 }),
      paper(6, { date: "2000", journalAbbreviation: "Nat. (London)" }),
    ];
    const rows = await auditSubmission(items, "ieee-acm");
    expect(rows.map(r => [r.item.id, r.level, r.message])).toEqual([[1, "fix", "submission-journal-abbr"], [2, "fix", "submission-journal-abbr"]]);
  });

  it("distinguishes online-only dates from missing fields and checks chapter requirements", async () => {
    const a = paper(1, { volume: "", pages: "" });
    const b = paper(2, { volume: "", pages: "" });
    const c = paper(3, {}, { itemType: "bookSection" });
    setManualTimelineOverride(1, a.key, { online: "2025-04-01" });
    const rows = await auditSubmission([a, b, c], "ieee-acm");
    expect(rows.map(r => [r.item.id, r.level, r.message])).toEqual([
      [1, "waiting", "submission-online-first"],
      [2, "review", "volume, pages"],
      [3, "review", "bookTitle, publisher"],
    ]);
  });

  it("interrupts a long selection at a yield before reading the next page", async () => {
    const controller = new AbortController();
    const read = vi.fn(() => true);
    const items = Array.from({ length: 1000 }, (_, i) => paper(i, {}, { isRegularItem: read }));
    await expect(auditSubmission(items, "apa7", controller.signal, async () => controller.abort())).rejects.toMatchObject({ name: "AbortError" });
    expect(read.mock.calls.length).toBeLessThan(200);
    await expect(auditSubmission([], "apa7", controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });
});
