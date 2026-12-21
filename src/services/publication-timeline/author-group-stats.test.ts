import { describe, expect, it } from "vitest";
import { extractResearchMetadataFromOpenAlex } from "../metadata/research-metadata";
import { computeAnnualHeatmapMatrix, computeInstitutionComparison, computeJournalComparison } from "./author-group-stats";
import { computeAuthorStats } from "./author-stats";

describe("author-group-stats", () => {
  const p1Creators = [
    { firstName: "Wei", lastName: "Zhang", creatorType: "author" },
    { firstName: "Lin", lastName: "Chen", creatorType: "author" },
    { firstName: "Alice", lastName: "Smith", creatorType: "author" },
  ];
  const p1Research = extractResearchMetadataFromOpenAlex({
    id: "https://openalex.org/W1",
    doi: "https://doi.org/10.1000/p1",
    authorships: [
      {
        author_position: "first",
        is_corresponding: false,
        author: { id: "A1", display_name: "Wei Zhang" },
        institutions: [{ display_name: "Peking University", country_code: "CN", ror: "https://ror.org/02v51f717" }],
      },
      {
        author_position: "middle",
        is_corresponding: true,
        author: { id: "A2", display_name: "Lin Chen" },
        institutions: [{ display_name: "Peking University", country_code: "CN", ror: "https://ror.org/02v51f717" }],
      },
      {
        author_position: "last",
        is_corresponding: false,
        author: { id: "A3", display_name: "Alice Smith" },
        institutions: [{ display_name: "MIT", country_code: "US", ror: "https://ror.org/042nb2s44" }],
      },
    ],
  }, { expectedDOI: "10.1000/p1", creators: p1Creators });

  it("deduplicates papers per institution, computes fractional credit, and tracks unknown coverage", () => {
    const result = computeInstitutionComparison([
      { itemKey: "P1", journal: "Nature", year: "2024", span: 50, exactCycleDays: 50, cycleKind: "exact", creators: p1Creators, researchMetadata: p1Research },
      { itemKey: "P1", journal: "Nature", year: "2024", span: 50, exactCycleDays: 50, cycleKind: "exact", creators: p1Creators, researchMetadata: p1Research },
      { itemKey: "P2", journal: "Science", year: "2025", span: null, hasTimeline: false, creators: [{ firstName: "Wei", lastName: "Zhang" }] },
    ]);

    expect(result.scopedPapers).toBe(2);
    expect(result.papersWithKnownInstitution).toBe(1);
    expect(result.papersUnknownInstitution).toBe(1);
    expect(result.knownCoveragePct).toBe(50);
    expect(result.unknownItemKeys).toEqual(["P2"]);

    const pku = result.institutions.find(i => i.name === "Peking University")!;
    const mit = result.institutions.find(i => i.name === "MIT")!;
    // Two authors at PKU on P1 still count as 1 unique paper, 0.5 fractional credit across 2 unique institutions
    expect(pku.totalPapers).toBe(1);
    expect(pku.fractionalPapers).toBe(0.5);
    expect(pku.authorCount).toBe(2);
    expect(pku.verifiedCorrespondingPapers).toBe(1);
    expect(pku.medianCycleDays).toBe(50);
    expect(mit.totalPapers).toBe(1);
    expect(mit.fractionalPapers).toBe(0.5);
    expect(mit.authorCount).toBe(1);
    expect(mit.verifiedCorrespondingPapers).toBe(0);
  });

  it("compares journals with paper dedup, unknown journal coverage, and exact cycles", () => {
    const result = computeJournalComparison([
      { itemKey: "J1", journal: "Nature", year: "2024", span: 40, exactCycleDays: 40, cycleKind: "exact", creators: p1Creators, researchMetadata: p1Research },
      { itemKey: "J2", journal: "nature", year: "2025", span: 80, exactCycleDays: 80, cycleKind: "exact", creators: [{ firstName: "Solo", lastName: "Author" }] },
      { itemKey: "J2", journal: "Nature", year: "2025", span: 80, exactCycleDays: 80, cycleKind: "exact", creators: [{ firstName: "Solo", lastName: "Author" }] },
      { itemKey: "J3", journal: "", year: "2025", span: null, hasTimeline: false, creators: [{ firstName: "Solo", lastName: "Author" }] },
    ]);

    expect(result.scopedPapers).toBe(3);
    expect(result.papersWithKnownJournal).toBe(2);
    expect(result.papersUnknownJournal).toBe(1);
    expect(result.unknownItemKeys).toEqual(["J3"]);
    expect(result.journals).toHaveLength(1);
    expect(result.journals[0]).toMatchObject({
      name: "Nature",
      totalPapers: 2,
      authorCount: 4,
      collaborativePapers: 1,
      collaborationRate: 50,
      verifiedCorrespondingPapers: 1,
      cycleCount: 2,
      medianCycleDays: 60,
      iqrCycleDays: 20,
    });
  });

  it("computes deduplicated annual heatmap year totals and never fabricates missing years", () => {
    const summary = computeAuthorStats([
      { itemKey: "H1", journal: "Nature", year: "2024", span: null, hasTimeline: false, creators: p1Creators },
      { itemKey: "H2", journal: "Nature", year: "2025", span: null, hasTimeline: false, creators: [p1Creators[0]] },
      { itemKey: "H3", journal: "Science", year: "", span: null, hasTimeline: false, creators: [p1Creators[0]] },
    ]);

    const matrix = computeAnnualHeatmapMatrix(summary.authors);
    expect(matrix.years).toEqual(["2024", "2025"]);
    // H1 has 3 co-authors in 2024, yet unique year total MUST be 1 (not 3)
    expect(matrix.yearTotals).toEqual([
      { year: "2024", uniquePaperCount: 1, itemKeys: ["H1"] },
      { year: "2025", uniquePaperCount: 1, itemKeys: ["H2"] },
    ]);
    expect(matrix.missingYearPaperCount).toBe(1);
    expect(matrix.missingYearItemKeys).toEqual(["H3"]);
  });
});
