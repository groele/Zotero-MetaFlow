import { describe, expect, it } from "vitest";
import { planItemTypeConversion } from "./item-type-converter";

describe("planItemTypeConversion", () => {
  it("maps preprint fields to journalArticle and preserves unmapped fields in extra", () => {
    const validJournalFields = new Set(["title", "publicationTitle", "date", "DOI", "url", "extra"]);
    const plan = planItemTypeConversion(
      {
        title: "Quantum Scaling",
        repository: "arXiv",
        archiveID: "arXiv:2501.00001",
        date: "2025-01-01",
        DOI: "10.48550/arXiv.2501.00001",
        extra: "Citation Key: test2025",
      },
      "preprint",
      "journalArticle",
      validJournalFields,
      true,
    );

    expect(plan.fieldsToSet).toEqual({
      title: "Quantum Scaling",
      publicationTitle: "arXiv",
      date: "2025-01-01",
      DOI: "10.48550/arXiv.2501.00001",
    });
    expect(plan.extraText).toBe("Citation Key: test2025\narchiveID (preprint): arXiv:2501.00001");
  });

  it("maps webpage fields to report and skips extra preservation when disabled", () => {
    const validReportFields = new Set(["title", "institution", "date", "url", "extra"]);
    const plan = planItemTypeConversion(
      {
        title: "Annual AI Index",
        websiteTitle: "Stanford HAI",
        publisher: "Stanford University",
        date: "2025-03-01",
        url: "https://example.org/ai-index",
      },
      "webpage",
      "report",
      validReportFields,
      false,
    );

    expect(plan.fieldsToSet).toEqual({
      title: "Annual AI Index",
      institution: "Stanford University",
      date: "2025-03-01",
      url: "https://example.org/ai-index",
    });
    expect(plan.extraText).toBeUndefined();
  });

  it("does not duplicate already-preserved extra lines", () => {
    const validBookFields = new Set(["title", "publisher", "extra"]);
    const plan = planItemTypeConversion(
      {
        title: "My Thesis",
        university: "MIT",
        thesisType: "PhD thesis",
        extra: "thesisType (thesis): PhD thesis",
      },
      "thesis",
      "book",
      validBookFields,
      true,
    );

    expect(plan.fieldsToSet).toEqual({
      title: "My Thesis",
      publisher: "MIT",
    });
    expect(plan.extraText).toBeUndefined();
  });
});
