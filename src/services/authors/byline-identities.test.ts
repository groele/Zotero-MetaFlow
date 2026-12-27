import type { ResearchMetadataExtraction } from "../metadata/research-metadata";
import type { AuthorPaperInput } from "../publication-timeline/author-stats";
import { describe, expect, it } from "vitest";
import { computeAuthorStats } from "../publication-timeline/author-stats";
import { computeCoauthorStats } from "../publication-timeline/coauthor-stats";
import { prepareAuthorIdentities } from "./analysis-identities";
import { buildAuthorStatsCSV } from "./author-export";
import { summarizeAuthorProfile } from "./author-profile";
import { analyzeResearchTeams } from "./research-team";

const o1 = "0000-0002-1825-0097";
const o2 = "0000-0002-1694-233X";
function paper(key: string, first: string, alex?: string, orcid?: string, institution = "Lab X"): AuthorPaperInput {
  const name = `${first} Wang`;
  const metadata: ResearchMetadataExtraction = {
    doi: `10.1234/${key}`,
    source: "OpenAlex",
    totalOpenAlexAuthors: 2,
    verifiedAuthorCount: 1,
    correspondingAuthors: [],
    authors: [{
      name,
      matchedCreator: name,
      position: 0,
      authorCount: 2,
      explicitCorresponding: false,
      isCorresponding: false,
      openAlexID: alex,
      orcid,
      affiliations: [{ name: institution, source: "institution" }],
    }],
  };
  return {
    itemKey: key,
    itemType: "journalArticle",
    journal: "Example",
    title: `Paper ${key}`,
    year: "2025",
    span: 84,
    creators: [{ firstName: first, lastName: "Wang", creatorType: "author" }, { firstName: "Carol", lastName: "Smith", creatorType: "author" }],
    researchMetadata: alex || orcid ? metadata : null,
  };
}

describe("cross-paper author evidence", () => {
  it("uses compatible bylines and unambiguous identifier links across years and affiliations", () => {
    const papers = [paper("x", "Wei", "A22", o1), paper("y", "Wei Ming", "A22", undefined, "Lab Y"), paper("z", "Wei M.", undefined, o1)];
    const before = JSON.stringify(papers);
    const prepared = prepareAuthorIdentities(papers);
    const index = new Map(prepared.map(row => [row.paper.itemKey, row]));
    const summary = computeAuthorStats(papers, {}, prepared);
    const author = summary.authors.find(row => row.verifiedOrcid)!;
    expect(summary.totalAuthors).toBe(2);
    expect(author.totalPapers).toBe(3);
    expect(author.identityEvidence).toMatchObject({ status: "verified", linkedPapers: 3, openAlexId: "A22", orcid: o1 });
    expect(author.identityEvidence?.aliases).toHaveLength(3);
    expect(summarizeAuthorProfile(author, index).affiliations.map(a => a.name)).toEqual(["Lab X", "Lab Y"]);
    expect(analyzeResearchTeams(author.key, papers, { evidence: index }).groups[0].records).toHaveLength(3);
    expect(computeCoauthorStats(papers, {}, prepared).pairs.map(p => p.sharedPapers)).toEqual([3]);
    expect(buildAuthorStatsCSV([author])).toContain("verified,A22,3");
    expect(JSON.stringify(papers)).toBe(before);
    expect(computeAuthorStats(papers.toReversed()).authors.find(row => row.verifiedOrcid)?.key).toBe(author.key);
  });

  it("does not use co-authors or affiliations alone as identity evidence", () => {
    const group = computeAuthorStats([paper("1", "Wei", "A1", o1), paper("2", "Wei", "A2", o2), paper("3", "Wei")]);
    const people = group.authors.filter(a => a.displayName.includes("Wang"));
    expect(people.map(p => p.totalPapers)).toEqual([1, 1, 1]);
    expect(people.filter(a => a.identityEvidence?.status === "verified")).toHaveLength(2);
    expect(people.find(a => !a.verifiedOrcid)?.identityEvidence?.reasons).toEqual(["unresolved"]);
    expect(group.authors.find(a => a.displayName === "Carol Smith")?.identityEvidence?.status).toBe("name");
  });

  it("blocks a transitive merge when one OpenAlex ID points to two different ORCIDs", () => {
    const people = computeAuthorStats([paper("1", "Li", "A3", o1), paper("2", "Li", "A3", o2), paper("3", "Li", "A3")]).authors.filter(a => a.displayName.includes("Wang"));
    expect(people).toHaveLength(3);
    expect(people.every(a => a.identityEvidence?.status === "review" && a.identityEvidence.reasons.includes("conflict"))).toBe(true);
  });

  it("rejects incompatible full names even when a service supplied one ID for both", () => {
    const people = computeAuthorStats([paper("1", "Wei", "A6"), paper("2", "Wen", "A6")]).authors.filter(a => a.displayName.includes("Wang"));
    expect(people).toHaveLength(2);
    expect(people.every(a => a.identityEvidence?.reasons.includes("incompatible"))).toBe(true);
  });

  it("removes reused identifiers within a paper before assigning roles, names and institutions", () => {
    const input = paper("1", "Wei", "A1", o1);
    const metadata = input.researchMetadata!;
    metadata.authors.push({ ...metadata.authors[0], name: "Carol Smith", matchedCreator: "Carol Smith", position: 1, explicitCorresponding: true });
    metadata.verifiedAuthorCount = 2;
    const group = computeAuthorStats([input]);
    expect(group.authors).toHaveLength(2);
    expect(group.coverage.papersWithVerifiedCorresponding).toBe(0);
    expect(group.coverage.papersWithInstitution).toBe(0);
    expect(group.authors.every(a => !a.verifiedOrcid && a.identityEvidence?.status === "review")).toBe(true);
  });

  it("uses a single node when the same verified person has different bylines with different collaborators", () => {
    const group = [paper("a", "Wei", "A22", o1), paper("b", "Wei", "A22", o1)];
    for (const key of ["c", "d"]) {
      const row = paper(key, "Wei Ming", "A22", o1);
      group.push({ ...row, creators: [row.creators[0], { firstName: "Sam", lastName: "Jones", creatorType: "author" }] });
    }
    const summary = computeCoauthorStats(group);
    expect(summary.pairs).toHaveLength(2);
    expect(summary.clusters).toHaveLength(1);
    expect(summary.clusters[0]).toMatchObject({ memberCount: 3, paperCount: 4, edgeCount: 2 });
    expect(summary.clusters[0].members).toContain("Wei Ming Wang");
  });
});
