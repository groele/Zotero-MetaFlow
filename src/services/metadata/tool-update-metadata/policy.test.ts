import { describe, expect, it } from "vitest";
import { applyCreatorNameStyle, creatorsHaveAbbreviatedNames, creatorsUseInitials, hasMissingJournalBiblio, isCreatorDowngrade, isDateRefinement, isFullerCreatorList, isInitialsCreator, mergeMetadata, mergeSourcedMetadata, metadataIdentity, metadataMissing, metadataValuesEqual, normalizeDOI, titlesAgree } from "./policy";
import { getOrderedMetadataServices, hasConfiguredSemanticScholarAPI, transformOpenAlexWork } from "./services";

describe("creator name style detection", () => {
  it("transfers attribution only when the later author's full name wins", () => {
    const sources = new Map<string, string>();
    const short = mergeSourcedMetadata(undefined, {
      title: "Test",
      creators: [{ creatorType: "author", firstName: "J.", lastName: "Doe" }],
    }, "Translator", sources);
    const full = mergeSourcedMetadata(short, {
      title: "Alternative",
      creators: [{ creatorType: "author", firstName: "Jane", lastName: "Doe" }],
    }, "Crossref", sources);
    const final = mergeSourcedMetadata(full, short, "OpenAlex", sources);
    expect(final.creators).toEqual([{ creatorType: "author", firstName: "Jane", lastName: "Doe" }]);
    expect(Object.fromEntries(sources)).toEqual({ title: "Translator", creators: "Crossref" });
  });

  it("recognizes initials-only given names from Semantic Scholar", () => {
    expect(isInitialsCreator({ creatorType: "author", firstName: "X.", lastName: "Subirats" })).toBe(true);
    expect(isInitialsCreator({ creatorType: "author", firstName: "M.", lastName: "Abraham" })).toBe(true);
    expect(isInitialsCreator({ creatorType: "author", firstName: "M. H.", lastName: "Smith" })).toBe(true);
    expect(isInitialsCreator({ creatorType: "author", firstName: "J.-P.", lastName: "Sartre" })).toBe(true);
    expect(isInitialsCreator({ creatorType: "author", firstName: "M.H.", lastName: "Abraham" })).toBe(true);
    expect(creatorsUseInitials([
      { creatorType: "author", firstName: "X.", lastName: "Subirats" },
      { creatorType: "author", firstName: "M.", lastName: "Abraham" },
    ])).toBe(true);
  });
  it("keeps full given names including middle initials and accented letters", () => {
    expect(isInitialsCreator({ creatorType: "author", firstName: "Xavier", lastName: "Subirats" })).toBe(false);
    expect(isInitialsCreator({ creatorType: "author", firstName: "Michael H.", lastName: "Abraham" })).toBe(false);
    expect(isInitialsCreator({ creatorType: "author", firstName: "Martí", lastName: "Rosés" })).toBe(false);
    expect(creatorsUseInitials([
      { creatorType: "author", firstName: "Xavier", lastName: "Subirats" },
      { creatorType: "author", firstName: "Michael H.", lastName: "Abraham" },
    ])).toBe(false);
  });
  it("does not classify single-field or placeholder creators as initials", () => {
    expect(isInitialsCreator({ creatorType: "author", name: "X. Subirats" })).toBe(false);
    expect(isInitialsCreator(undefined)).toBe(false);
    expect(creatorsUseInitials(undefined)).toBe(false);
  });
  it("upgrades initials-only creators to fuller creator lists when preferFullCreators is enabled", () => {
    const initials = [{ creatorType: "author" as const, firstName: "X.", lastName: "Subirats" }];
    const full = [{ creatorType: "author" as const, firstName: "Xavier", lastName: "Subirats" }];
    expect(isFullerCreatorList(full, initials)).toBe(true);
    expect(isFullerCreatorList(initials, full)).toBe(false);
    expect(mergeMetadata({ creators: initials }, { creators: full }, true).creators).toEqual(full);
    expect(mergeMetadata({ creators: full }, { creators: initials }, true).creators).toEqual(full);
  });
  it("upgrades middle-initial creators to completely spelled-out names and rejects downgrades or truncation", () => {
    const middleInitial = [
      { creatorType: "author" as const, firstName: "Jack N.", lastName: "Engdahl" },
      { creatorType: "author" as const, firstName: "Harley D.", lastName: "Scammell" },
    ];
    const fullySpelled = [
      { creatorType: "author" as const, firstName: "Jack Nicholas", lastName: "Engdahl" },
      { creatorType: "author" as const, firstName: "Harley David", lastName: "Scammell" },
    ];
    const truncated = [
      { creatorType: "author" as const, firstName: "Jack Nicholas", lastName: "Engdahl" },
    ];
    expect(creatorsHaveAbbreviatedNames(middleInitial)).toBe(true);
    expect(creatorsHaveAbbreviatedNames(fullySpelled)).toBe(false);
    expect(isFullerCreatorList(fullySpelled, middleInitial)).toBe(true);
    expect(isFullerCreatorList(middleInitial, fullySpelled)).toBe(false);
    expect(isFullerCreatorList(truncated, middleInitial)).toBe(false);
    expect(isCreatorDowngrade(fullySpelled, middleInitial)).toBe(true);
    expect(isCreatorDowngrade(fullySpelled, truncated)).toBe(true);
    expect(isCreatorDowngrade(middleInitial, fullySpelled)).toBe(false);
    expect(mergeMetadata({ creators: middleInitial }, { creators: fullySpelled }, true).creators).toEqual(fullySpelled);
    expect(mergeMetadata({ creators: fullySpelled }, { creators: middleInitial }, true).creators).toEqual(fullySpelled);
  });
  it("never abbreviates or rewrites complete author names", () => {
    const authors = [
      { creatorType: "author" as const, firstName: "Xavier", lastName: "Subirats" },
      { creatorType: "author" as const, firstName: "Michael Henry", lastName: "Abraham" },
      { creatorType: "author" as const, name: "NASA" },
    ];
    expect(applyCreatorNameStyle(authors, "initials")).toEqual(authors);
    expect(applyCreatorNameStyle(authors, "full")).toEqual(authors);
  });
});

describe("metadata identity and completion", () => {
  it("normalizes resolver forms and rejects a different DOI even for an identical title", () => {
    expect(normalizeDOI("https://doi.org/10.1234/ABC")).toBe("10.1234/abc");
    expect(normalizeDOI("doi: 10.1234/abc(foo)).")).toBe("10.1234/abc(foo)");
    expect(metadataIdentity({ title: "Same title" }, { DOI: "10.1234/abc" }, { title: "Same title", DOI: "10.9999/wrong" }, "identifier")).toBe(false);
    expect(metadataIdentity({}, { DOI: "10.1234/ABC" }, { DOI: "https://doi.org/10.1234/abc" })).toBe("identifier");
  });
  it("accepts an exact identifier lookup without a returned DOI, but rejects unanchored responses", () => {
    expect(metadataIdentity({}, { PMID: "123" }, { title: "Result" }, "identifier")).toBe("identifier");
    expect(metadataIdentity({ title: "Original" }, {}, { title: "Unrelated" })).toBe(false);
    expect(metadataIdentity({}, {}, { title: "Unrelated" }, "identifier")).toBe(false);
  });
  it("allows documented identifier enrichment to provide the expected published DOI", () => {
    expect(metadataIdentity({ title: "Preprint" }, { arXiv: "2401.12345", DOI: "10.1234/published" }, { DOI: "10.1234/published", title: "Published work" }, "identifier")).toBe("identifier");
  });
  it("requires a strong title match and compatible year for metadata search", () => {
    expect(titlesAgree("Spin dynamics in MoS2", "SPIN dynamics in MoS2.")).toBe(true);
    expect(titlesAgree("Spin dynamics in MoS2", "Spin dynamics in WS2")).toBe(false);
    expect(titlesAgree("基于深度学习的图像识别方法研究", "基于深度学习的语音识别方法研究")).toBe(false);
    expect(titlesAgree("基于深度学习的图像去噪算法研究", "基于深度学习的图像去噪算法研究——以医学图像为例")).toBe(true);
    expect(titlesAgree("Ferroelectricity in ReS2 - Chen - 2024 - Advanced Materials - Wiley Online Library", "Ferroelectricity in ReS2")).toBe(true);
    expect(titlesAgree("Graphene Oxide Membranes - ScienceDirect", "Graphene Oxide Membranes")).toBe(true);
    expect(metadataIdentity({ title: "Same title", date: "2020" }, {}, { title: "Same title", date: "2025" })).toBe(false);
  });
  it("compares HTML and indented MathML formulas without treating formatting as a different work", () => {
    const html = "Ultrafast moiré-resolved spectroscopy of interlayer-exciton thermalization in twisted WSe<sub>2</sub>/WS<sub>2</sub> heterobilayers";
    const formula = "<mml:math xmlns:mml=\"http://www.w3.org/1998/Math/MathML\"><mml:mrow>\n <mml:msub><mml:mi>WSe</mml:mi>\n <mml:mn>2</mml:mn></mml:msub><mml:mo>/</mml:mo>\n <mml:msub><mml:mi>WS</mml:mi><mml:mn>2</mml:mn></mml:msub></mml:mrow></mml:math>";
    expect(titlesAgree(html, html.replace("WSe<sub>2</sub>/WS<sub>2</sub>", formula))).toBe(true);
    expect(titlesAgree("Optical response in WSe<sub>2</sub>", "Optical response in WS<sub>2</sub>")).toBe(false);
    expect(titlesAgree("<i>Spin</i> dynamics", "Spin dynamics")).toBe(true);
  });
  it("fills missing fields without letting a later service overwrite earlier data", () => {
    expect(mergeMetadata({ title: "First", creators: [] }, { title: "Second", date: "2026", creators: [{ creatorType: "author", lastName: "Doe" }] }))
      .toEqual({ title: "First", date: "2026", creators: [{ creatorType: "author", lastName: "Doe" }] });
    expect(metadataMissing({ DOI: "10.1234/a" }, { title: "Original" }, "blank", "journalArticle"))
      .toEqual(["date", "creators", "publicationTitle"]);
    expect(isDateRefinement("2024", "2024-07-28")).toBe(true);
    expect(isDateRefinement("2024-07", "2024-07-28")).toBe(true);
    expect(isDateRefinement("2024", "2025-01-01")).toBe(false);
    expect(mergeMetadata({ title: "First", date: "2024" }, { date: "2024-07-28", volume: "15", issue: "3", pages: "101-110" }))
      .toEqual({ title: "First", date: "2024-07-28", volume: "15", issue: "3", pages: "101-110" });
    expect(hasMissingJournalBiblio({ title: "First", date: "2024", publicationTitle: "Journal" }, {}, "blank", "journalArticle")).toBe(true);
    expect(hasMissingJournalBiblio({ title: "First", date: "2024", publicationTitle: "Journal", volume: "1", issue: "2", pages: "3-4", ISSN: "1234-5678" }, {}, "blank", "journalArticle")).toBe(false);
  });

  it("extracts volume, issue, pages, and year from OpenAlex and prioritizes native translators without API key", () => {
    const oa = transformOpenAlexWork({
      doi: "https://doi.org/10.1038/s41567-024-00001-1",
      title: "Quantum transport in 2D materials",
      publication_date: "2024-08-15",
      type: "article",
      biblio: { volume: "20", issue: "8", first_page: "120", last_page: "128" },
      primary_location: { source: { display_name: "Nature Physics", issn_l: "1745-2473", type: "journal" } },
      authorships: [{ author: { display_name: "Jane Doe" } }],
    });
    expect(oa.volume).toBe("20");
    expect(oa.issue).toBe("8");
    expect(oa.pages).toBe("120-128");
    expect(oa.date).toBe("2024-08-15");
    expect(oa.publicationTitle).toBe("Nature Physics");
    expect(oa.ISSN).toBe("1745-2473");
    expect(hasConfiguredSemanticScholarAPI()).toBe(false);
    const orderedIds = getOrderedMetadataServices().map(s => s.id);
    expect(orderedIds.indexOf("identifiers-translate-service")).toBeLessThan(orderedIds.indexOf("semantic-scholar-service"));
    expect(orderedIds.indexOf("crossref-service")).toBeLessThan(orderedIds.indexOf("semantic-scholar-service"));
    expect(orderedIds.indexOf("openalex-service")).toBeLessThan(orderedIds.indexOf("semantic-scholar-service"));
  });
});

it("compares access dates by UTC time while preserving actual concurrent edits", () => {
  expect(metadataValuesEqual("accessDate", "2026-10-16T04:05:06Z", "2026-10-16 04:05:06")).toBe(true);
  expect(metadataValuesEqual("accessDate", "2026-10-16T04:05:06Z", "2026-10-16 04:05:07")).toBe(false);
  expect(metadataValuesEqual("accessDate", "invalid", "different")).toBe(false);
  expect(metadataValuesEqual("title", "2026-10-16T04:05:06Z", "2026-10-16 04:05:06")).toBe(false);
});
