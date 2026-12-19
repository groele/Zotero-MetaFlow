import { afterEach, describe, expect, it, vi } from "vitest";
import * as openAccessGrants from "./open-access-grants";
import {
  assessAnnotationMigration,
  buildAnnotationMigrationSummaryHTML,
  discoverPublishedPdfCandidate,
  looksLikePreprintOrManuscriptPdf,
} from "./published-pdf-replacement";

describe("published-pdf-replacement", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it("detects preprint and manuscript PDF names reliably", () => {
    expect(looksLikePreprintOrManuscriptPdf("arXiv_2401.12345.pdf")).toBe(true);
    expect(looksLikePreprintOrManuscriptPdf("Author_Version_Manuscript.pdf")).toBe(true);
    expect(looksLikePreprintOrManuscriptPdf("Nature_2025_Published.pdf")).toBe(false);
  });

  it("classifies annotation migration feasibility across clean, text-anchored, and coordinate-bound annotations", () => {
    expect(assessAnnotationMigration([]).feasibility).toBe("clean-swap");

    const textOnly = assessAnnotationMigration([
      { annotationType: "highlight", annotationText: "Key finding" },
      { annotationType: "underline", annotationText: "Secondary claim" },
    ]);
    expect(textOnly.feasibility).toBe("text-migratable");
    expect(textOnly.textAnchored).toBe(2);

    const withImage = assessAnnotationMigration([
      { annotationType: "highlight", annotationText: "Key finding" },
      { annotationType: "image" },
    ]);
    expect(withImage.feasibility).toBe("manual-review");
    expect(withImage.coordinateBound).toBe(1);

    const html = buildAnnotationMigrationSummaryHTML("preprint.pdf", withImage, [
      { annotationType: "highlight", annotationText: "Key finding", annotationPageLabel: "3", annotationComment: "Check" },
    ]);
    expect(html).toContain("data-metaflow-annotation-migration=\"true\"");
    expect(html).toContain("Key finding");
  });

  it("rejects preprint hosts in discoverPublishedPdfCandidate and selects non-preprint published PDF URL", async () => {
    const spy = vi.spyOn(openAccessGrants, "fetchOpenAlexMetadataByDOI");
    spy.mockResolvedValueOnce({
      open_access: { is_oa: true, oa_status: "green", oa_url: "https://arxiv.org/pdf/2401.12345.pdf" },
      best_oa_location: { pdf_url: "https://biorxiv.org/content/10.1101/2024.01.01.pdf" },
    });
    expect(await discoverPublishedPdfCandidate("10.1000/preprint-only")).toBeNull();

    spy.mockResolvedValueOnce({
      open_access: { is_oa: true, oa_status: "green", oa_url: "https://osf.io/preprints/psyarxiv/abc/pdf" },
      best_oa_location: { pdf_url: "https://arxiv.org/pdf/2401.12345.pdf" },
    });
    expect(await discoverPublishedPdfCandidate("10.1000/osf-preprint")).toBeNull();

    spy.mockResolvedValueOnce({
      open_access: { is_oa: true, oa_status: "hybrid", oa_url: "https://publisher.example.org/article/final.pdf" },
      best_oa_location: { pdf_url: "https://arxiv.org/pdf/2401.12345.pdf" },
    });
    expect(await discoverPublishedPdfCandidate("10.1000/hybrid-paper")).toEqual({
      pdfUrl: "https://publisher.example.org/article/final.pdf",
      source: "openalex-oa",
      oaStatus: "hybrid",
    });
  });
});
