import type { OpenAlexAuthorship } from "../metadata/tool-update-metadata/services/openalex-service";
import type { RawCreatorLike } from "./primary-creators";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractResearchMetadataFromOpenAlex } from "../metadata/research-metadata";
import { extractDedupedPaperAuthors, resolveVerifiedPaperAttribution } from "./author-attribution";
import { normalizeValidOrcid } from "./author-lookup";
import { matchPaperAuthors } from "./author-matching";
import { extractFirstLastAuthors } from "./primary-creators";

const doi = "10.1000/test";
const orcid = "0000-0002-1825-0097";
function local(firstName: string, lastName: string): RawCreatorLike {
  return { firstName, lastName, creatorType: "author" };
}
function external(name: string, id?: string, raw?: string): OpenAlexAuthorship {
  return { author: { display_name: name, id }, raw_author_name: raw, is_corresponding: true, institutions: [{ display_name: "University A" }] };
}
function extract(creators: RawCreatorLike[], authorships: OpenAlexAuthorship[], includeIssues = false) {
  return extractResearchMetadataFromOpenAlex({ doi, authorships }, { expectedDOI: doi, creators, includeIssues });
}

describe("one-to-one byline attribution", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["María", "García", "Maria Garcia", "orthography"],
    ["Jean‑Paul", "O’Neil", "Jean-Paul O'Neil", "orthography"],
    ["José Manuel", "de la Cruz", "de la Cruz, Jose Manuel", "reversed"],
    ["Wei", "Wang", "Wang Wei", "reversed"],
    ["Xiao-Ming", "Ouyang", "Ou Yang Xiaoming", "pinyin"],
    ["Xiaoming", "Wang", "Xiao Ming Wang", "pinyin"],
    ["小明", "欧阳", "欧阳 小明", "orthography"],
    ["John P.", "Smith", "John Paul Smith", "middle"],
    ["John Paul", "Smith", "John P Smith", "middle"],
    ["Bo", "Chen", "Bo Chen", "full"],
  ])("matches %s %s to %s only with complete given and family names", (first, last, name, method) => {
    const result = extract([local(first, last)], [external(name, "A1")]);
    expect(result?.authors[0]).toMatchObject({ matchedCreatorIndex: 0, matchMethod: method, openAlexID: "A1" });
  });

  it.each([
    ["B.", "Chen", "Bo Chen"],
    ["L.", "Chen", "L. Chen"],
    ["J.-P.", "Smith", "Jean Paul Smith"],
    ["JP", "Smith", "JP Smith"],
    ["John", "Smith", "J. Smith"],
    ["", "Wang", "Wei Wang"],
    ["", "van der Waals", "van der Waals"],
    ["", "欧阳", "欧阳"],
    ["John Paul", "Smith", "John Philip Smith"],
    ["James", "Smith", "John Smith"],
    ["Wei", "Wang", "王伟"],
    ["Wei", "Wang", "Weiming Wang"],
    ["Xiaoming", "Wang", "Xiaom Ing Wang"],
    ["Maria", "de la Cruz", "Maria Cruz"],
    ["太郎", "はら", "ばら太郎"],
  ])("never promotes weak or conflicting evidence for %s %s → %s", (first, last, name) => {
    expect(extract([local(first, last)], [external(name, "A1")])).toBeNull();
  });

  it("retains initials only as a diagnosis without exporting a corresponding person", () => {
    const creators = [local("B.", "Chen")];
    const row = extract(creators, [external("Bo Chen", "A1")], true)!;
    expect(row).toMatchObject({ verifiedAuthorCount: 0, correspondingAuthors: [], issues: [{ creatorIndex: 0, reason: "weak" }] });
    const authors = extractDedupedPaperAuthors(creators);
    expect(resolveVerifiedPaperAttribution(authors, row)).toBeNull();
    expect(authors[0].matchIssue).toBe("weak");
  });

  it("does not leak an author ID to the editor, collective or unknown numeric role", () => {
    vi.stubGlobal("Zotero", { CreatorTypes: { getName: (id: number) => ["", "author", "editor"][id] } });
    const creators = [
      { name: "Wei Wang", creatorTypeID: 2 },
      { name: "Human Genome Consortium", creatorTypeID: 1 },
      { name: "Wei Wang", creatorTypeID: 1 },
      { name: "Alice Smith", creatorTypeID: 88 },
    ];
    const result = extract(creators, [external("Alice Smith"), external("Wei Wang"), external("Human Genome Consortium")]);
    expect(result?.authors).toHaveLength(1);
    expect(result?.authors[0]).toMatchObject({ matchedCreatorIndex: 2, position: 2, name: "Wei Wang" });
    expect(extractFirstLastAuthors(creators, "journalArticle")).toEqual({ firstAuthor: "Human Genome Consortium", lastAuthor: "Wei Wang", total: 2 });
    const rows = extractDedupedPaperAuthors(creators);
    expect(rows[0].collective).toBe(true);
    expect(resolveVerifiedPaperAttribution(rows, result)?.matchedByKey.get(rows[1].key)?.matchedCreatorIndex).toBe(2);
    expect(resolveVerifiedPaperAttribution(extractDedupedPaperAuthors(creators.slice(1)), result)).toBeNull();
  });

  it("rejects collisions in either direction and never breaks a tie by row order", () => {
    const first = local("Wei", "Wang");
    const second = local("Wang", "Wei");
    const work = [external("Wang Wei", "A1")];
    for (const rows of [[first, second], [second, first], [first, first]]) {
      const result = extract(rows, work, true);
      expect(result?.authors).toEqual([]);
      expect(result?.issues?.map(x => x.reason)).toEqual(["ambiguous", "ambiguous"]);
    }
    expect(extract([first], [...work, external("Wei Wang", "A2")])).toBeNull();
  });

  it("checks raw and indexed names together without allowing two incompatible attributions", () => {
    const creators = [local("Wei", "Wang"), local("Ming", "Li")];
    expect(extract(creators, [external("Wei Wang", "A1", "W. Wang")])?.authors).toHaveLength(1);
    expect(extract(creators, [external("Wei Wang", "A1", "Ming Li")], true)?.issues?.map(x => x.reason)).toEqual(["conflict", "conflict"]);
    expect(extract(creators, [external("Wei Wang", "A1", "Unrelated Researcher")])).toBeNull();
  });

  it("isolates identifiers assigned to two different signatories and keeps unrelated evidence", () => {
    const creators = [local("Wei", "Wang"), local("Lin", "Chen"), local("Maria", "Garcia")];
    for (const duplicate of [
      [external("Wei Wang", "https://openalex.org/A1"), external("Lin Chen", "a1")],
      ["Wei Wang", "Lin Chen"].map(display_name => ({ author: { display_name, orcid } })),
    ]) {
      const result = extract(creators, [...duplicate, external("Maria Garcia", "A3")]);
      expect(result?.issues?.map(i => i.reason)).toEqual(["conflict", "conflict"]);
      expect(result?.authors.map(a => a.name)).toEqual(["Maria Garcia"]);
    }
  });

  it("requires valid DOI and identifier values and honors explicit non-corresponding flags", () => {
    const creators = [local("Wei", "Wang")];
    const authorships = [{ author: { display_name: "Wei Wang", id: "https://untrusted.invalid/A1", orcid: "0000-0002-1825-0098" } }];
    expect(extract(creators, authorships)?.authors[0]).toMatchObject({ orcid: undefined, openAlexID: undefined, explicitCorresponding: false });
    expect(extractResearchMetadataFromOpenAlex({ doi: "10.1000/fake and extra", authorships }, { expectedDOI: "10.1000/fake and extra", creators })).toBeNull();
    expect(normalizeValidOrcid(`https://untrusted.invalid/${orcid}`)).toBeNull();
    const work = { doi, corresponding_author_ids: ["https://openalex.org/A1"], authorships: [{ ...external("Wei Wang", "A1"), is_corresponding: false }] };
    expect(extractResearchMetadataFromOpenAlex(work, { expectedDOI: doi, creators })?.correspondingAuthors).toEqual([]);
  });

  it("indexes large bylines without relying on positional similarity", () => {
    const names = Array.from({ length: 900 }, (_, i) => `Person${String.fromCharCode(65 + Math.floor(i / 676), 65 + Math.floor(i / 26) % 26, 65 + i % 26)}`);
    const rows = names.map(name => local(name, "Jones"));
    const lookup = matchPaperAuthors(rows, [...names].reverse().map(name => external(`${name} Jones`)));
    expect(lookup.matches.size).toBe(names.length);
    expect(lookup.matches.get(0)?.creator.index).toBe(names.length - 1);
  });
});
