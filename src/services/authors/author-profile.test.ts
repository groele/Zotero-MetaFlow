import type { AuthorPaperInput } from "../publication-timeline/author-stats-types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computeAuthorStats } from "../publication-timeline/author-stats";
import { prepareAuthorIdentities } from "./analysis-identities";
import { extractDedupedPaperAuthors, readCachedOpenAlexResearchByDOI, resolveVerifiedPaperAttribution } from "./author-attribution";
import { auditItemAuthors } from "./author-audit";
import { summarizeAuthorProfile } from "./author-profile";
import { readItemCreators } from "./primary-creators";

const creators = [{ firstName: "Wei", lastName: "Wang", creatorType: "author" }];
const expires = Date.now() + 600000;

async function metadata(ids: string[], expiry = expires, doi = "10.1000/test") {
  const response = JSON.stringify({
    doi,
    authorships: ids.map(id => ({
      author: { id, display_name: "Wei Wang" },
      is_corresponding: id === "A1",
      institutions: [{ display_name: id === "A1" ? "University A" : "University B" }],
    })),
  });
  return readCachedOpenAlexResearchByDOI("10.1000/test", creators, {
    cacheReader: async () => ({ status: 200, response, _metaflowCacheExpires: expiry }),
  });
}

describe("author profile evidence", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses the actual creator roles from the host and rejects placeholder signatures", () => {
    vi.stubGlobal("Zotero", { CreatorTypes: { getName: (id: number) => ["", "author", "editor"][id] } });
    const rows = readItemCreators({
      getCreators: () => [
        { name: "Book Editor", creatorTypeID: 2 },
        { name: "Unknown", creatorTypeID: 1 },
        { name: "Wei Wang", creatorTypeID: 1 },
        { name: "Outside Role", creatorTypeID: 98 },
      ],
    } as unknown as Zotero.Item);
    expect(extractDedupedPaperAuthors(rows, "book").map(a => a.displayName)).toEqual(["Wei Wang"]);
    expect(extractDedupedPaperAuthors(rows.slice(0, 2), "book").map(a => a.displayName)).toEqual(["Book Editor"]);
    expect(auditItemAuthors("X", rows.slice(0, 2), "journalArticle")).toMatchObject([{ kind: "missing" }]);
  });

  it("does not trust malformed identifiers, expired cache entries or a response for another DOI", async () => {
    const cacheReader = vi.fn();
    expect(await readCachedOpenAlexResearchByDOI("hello", creators, { cacheReader })).toBeNull();
    expect(cacheReader).not.toHaveBeenCalled();
    expect(await metadata(["A1"], Date.now() - 1)).toBeNull();
    expect(await metadata(["A1"], expires, "10.1000/other")).toBeNull();
  });

  it("keeps duplicate local signatures visible without assigning either person's identity", async () => {
    const local = [...creators, ...creators];
    const byline = extractDedupedPaperAuthors(local, "journalArticle", {}, true);
    expect(byline.map(a => a.rawIndex)).toEqual([0, 1]);
    expect(byline.every(a => a.ambiguous)).toBe(true);
    expect(resolveVerifiedPaperAttribution(byline, await metadata(["A1"]))).toBeNull();
    expect(extractDedupedPaperAuthors(local)).toHaveLength(1);
  });

  it("rejects ambiguous upstream names before attaching any identity", async () => {
    const authors = extractDedupedPaperAuthors(creators);
    const research = await metadata(["A1", "A2"]);
    expect(research?.authors).toHaveLength(0);
    expect(research?.issues).toEqual([{ creatorIndex: 0, reason: "ambiguous" }]);
    expect(resolveVerifiedPaperAttribution(authors, research)).toBeNull();
    expect(authors[0].ambiguous).toBe(true);
  });

  it("limits institution history, paper samples and cached evidence to one identity", async () => {
    const a = await metadata(["A1"]);
    const b = await metadata(["A2"]);
    const papers: AuthorPaperInput[] = [a, b, a, null, a, a].map((researchMetadata, i) => ({
      itemKey: String(i),
      creators,
      journal: "Example",
      year: String(2020 + i),
      title: `Paper <i>${i}</i>`,
      span: null,
      researchMetadata,
    }));
    const prepared = prepareAuthorIdentities(papers);
    const index = new Map(prepared.map(r => [r.paper.itemKey, r]));
    const profiles = computeAuthorStats(papers, undefined, prepared).authors.map(row => summarizeAuthorProfile(row, index));
    expect(profiles).toHaveLength(3);
    const profile = profiles.find(p => p.openAlexId === "A1")!;
    expect(profile.expires).toBe(expires);
    expect(profile.verifiedKeys).toEqual(["0", "2", "4", "5"]);
    expect(profile.affiliations).toEqual([{ name: "University A", earliest: "2020", latest: "2025", keys: profile.verifiedKeys }]);
    expect(profile.samples.map(s => s.key)).toEqual(["5", "4", "2"]);
    expect(profile.samples[0]).toMatchObject({ title: "Paper 5", corresponding: true, position: 1, total: 1 });
    expect(profiles.find(p => !p.openAlexId)).toMatchObject({ uncertainKeys: ["3"], affiliations: [], verifiedKeys: [] });
  });
});
