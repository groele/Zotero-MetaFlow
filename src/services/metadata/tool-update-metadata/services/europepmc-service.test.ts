import { describe, expect, it } from "vitest";
import { buildEuropePMCQueryURL, EuropePMCService, transformEuropePMCResult } from "./europepmc-service";

describe("europePMCService", () => {
  it("builds PMID and PMCID query URLs accurately", () => {
    expect(buildEuropePMCQueryURL({ PMID: "38123456" })).toContain("EXT_ID:38123456");
    expect(buildEuropePMCQueryURL({ PMCID: "pmc10987654" })).toContain("PMCID:PMC10987654");
    expect(buildEuropePMCQueryURL({ PMID: "invalid" })).toBeUndefined();
    expect(EuropePMCService.shouldApply({ item: {} as any, identifiers: { PMID: "12345678" }, isPreprint: false, debug: () => {} })).toBe(true);
    expect(EuropePMCService.shouldApply({ item: {} as any, identifiers: { DOI: "10.1000/test" }, isPreprint: false, debug: () => {} })).toBe(false);
  });

  it("transforms Europe PMC core records with authors, journal fields, and cleaned abstract", () => {
    const transformed = transformEuropePMCResult({
      pmid: "38123456",
      doi: "10.1038/s41586-024-00001-x",
      title: "Single-cell <i>atlas</i> of human tissues.",
      firstPublicationDate: "2024-06-15",
      pageInfo: "101-112",
      abstractText: "<h4>Abstract</h4><p>We profile H<sub>2</sub>O transport &amp; signaling.</p>",
      pubTypeList: { pubType: ["Journal Article"] },
      authorList: {
        author: [
          { firstName: "Mei", lastName: "Lin" },
          { collectiveName: "Human Cell Atlas Consortium" },
        ],
      },
      journalInfo: {
        volume: "630",
        issue: "8015",
        journal: {
          title: "Nature",
          isoabbreviation: "Nature",
          issn: "0028-0836",
        },
      },
    });

    expect(transformed.itemType).toBe("journalArticle");
    expect(transformed.title).toBe("Single-cell atlas of human tissues");
    expect(transformed.DOI).toBe("10.1038/s41586-024-00001-x");
    expect(transformed.publicationTitle).toBe("Nature");
    expect(transformed.ISSN).toBe("0028-0836");
    expect(transformed.volume).toBe("630");
    expect(transformed.issue).toBe("8015");
    expect(transformed.pages).toBe("101-112");
    expect(transformed.date).toBe("2024-06-15");
    expect(transformed.abstractNote).toBe("We profile H2O transport & signaling.");
    expect(transformed.creators).toEqual([
      { creatorType: "author", firstName: "Mei", lastName: "Lin" },
      { creatorType: "author", name: "Human Cell Atlas Consortium" },
    ]);
    expect(transformed.libraryCatalog).toBe("Europe PMC");
  });
});
