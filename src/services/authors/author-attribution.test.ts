import type { OpenAlexWork } from "../metadata/tool-update-metadata/services/openalex-service";
import type { StoredTimelineEntry } from "../publication-timeline/store";
import { describe, expect, it, vi } from "vitest";
import { dashboardData } from "../publication-timeline/dashboard-data";
import {
  classifyTimelineRowCycle,
  extractDedupedPaperAuthors,
  readCachedOpenAlexResearchByDOI,
  resolvePaperExactCycle,
  resolveVerifiedPaperAttribution,
} from "./author-attribution";

function buildWork(overrides: Partial<OpenAlexWork> = {}): OpenAlexWork {
  return {
    id: "https://openalex.org/W1",
    doi: "https://doi.org/10.1000/test-doi",
    authorships: [
      {
        author_position: "first",
        is_corresponding: false,
        author: { id: "https://openalex.org/A1", display_name: "Wei Zhang", orcid: "https://orcid.org/0000-0002-1825-0097" },
        institutions: [{ display_name: "Tsinghua University", country_code: "CN" }],
      },
      {
        author_position: "last",
        is_corresponding: true,
        author: { id: "https://openalex.org/A2", display_name: "Alice Smith", orcid: "https://orcid.org/0000-0002-1694-233X" },
        institutions: [{ display_name: "MIT", country_code: "US" }],
      },
    ],
    ...overrides,
  };
}

describe("author-attribution", () => {
  it("deduplicates CJK, Western swapped, and diacritic duplicate authors within one paper and ignores editors", () => {
    const cjk = extractDedupedPaperAuthors([
      { firstName: "三", lastName: "张", creatorType: "author" },
      { name: "张三", creatorType: "author" },
      { name: "张 三", creatorType: "author" },
      { firstName: "四", lastName: "李", creatorType: "editor" },
    ], "journalArticle");
    expect(cjk.map(a => a.displayName)).toEqual(["张三"]);

    const western = extractDedupedPaperAuthors([
      { firstName: "José", lastName: "García", creatorType: "author" },
      { firstName: "Garcia", lastName: "Jose", creatorType: "author" },
      { firstName: "Alice", lastName: "Smith", creatorType: "author" },
    ]);
    expect(western).toHaveLength(2);
  });

  it("classifies exact received-to-accepted cycles separately from fallback online/published and invalid spans", () => {
    const entries: StoredTimelineEntry[] = [
      {
        libraryID: 1,
        key: "1:EXACT",
        itemKey: "EXACT",
        journalTitle: "Nature",
        itemType: "journalArticle",
        manual: { received: "2024-01-01", accepted: "2024-02-01", published: "2024-03-01", updatedAt: 1 },
      },
      {
        libraryID: 1,
        key: "1:FALLBACK",
        itemKey: "FALLBACK",
        journalTitle: "Nature",
        itemType: "journalArticle",
        manual: { received: "2024-01-01", online: "2024-03-01", updatedAt: 1 },
      },
      {
        libraryID: 1,
        key: "1:INVERTED",
        itemKey: "INVERTED",
        journalTitle: "Nature",
        itemType: "journalArticle",
        manual: { received: "2024-05-01", accepted: "2024-04-01", updatedAt: 1 },
      },
      {
        libraryID: 1,
        key: "1:MISSING",
        itemKey: "MISSING",
        journalTitle: "Nature",
        itemType: "journalArticle",
        manual: { published: "2024-05-01", updatedAt: 1 },
      },
    ];
    const model = dashboardData(entries, 1);
    const byKey = new Map(model.rows.map(r => [r.entry.itemKey, classifyTimelineRowCycle(r)]));

    expect(byKey.get("EXACT")).toEqual({ exactCycleDays: 31, cycleKind: "exact" });
    expect(byKey.get("FALLBACK")).toEqual({ exactCycleDays: null, cycleKind: "fallback" });
    expect(byKey.get("INVERTED")).toEqual({ exactCycleDays: null, cycleKind: "invalid" });
    expect(byKey.get("MISSING")).toEqual({ exactCycleDays: null, cycleKind: "missing" });

    expect(resolvePaperExactCycle({ span: 60, exactCycleDays: null, cycleKind: "fallback" })).toEqual({ days: null, kind: "fallback" });
    expect(resolvePaperExactCycle({ span: 60, exactCycleDays: 45, cycleKind: "exact" })).toEqual({ days: 45, kind: "exact" });
  });

  it("reads cached OpenAlex research attribution with zero network calls and never guesses corresponding authors", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const creators = [
      { firstName: "Wei", lastName: "Zhang", creatorType: "author" },
      { firstName: "Alice", lastName: "Smith", creatorType: "author" },
    ];
    const cacheReader = vi.fn(async (key: string) => {
      if (key.includes("10.1000%2Ftest-doi") && key.includes("Accept")) {
        return {
          status: 200,
          response: JSON.stringify(buildWork()),
        };
      }
      return undefined;
    });

    const extraction = await readCachedOpenAlexResearchByDOI("10.1000/test-doi", creators, {
      politeEmail: "research@example.org",
      cacheReader,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(extraction?.correspondingAuthors.map(a => a.name)).toEqual(["Alice Smith"]);

    const paperAuthors = extractDedupedPaperAuthors(creators);
    const attr = resolveVerifiedPaperAttribution(paperAuthors, extraction);
    expect(attr?.verifiedCorrespondingKeys.size).toBe(1);
    expect(attr?.verifiedCorrespondingKeys.has(paperAuthors[1].key)).toBe(true);
    expect(attr?.verifiedCorrespondingKeys.has(paperAuthors[0].key)).toBe(false);

    // When OpenAlex explicitly reports no corresponding authors, never guess last author.
    const noCorrCache = vi.fn(async () => ({
      status: 200,
      response: JSON.stringify(buildWork({
        authorships: [
          { author_position: "first", is_corresponding: false, author: { id: "https://openalex.org/A1", display_name: "Wei Zhang" } },
          { author_position: "last", is_corresponding: false, author: { id: "https://openalex.org/A2", display_name: "Alice Smith" } },
        ],
      })),
    }));
    const noCorr = await readCachedOpenAlexResearchByDOI("10.1000/test-doi", creators, { cacheReader: noCorrCache });
    const noCorrAttr = resolveVerifiedPaperAttribution(paperAuthors, noCorr);
    expect(noCorrAttr?.matchedByKey.size).toBe(2);
    expect(noCorrAttr?.verifiedCorrespondingKeys.size).toBe(0);
    vi.unstubAllGlobals();
  });
});
