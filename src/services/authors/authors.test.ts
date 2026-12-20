import { describe, expect, it } from "vitest";
import { auditItemAuthors, isInitialsOnly, summarizeAuthorAudit } from "./author-audit";
import { buildAuthorLookupURL, formatAuthorQuery, normalizeValidOrcid } from "./author-lookup";
import { extractFirstLastAuthors, formatCompactAuthorLabel, isCJKName, resolvePrimaryCreatorTypes } from "./primary-creators";

describe("author module hardening", () => {
  it("detects Japanese and Korean names as CJK", () => {
    expect(isCJKName("やまだ たろう")).toBe(true);
    expect(isCJKName("김민수")).toBe(true);
    expect(isCJKName("Kim Minsu")).toBe(false);
    expect(formatCompactAuthorLabel({ firstName: "민수", lastName: "김" })).toBe("김민수");
  });

  it("recognizes initials-only given names in common forms", () => {
    for (const v of ["W.", "W", "J.-P.", "W.Z.", "J. P.", "JP"])
      expect(isInitialsOnly(v)).toBe(true);
    for (const v of ["Wei", "Jean-Pierre", "三", "", "ABC"])
      expect(isInitialsOnly(v)).toBe(false);
  });

  it("does not report patents or films as missing authors", () => {
    expect(auditItemAuthors("P", [{ firstName: "Alice", lastName: "Smith", creatorType: "inventor" }], "patent")).toEqual([]);
    expect(auditItemAuthors("F", [{ firstName: "Ang", lastName: "Lee", creatorType: "director" }])).toEqual([]);
    expect(auditItemAuthors("E", [{ name: "Human Genome Sequencing Center" }])).toEqual([]);
  });

  it("validates ORCID check digits and accepts URL form", () => {
    expect(normalizeValidOrcid("https://orcid.org/0000-0002-1825-0097")).toBe("0000-0002-1825-0097");
    expect(normalizeValidOrcid("0000000218250097")).toBe("0000-0002-1825-0097");
    expect(normalizeValidOrcid("0000-0002-1694-233x")).toBe("0000-0002-1694-233X");
    expect(normalizeValidOrcid("0000-0002-1825-0098")).toBeNull();
    expect(buildAuthorLookupURL("orcid", "Wei Zhang", "0000-0002-1825-0098")).toContain("orcid-search");
  });
});

describe("primary-creators", () => {
  it("maps creator types by Zotero item type including optional thesis advisor", () => {
    expect(resolvePrimaryCreatorTypes("journalArticle")).toEqual(["author"]);
    expect(resolvePrimaryCreatorTypes("patent")).toEqual(["inventor"]);
    expect(resolvePrimaryCreatorTypes("film")).toEqual(["director"]);
    expect(resolvePrimaryCreatorTypes("book")).toEqual(["author", "editor"]);
    expect(resolvePrimaryCreatorTypes("thesis")).toEqual(["author"]);
    expect(resolvePrimaryCreatorTypes("thesis", { includeThesisAdvisor: true })).toEqual(["author", "contributor"]);
  });

  it("extracts first, last, and advisor when enabled", () => {
    const multi = extractFirstLastAuthors([
      { firstName: "Wei", lastName: "Zhang", creatorType: "author" },
      { firstName: "Lin", lastName: "Chen", creatorType: "author" },
      { firstName: "Alice", lastName: "Smith", creatorType: "author" },
      { firstName: "Bob", lastName: "Editor", creatorType: "editor" },
    ], "journalArticle", "full");
    expect(multi).toEqual({ firstAuthor: "Wei Zhang", lastAuthor: "Alice Smith", total: 3 });

    const thesis = extractFirstLastAuthors([
      { firstName: "Ming", lastName: "Li", creatorType: "author" },
      { firstName: "Prof", lastName: "Wang", creatorType: "contributor" },
    ], "thesis", "full", { includeThesisAdvisor: true });
    expect(thesis).toEqual({ firstAuthor: "Ming Li", lastAuthor: "Prof Wang", total: 2 });

    const solo = extractFirstLastAuthors([
      { firstName: "Wei", lastName: "Zhang", creatorType: "author" },
    ], "journalArticle", "last-name");
    expect(solo).toEqual({ firstAuthor: "Zhang", lastAuthor: "", total: 1 });
  });

  it("formats patent inventors and CJK names cleanly", () => {
    const patent = extractFirstLastAuthors([
      { firstName: "三", lastName: "张", creatorType: "inventor" },
      { firstName: "四", lastName: "李", creatorType: "inventor" },
    ], "patent", "cjk-compact");
    expect(patent).toEqual({ firstAuthor: "张三", lastAuthor: "李四", total: 2 });
    expect(formatCompactAuthorLabel({ name: "王 小明" }, "cjk-compact")).toBe("王小明");
  });
});

describe("author-lookup", () => {
  it("formats CJK without spaces and builds safe HTTPS provider URLs", () => {
    expect(formatAuthorQuery("张 三")).toBe("张三");
    expect(formatAuthorQuery("Wei  Zhang")).toBe("Wei Zhang");
    expect(buildAuthorLookupURL("scholar", "Wei Zhang")).toContain("author%3A%22Wei%20Zhang%22");
    expect(buildAuthorLookupURL("scholar", "张 三")).toContain("author%3A%E5%BC%A0%E4%B8%89");
    expect(buildAuthorLookupURL("cnki", "张 三")).toContain("kns.cnki.net");
    expect(buildAuthorLookupURL("openalex", "Wei Zhang")).toContain("openalex.org/authors");
    expect(buildAuthorLookupURL("orcid", "Wei Zhang", "0000-0002-1825-0097")).toBe("https://orcid.org/0000-0002-1825-0097");
    expect(buildAuthorLookupURL("scholar", "   ")).toBeNull();
  });
});

describe("author-audit", () => {
  it("flags missing, initials-only, duplicate, and single-field person authors", () => {
    expect(auditItemAuthors("A", [])[0].kind).toBe("missing");
    const summary = summarizeAuthorAudit([
      { itemKey: "1", creators: [{ firstName: "W.", lastName: "Zhang" }, { firstName: "W.", lastName: "Zhang" }] },
      { itemKey: "2", creators: [{ name: "Jane Doe" }] },
      { itemKey: "3", creators: [{ firstName: "Alice", lastName: "Smith" }] },
    ]);
    expect(summary.totalItems).toBe(3);
    expect(summary.healthyItems).toBe(1);
    expect(summary.initialsOnlyCount).toBe(2);
    expect(summary.duplicateInItemCount).toBe(1);
    expect(summary.singleFieldCount).toBe(1);
  });
});
