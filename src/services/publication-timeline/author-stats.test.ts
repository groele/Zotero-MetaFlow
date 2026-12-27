import { describe, expect, it } from "vitest";
import { extractResearchMetadataFromOpenAlex } from "../metadata/research-metadata";
import { computeAuthorStats, sortAuthorStats } from "./author-stats";

describe("computeAuthorStats", () => {
  it("aggregates author counts, roles, journals, years, and cycle medians", () => {
    const result = computeAuthorStats([
      {
        itemKey: "P1",
        journal: "Nature Physics",
        year: "2024",
        span: 100,
        creators: [
          { firstName: "Wei", lastName: "Zhang", creatorType: "author" },
          { firstName: "Lin", lastName: "Chen", creatorType: "author" },
          { firstName: "Alice", lastName: "Smith", creatorType: "author" },
          { firstName: "Ignore", lastName: "Editor", creatorType: "editor" },
        ],
      },
      {
        itemKey: "P2",
        journal: "Nature Physics",
        year: "2025",
        span: 60,
        creators: [
          { firstName: "Wei", lastName: "Zhang", creatorType: "author" },
          { firstName: "Bob", lastName: "Lee", creatorType: "author" },
        ],
      },
      {
        itemKey: "P3",
        journal: "PRL",
        year: "2023",
        span: null,
        creators: [
          { firstName: "Alice", lastName: "Smith", creatorType: "author" },
          { firstName: "Zhang", lastName: "Wei", creatorType: "author" },
        ],
      },
    ]);

    expect(result.totalPapers).toBe(3);
    expect(result.totalAuthors).toBe(4);
    expect(result.multiPaperAuthors).toBe(2);
    expect(result.avgAuthorsPerPaper).toBe(2.3);

    const zhang = result.authors.find(a => a.displayName === "Wei Zhang");
    expect(zhang).toBeDefined();
    expect(zhang?.totalPapers).toBe(3);
    expect(zhang?.fractionalPapers).toBe(1.33);
    expect(zhang?.soloPaperCount).toBe(0);
    expect(zhang?.firstMultiAuthorCount).toBe(2);
    expect(zhang?.firstAuthorCount).toBe(2);
    expect(zhang?.lastAuthorCount).toBe(1);
    expect(zhang?.coAuthorCount).toBe(0);
    expect(zhang!.soloPaperCount + zhang!.firstMultiAuthorCount + zhang!.coAuthorCount + zhang!.lastAuthorCount).toBe(zhang!.totalPapers);
    expect(zhang?.verifiedCorrespondingCount).toBe(0);
    expect(zhang?.leadPaperCount).toBe(3);
    expect(zhang?.leadRatio).toBe(100);
    expect(zhang?.journalCount).toBe(2);
    expect(zhang?.topJournalShare).toBe(66.7);
    expect(zhang?.topJournals[0]).toEqual({ name: "Nature Physics", count: 2 });
    expect(zhang?.firstYear).toBe("2023");
    expect(zhang?.latestYear).toBe("2025");
    expect(zhang?.peakYear).toBe("2025");
    expect(zhang?.peakCount).toBe(1);
    expect(zhang?.trend).toBe("rising");
    expect(zhang?.cycleCount).toBe(2);
    expect(zhang?.medianCycleDays).toBe(80);
    expect(zhang?.q1CycleDays).toBe(70);
    expect(zhang?.q3CycleDays).toBe(90);
    expect(zhang?.iqrCycleDays).toBe(20);
    expect(zhang?.avgCycleDays).toBe(80);
    expect(zhang?.fastestCycleDays).toBe(60);
    expect(zhang?.slowestCycleDays).toBe(100);
    expect(zhang?.itemKeys).toEqual(["P1", "P2", "P3"]);
    expect(zhang?.annualBreakdown.map(y => y.year)).toEqual(["2023", "2024", "2025"]);
    expect(zhang?.topCoauthors.find(c => c.displayName === "Alice Smith")).toMatchObject({
      sharedPapers: 2,
      itemKeys: ["P1", "P3"],
    });

    const chen = result.authors.find(a => a.displayName === "Lin Chen");
    expect(chen?.coAuthorCount).toBe(1);
    expect(result.authors.find(a => a.displayName.includes("Editor"))).toBeUndefined();
  });

  it("deduplicates duplicate itemKeys and duplicate authors within one paper", () => {
    const result = computeAuthorStats([
      {
        itemKey: "S1",
        journal: "Science",
        year: "2024",
        span: 45,
        creators: [
          { firstName: "José", lastName: "García", creatorType: "author" },
          { firstName: "Jose", lastName: "Garcia", creatorType: "author" },
        ],
      },
      {
        itemKey: "S1",
        journal: "Science",
        year: "2024",
        span: 45,
        creators: [
          { firstName: "José", lastName: "García", creatorType: "author" },
        ],
      },
    ]);

    expect(result.coverage.scopedPapers).toBe(1);
    expect(result.totalAuthors).toBe(1);
    expect(result.authors[0].totalPapers).toBe(1);
    expect(result.authors[0].itemKeys).toEqual(["S1"]);
    expect(result.authors[0].firstAuthorCount).toBe(1);
    expect(result.authors[0].lastAuthorCount).toBe(0);
    expect(result.authors[0].coAuthorCount).toBe(0);
  });

  it("distinguishes verified corresponding authors from positional first/last and excludes fallback cycles from median/IQR", () => {
    const p1Creators = [
      { firstName: "Wei", lastName: "Zhang", creatorType: "author" },
      { firstName: "Lin", lastName: "Chen", creatorType: "author" },
      { firstName: "Alice", lastName: "Smith", creatorType: "author" },
    ];
    const verified = extractResearchMetadataFromOpenAlex({
      id: "https://openalex.org/W10",
      doi: "https://doi.org/10.1000/p1",
      authorships: [
        { author_position: "first", is_corresponding: false, author: { id: "A1", display_name: "Wei Zhang" } },
        {
          author_position: "middle",
          is_corresponding: true,
          author: { id: "A2", display_name: "Lin Chen", orcid: "https://orcid.org/0000-0002-1825-0097" },
          institutions: [{ display_name: "Peking University", country_code: "CN" }],
        },
        { author_position: "last", is_corresponding: false, author: { id: "A3", display_name: "Alice Smith" } },
      ],
    }, { expectedDOI: "10.1000/p1", creators: p1Creators });

    const summary = computeAuthorStats([
      { itemKey: "P1", journal: "Nature", year: "2024", span: 40, exactCycleDays: 40, cycleKind: "exact", creators: p1Creators, researchMetadata: verified },
      { itemKey: "P2", journal: "Nature", year: "2025", span: 80, exactCycleDays: 80, cycleKind: "exact", creators: [{ firstName: "Lin", lastName: "Chen" }, { firstName: "Alice", lastName: "Smith" }] },
      { itemKey: "P3", journal: "Small", year: "2025", span: 300, exactCycleDays: null, cycleKind: "fallback", creators: [{ firstName: "Lin", lastName: "Chen" }, { firstName: "Alice", lastName: "Smith" }] },
      { itemKey: "P4", journal: "Small", year: "2025", span: null, exactCycleDays: null, cycleKind: "missing", creators: [] },
    ]);

    expect(summary.coverage).toEqual({
      scopedPapers: 4,
      papersWithTimeline: 3,
      papersWithoutTimeline: 1,
      papersWithAuthors: 3,
      papersMissingAuthors: 1,
      authorCoveragePct: 75,
      papersMissingYear: 0,
      papersWithInstitution: 1,
      papersMissingInstitution: 3,
      institutionCoveragePct: 25,
      papersWithJournal: 4,
      papersMissingJournal: 0,
      journalCoveragePct: 100,
      papersWithVerifiedMetadata: 1,
      papersWithVerifiedCorresponding: 1,
      papersMissingCorresponding: 2,
      correspondingCoveragePct: 33.3,
      exactCyclePapers: 2,
      fallbackCyclePapers: 1,
      missingCyclePapers: 0,
      exactCycleCoveragePct: 66.7,
      exactCycleMedianDays: 60,
      exactCycleQ1Days: 50,
      exactCycleQ3Days: 70,
      exactCycleIqrDays: 20,
    });

    const chen = summary.authors.find(a => a.verifiedOrcid === "0000-0002-1825-0097")!;
    const smith = summary.authors.find(a => a.displayName === "Alice Smith · A3")!;

    // Only a verified middle author has corresponding credit.
    expect(chen.verifiedCorrespondingCount).toBe(1);
    expect(chen.verifiedCorrespondingItemKeys).toEqual(["P1"]);
    expect(chen.verifiedOrcid).toBe("0000-0002-1825-0097");
    expect(chen.affiliations).toEqual(["Peking University"]);
    expect(smith.lastAuthorCount).toBe(1);
    expect(smith.verifiedCorrespondingCount).toBe(0);

    const unresolved = summary.authors.find(a => a.displayName === "Lin Chen · ?")!;
    expect(chen.cycleCount).toBe(1);
    expect(chen.medianCycleDays).toBe(40);
    expect(unresolved.fallbackCycleCount).toBe(1);
    expect(unresolved.medianCycleDays).toBe(80);
    expect(unresolved.verifiedCorrespondingCount).toBe(0);

    const byCorr = sortAuthorStats([...summary.authors], "corresponding", false);
    expect(byCorr[0].key).toBe(chen.key);
  });

  it("returns empty summary for empty input and sorts missing cycle days last", () => {
    const empty = computeAuthorStats([]);
    expect(empty).toEqual({
      totalAuthors: 0,
      totalPapers: 0,
      multiPaperAuthors: 0,
      avgAuthorsPerPaper: 0,
      avgLeadRatio: 0,
      risingAuthors: 0,
      latestLibraryYear: null,
      topAuthor: null,
      coverage: {
        scopedPapers: 0,
        papersWithTimeline: 0,
        papersWithoutTimeline: 0,
        papersWithAuthors: 0,
        papersMissingAuthors: 0,
        authorCoveragePct: 0,
        papersMissingYear: 0,
        papersWithInstitution: 0,
        papersMissingInstitution: 0,
        institutionCoveragePct: 0,
        papersWithJournal: 0,
        papersMissingJournal: 0,
        journalCoveragePct: 0,
        papersWithVerifiedMetadata: 0,
        papersWithVerifiedCorresponding: 0,
        papersMissingCorresponding: 0,
        correspondingCoveragePct: 0,
        exactCyclePapers: 0,
        fallbackCyclePapers: 0,
        missingCyclePapers: 0,
        exactCycleCoveragePct: 0,
        exactCycleMedianDays: null,
        exactCycleQ1Days: null,
        exactCycleQ3Days: null,
        exactCycleIqrDays: null,
      },
      authors: [],
    });

    const summary = computeAuthorStats([
      { itemKey: "A", journal: "J1", year: "2024", span: 120, creators: [{ name: "Author Slow" }] },
      { itemKey: "B", journal: "J1", year: "2025", span: 30, creators: [{ name: "Author Fast" }] },
      { itemKey: "C", journal: "J1", year: "2022", span: null, creators: [{ name: "Author Unknown" }] },
    ]);

    const sorted = sortAuthorStats([...summary.authors], "cycle", true);
    expect(sorted.map(a => a.displayName)).toEqual(["Author Fast", "Author Slow", "Author Unknown"]);
  });

  it("keeps namesakes with different ORCIDs and unresolved papers in separate rows", () => {
    const creators = [{ firstName: "Wei", lastName: "Wang", creatorType: "author" }];
    const meta1 = extractResearchMetadataFromOpenAlex({
      id: "https://openalex.org/W1",
      doi: "https://doi.org/10.1000/o1",
      authorships: [{ author_position: "first", is_corresponding: false, author: { id: "A1", display_name: "Wei Wang", orcid: "0000-0002-1825-0097" } }],
    }, { expectedDOI: "10.1000/o1", creators });
    const meta2 = extractResearchMetadataFromOpenAlex({
      id: "https://openalex.org/W2",
      doi: "https://doi.org/10.1000/o2",
      authorships: [{ author_position: "first", is_corresponding: false, author: { id: "A2", display_name: "Wei Wang", orcid: "0000-0002-1694-233X" } }],
    }, { expectedDOI: "10.1000/o2", creators });

    const summary = computeAuthorStats([
      { itemKey: "O1", journal: "Nature", year: "2024", span: 40, creators, researchMetadata: meta1 },
      { itemKey: "O2", journal: "Science", year: "2025", span: 50, creators, researchMetadata: meta2 },
      { itemKey: "O3", journal: "Nature", year: "2026", span: 60, creators },
    ]);
    expect(summary.authors).toHaveLength(3);
    expect(summary.authors.find(a => a.verifiedOrcid === "0000-0002-1825-0097")?.itemKeys).toEqual(["O1"]);
    expect(summary.authors.find(a => a.verifiedOrcid === "0000-0002-1694-233X")?.annualBreakdown[0].itemKeys).toEqual(["O2"]);
    expect(summary.authors.find(a => a.verifiedOrcid === null)?.itemKeys).toEqual(["O3"]);
  });
});
