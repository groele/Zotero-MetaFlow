import type { AuthorPaperInput } from "../publication-timeline/author-stats-types";
import { describe, expect, it } from "vitest";
import { extractResearchMetadataFromOpenAlex } from "../metadata/research-metadata";
import { normalizeAuthorIdentityKey } from "./author-attribution";
import {
  analyzeResearchTeams,
  buildResearchTeamCSV,
  buildResearchTeamMarkdown,
  buildResearchTeams,
  extractTitleTerms,
  normalizeOpenAlexAuthorId,
  sanitizeTeamExportFileName,
} from "./research-team";

const ORCID_1 = "0000-0002-1825-0097";
const ORCID_2 = "0000-0002-1694-233X";
const ORCID_3 = "0000-0001-5109-3700";

function makeOpenAlex(
  doi: string,
  creators: AuthorPaperInput["creators"],
  authorships: Array<{
    name: string;
    id?: string;
    orcid?: string;
    affiliations?: string[];
    corresponding?: boolean;
  }>,
) {
  return extractResearchMetadataFromOpenAlex(
    {
      id: `https://openalex.org/W-${doi}`,
      doi: `https://doi.org/${doi}`,
      authorships: authorships.map((a, idx) => ({
        author_position: idx === 0 ? "first" : idx === authorships.length - 1 ? "last" : "middle",
        is_corresponding: Boolean(a.corresponding),
        author: {
          id: a.id,
          display_name: a.name,
          orcid: a.orcid,
        },
        institutions: (a.affiliations ?? []).map(display_name => ({ display_name })),
      })),
    },
    { expectedDOI: doi, creators },
  );
}

describe("research-team service", () => {
  it("computes sustained collaboration runs, returning coauthors, shared affiliations, and bilingual topic shifts", () => {
    const key = normalizeAuthorIdentityKey({ firstName: "Wei", lastName: "Zhang" });
    const c1 = [{ firstName: "Wei", lastName: "Zhang" }, { firstName: "Lin", lastName: "Chen" }];
    const c2 = [{ firstName: "Wei", lastName: "Zhang" }, { firstName: "Lin", lastName: "Chen" }, { firstName: "Alice", lastName: "Smith" }];
    const c3 = [{ firstName: "Wei", lastName: "Zhang" }, { firstName: "Lin", lastName: "Chen" }];
    const c4 = [{ firstName: "Wei", lastName: "Zhang" }, { firstName: "Lin", lastName: "Chen" }, { firstName: "Bob", lastName: "Lee" }];

    const papers: AuthorPaperInput[] = [
      {
        itemKey: "P1",
        title: "Perovskite solar cells with Li-ion interface passivation",
        journal: "Nature",
        year: "2021",
        span: 40,
        creators: c1,
        researchMetadata: makeOpenAlex("10.1000/p1", c1, [
          { name: "Wei Zhang", id: "https://openalex.org/A100", orcid: `https://orcid.org/${ORCID_1}`, affiliations: ["Tsinghua University"] },
          { name: "Lin Chen", id: "https://openalex.org/A200", orcid: ORCID_2, affiliations: ["Tsinghua University"] },
        ]),
      },
      {
        itemKey: "P2",
        title: "Perovskite solar modules and 3D encapsulation durability",
        journal: "Science",
        year: "2022",
        span: 50,
        creators: c2,
        researchMetadata: makeOpenAlex("10.1000/p2", c2, [
          { name: "Wei Zhang", id: "A100", affiliations: ["Tsinghua University"] },
          { name: "Lin Chen", id: "A200", affiliations: ["Tsinghua University"] },
          { name: "Alice Smith", id: "A300", affiliations: ["MIT"] },
        ]),
      },
      {
        itemKey: "P3",
        title: "Perovskite tandem stability under thermal cycling",
        journal: "Nature",
        year: "2023",
        span: 60,
        creators: c3,
        researchMetadata: makeOpenAlex("10.1000/p3", c3, [
          { name: "Wei Zhang", id: "https://openalex.org/a100", orcid: ORCID_1, affiliations: ["Peking University"] },
          { name: "Lin Chen", id: "https://openalex.org/A200", orcid: ORCID_2, affiliations: ["Peking University"] },
        ]),
      },
      {
        itemKey: "P4",
        title: "AI discovery for perovskite catalysts and CO2 reduction",
        journal: "Joule",
        year: "2025",
        span: 70,
        creators: c4,
        researchMetadata: makeOpenAlex("10.1000/p4", c4, [
          { name: "Wei Zhang", id: "A100", orcid: ORCID_1, affiliations: ["Peking University"] },
          { name: "Lin Chen", id: "A200", orcid: ORCID_2, affiliations: ["Peking University"] },
          { name: "Bob Lee", id: "A400", affiliations: ["Stanford"] },
        ]),
      },
      {
        itemKey: "P4",
        title: "Duplicate itemKey must be ignored",
        journal: "Joule",
        year: "2025",
        span: 70,
        creators: c4,
      },
    ];

    const analysis = analyzeResearchTeams(key, papers);
    expect(analysis.coverage).toMatchObject({
      totalPapers: 4,
      identifiedPapers: 4,
      nameOnlyPapers: 0,
      datedPapers: 4,
      undatedPapers: 0,
      titledPapers: 4,
      affiliatedPapers: 4,
      distinctVerifiedIdentityCount: 1,
      hasIdentitySplit: false,
      hasConflictingVerifiedIds: false,
    });
    expect(analysis.groups).toHaveLength(1);
    const group = analysis.groups[0];
    expect(group.identityKind).toBe("orcid");
    expect(group.identity).toBe(ORCID_1);
    expect(group.stats.sustainedCollaborators).toBe(1);
    expect(group.stats.maxConsecutiveRunYears).toBe(3);

    const chen = group.peers[0];
    expect(chen.displayName).toBe("Lin Chen");
    expect(chen.identity).toBe(ORCID_2);
    expect(chen.sharedPapers).toBe(4);
    expect(chen.years).toEqual([2021, 2022, 2023, 2025]);
    expect(chen.yearSpan).toBe(5);
    expect(chen.longestRunYears).toBe(3);
    expect(chen.isSustained).toBe(true);
    expect(chen.sharedAffiliations).toEqual(["Tsinghua University", "Peking University"]);

    expect(group.annual.map(a => a.year)).toEqual(["2021", "2022", "2023", "2025"]);
    expect(group.annual[1].returningCollaboratorCount).toBe(1);
    expect(group.annual[1].collaboratorCount).toBe(2);
    expect(group.annual[3].emergingTerms).toContain("AI");
    expect(group.annual[3].emergingTerms).toContain("CO2");
    expect(group.annual[3].continuingTerms).toContain("perovskite");
    expect(group.topicShift?.stableTerms.some(t => t.term === "perovskite" && t.years === 4)).toBe(true);
    expect(group.topicShift?.recentEmergingTerms).toContain("AI");
  });

  it("segments Chinese titles cleanly and filters stopwords while preserving acronyms and formulas", () => {
    const zh = extractTitleTerms("基于深度学习的太阳能电池效率预测研究");
    expect(zh.length).toBeGreaterThanOrEqual(2);
    expect(zh).not.toContain("基于");
    expect(zh).not.toContain("研究");
    expect(zh.some(w => w.includes("电池") || w.includes("太阳") || w.includes("深度"))).toBe(true);

    const en = extractTitleTerms("A 3D study of AI and CO2 reduction on Li-ion cathodes in 2025");
    expect(en).toContain("3D");
    expect(en).toContain("AI");
    expect(en).toContain("CO2");
    expect(en).toContain("li-ion");
    expect(en).toContain("cathodes");
    expect(en).not.toContain("study");
    expect(en).not.toContain("2025");
    expect(en).not.toContain("of");
    expect(normalizeOpenAlexAuthorId("https://openalex.org/a5023")).toBe("A5023");
    expect(normalizeOpenAlexAuthorId("invalid-id")).toBeNull();
  });

  it("keeps conflicting ORCIDs and unverified name-only records strictly separate to avoid merging homonyms", () => {
    const key = normalizeAuthorIdentityKey({ firstName: "Wei", lastName: "Wang" });
    const c1 = [{ firstName: "Wei", lastName: "Wang" }, { firstName: "Ana", lastName: "Diaz" }];
    const c2 = [{ firstName: "Wei", lastName: "Wang" }, { firstName: "Ken", lastName: "Sato" }];
    const c3 = [{ firstName: "Wei", lastName: "Wang" }, { firstName: "Mei", lastName: "Zhou" }];

    const papers: AuthorPaperInput[] = [
      {
        itemKey: "H1",
        title: "Quantum optics cavity design",
        journal: "PRL",
        year: "2023",
        span: 30,
        creators: c1,
        researchMetadata: makeOpenAlex("10.1000/h1", c1, [
          { name: "Wei Wang", id: "https://openalex.org/A11", orcid: ORCID_1, affiliations: ["USTC"] },
          { name: "Ana Diaz", id: "https://openalex.org/A12" },
        ]),
      },
      {
        itemKey: "H2",
        title: "Marine ecology coral reefs",
        journal: "Ecology",
        year: "2024",
        span: 45,
        creators: c2,
        researchMetadata: makeOpenAlex("10.1000/h2", c2, [
          { name: "Wei Wang", id: "https://openalex.org/A21", orcid: ORCID_3, affiliations: ["Ocean Univ"] },
          { name: "Ken Sato", id: "https://openalex.org/A22" },
        ]),
      },
      {
        itemKey: "H3",
        title: "Unverified local record",
        journal: "Local Journal",
        year: "",
        span: null,
        creators: c3,
      },
    ];

    const analysis = analyzeResearchTeams(key, papers);
    expect(analysis.coverage.hasConflictingVerifiedIds).toBe(true);
    expect(analysis.coverage.hasIdentitySplit).toBe(true);
    expect(analysis.coverage.distinctVerifiedIdentityCount).toBe(2);
    expect(analysis.coverage.nameOnlyPapers).toBe(1);
    expect(analysis.coverage.undatedPapers).toBe(1);
    expect(analysis.groups).toHaveLength(3);
    expect(analysis.groups.map(g => g.identityKind)).toEqual(["orcid", "orcid", "name-only"]);
    expect(analysis.groups[2].undatedItemKeys).toEqual(["H3"]);
    expect(buildResearchTeams(key, papers)).toHaveLength(3);
  });

  it("does not merge an OpenAlex ID when two conflicting ORCIDs attach to it, and honors includeThesisAdvisor", () => {
    const key = normalizeAuthorIdentityKey({ firstName: "Lin", lastName: "Sun" });
    const c = [{ firstName: "Lin", lastName: "Sun" }];
    const thesisCreators = [
      { firstName: "Lin", lastName: "Sun", creatorType: "author" },
      { firstName: "Prof", lastName: "Advisor", creatorType: "contributor" },
    ];
    const papers: AuthorPaperInput[] = [
      {
        itemKey: "C1",
        title: "First record",
        journal: "J1",
        year: "2023",
        span: null,
        creators: c,
        researchMetadata: makeOpenAlex("10.1000/c1", c, [{ name: "Lin Sun", id: "A999", orcid: ORCID_1 }]),
      },
      {
        itemKey: "C2",
        title: "Second record",
        journal: "J1",
        year: "2024",
        span: null,
        creators: c,
        researchMetadata: makeOpenAlex("10.1000/c2", c, [{ name: "Lin Sun", id: "A999", orcid: ORCID_2 }]),
      },
      {
        itemKey: "C3",
        title: "Third OpenAlex-only record",
        journal: "J1",
        year: "2025",
        span: null,
        creators: c,
        researchMetadata: makeOpenAlex("10.1000/c3", c, [{ name: "Lin Sun", id: "A999" }]),
      },
      {
        itemKey: "TH1",
        itemType: "thesis",
        title: "Doctoral dissertation",
        journal: "",
        year: "2025",
        span: null,
        creators: thesisCreators,
      },
    ];

    const withoutAdvisor = analyzeResearchTeams(key, papers, { includeThesisAdvisor: false });
    expect(withoutAdvisor.groups.map(g => g.identityKind)).toEqual(["orcid", "orcid", "openalex", "name-only"]);
    expect(withoutAdvisor.groups.find(g => g.identityKind === "name-only")?.peers).toEqual([]);

    const withAdvisor = analyzeResearchTeams(key, papers, { includeThesisAdvisor: true });
    expect(withAdvisor.groups.find(g => g.identityKind === "name-only")?.peers.map(p => p.displayName)).toEqual(["Prof Advisor"]);
  });

  it("exports RFC-4180 formula-safe CSV and readable Markdown summary with evidence limits", () => {
    const key = normalizeAuthorIdentityKey({ name: "=CMD(\"x\")" });
    const papers: AuthorPaperInput[] = [
      {
        itemKey: "E1",
        title: "Catalyst, \"oxide\" synthesis",
        journal: "Nature",
        year: "2024",
        span: null,
        creators: [{ name: "=CMD(\"x\")" }, { name: "+EvilPeer" }],
      },
    ];
    const analysis = analyzeResearchTeams(key, papers);
    const csv = buildResearchTeamCSV("=CMD(\"x\")", analysis);
    const lines = csv.split("\r\n");
    expect(lines[0]).toContain("Author,IdentityKind,IdentityOrNameOnly,Record,Collaborator");
    expect(lines[1]).toContain("EvidenceCoverage");
    expect(csv).toContain("\"'=CMD(\"\"x\"\")\"");
    expect(csv).toContain("'+EvilPeer");
    expect(csv).toContain("\"Catalyst, \"\"oxide\"\" synthesis\"");

    const md = buildResearchTeamMarkdown("Wei Zhang", analysis);
    expect(md).toContain("Evidence coverage: 1 papers");
    expect(md).toContain("Evidence limits:");
    expect(sanitizeTeamExportFileName("Wei / Zhang:*?", "2026-12-21")).toBe("MetaFlow-Team-Wei-Zhang-2026-12-21.csv");
  });
});
