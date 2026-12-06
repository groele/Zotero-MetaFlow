import { describe, expect, it } from "vitest";
import { DataCiteService, transformDataCiteWork } from "./datacite-service";

describe("dataCiteService", () => {
  it("transforms Zenodo software/dataset records cleanly", () => {
    const result = transformDataCiteWork({
      data: {
        id: "10.5281/zenodo.1234567",
        attributes: {
          doi: "10.5281/zenodo.1234567",
          titles: [
            { title: "MetaFlow Benchmark Suite" },
            { title: "Reproducible Evaluation Data", titleType: "Subtitle" },
          ],
          creators: [
            { givenName: "Ada", familyName: "Lovelace" },
            { name: "Zotero Flow Consortium", nameType: "Organizational" },
            { name: "Turing, Alan" },
          ],
          publisher: { name: "Zenodo" },
          publicationYear: 2026,
          dates: [{ date: "2026-04-12", dateType: "Issued" }],
          types: { resourceTypeGeneral: "Software" },
          descriptions: [{ description: "<p>Open benchmark <b>suite</b> for metadata QA.</p>", descriptionType: "Abstract" }],
          url: "https://zenodo.org/records/1234567",
          language: "en",
        },
      },
    });

    expect(result.itemType).toBe("computerProgram");
    expect(result.title).toBe("MetaFlow Benchmark Suite: Reproducible Evaluation Data");
    expect(result.DOI).toBe("10.5281/zenodo.1234567");
    expect(result.publisher).toBe("Zenodo");
    expect(result.date).toBe("2026-04-12");
    expect(result.abstractNote).toBe("Open benchmark suite for metadata QA.");
    expect(result.creators).toEqual([
      { creatorType: "author", firstName: "Ada", lastName: "Lovelace" },
      { creatorType: "author", name: "Zotero Flow Consortium" },
      { creatorType: "author", firstName: "Alan", lastName: "Turing" },
    ]);
    expect(result.libraryCatalog).toBe("DataCite");
  });

  it("maps container journal metadata and validates shouldApply", () => {
    const result = transformDataCiteWork({
      data: {
        attributes: {
          doi: "10.1234/journal.42",
          titles: [{ title: "Container Article" }],
          types: { resourceTypeGeneral: "JournalArticle" },
          container: { title: "Open Science Letters", volume: 12, issue: 3, firstPage: 10, lastPage: 22, identifier: "1234-5678", identifierType: "ISSN" },
          publicationYear: 2025,
        },
      },
    });
    expect(result.itemType).toBe("journalArticle");
    expect(result.publicationTitle).toBe("Open Science Letters");
    expect(result.volume).toBe("12");
    expect(result.issue).toBe("3");
    expect(result.pages).toBe("10-22");
    expect(result.ISSN).toBe("1234-5678");
    expect(DataCiteService.shouldApply({ item: {} as any, identifiers: { DOI: "10.5281/zenodo.1" }, isPreprint: false, debug: () => {} })).toBe(true);
    expect(DataCiteService.shouldApply({ item: {} as any, identifiers: {}, isPreprint: false, debug: () => {} })).toBe(false);
  });
});
