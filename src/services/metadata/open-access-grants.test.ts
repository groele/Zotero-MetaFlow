import { describe, expect, it } from "vitest";
import {
  assessIntegrityRisk,
  extractOpenAccessAndGrants,
  upsertExtraPrefixedLines,
} from "./open-access-grants";

describe("open-access-grants and integrity risk assessment", () => {
  it("extracts OA status, best PDF URL, and deduplicated grants from OpenAlex work", () => {
    const info = extractOpenAccessAndGrants({
      open_access: { is_oa: true, oa_status: "gold", oa_url: "https://example.org/landing" },
      best_oa_location: { pdf_url: "https://example.org/paper.pdf" },
      grants: [
        { funder_display_name: "NSFC", award_id: "62370001" },
        { funder_display_name: "NSFC", award_id: "62370001" },
        { funder_display_name: "NIH", award_id: null },
      ],
    });

    expect(info).toEqual({
      isOA: true,
      oaStatus: "gold",
      oaUrl: "https://example.org/paper.pdf",
      grants: ["NSFC (62370001)", "NIH"],
    });
  });

  it("prioritizes retraction over concern, correction, and journal warning", () => {
    const retracted = assessIntegrityRisk({
      openAlex: { is_retracted: true },
      casWarning: "中",
    });
    expect(retracted.level).toBe("retracted");
    expect(retracted.reasons).toContain("OpenAlex: Retracted work");
    expect(retracted.reasons).toContain("CAS Journal Warning: 中");

    const warnOnly = assessIntegrityRisk({ casWarning: "高" });
    expect(warnOnly.level).toBe("warning");

    const clean = assessIntegrityRisk({ openAlex: { is_retracted: false }, casWarning: "否" });
    expect(clean.level).toBe("clean");
  });

  it("ignores outgoing Crossref update-to notices so retraction/correction notices are not self-flagged", () => {
    const noticeItem = assessIntegrityRisk({
      crossref: {
        "DOI": "10.1000/retraction-notice",
        "update-to": [{ type: "retraction", DOI: "10.1000/original-article" }],
      },
    });
    expect(noticeItem.level).toBe("clean");
    expect(noticeItem.relatedDOIs).toEqual([]);

    const retractedArticle = assessIntegrityRisk({
      crossref: {
        "DOI": "10.1000/original-article",
        "updated-by": [{ type: "retraction", DOI: "10.1000/retraction-notice" }],
      },
    });
    expect(retractedArticle.level).toBe("retracted");
    expect(retractedArticle.relatedDOIs).toContain("10.1000/retraction-notice");
  });

  it("upserts prefixed lines in Extra idempotently without disturbing unrelated text", () => {
    const first = upsertExtraPrefixedLines("Manual note: keep", [
      ["OA Status", "gold"],
      ["Funding", "NSFC (62370001)"],
    ]);
    expect(first).toBe("Manual note: keep\nOA Status: gold\nFunding: NSFC (62370001)");

    const second = upsertExtraPrefixedLines(first, [
      ["OA Status", "hybrid"],
    ]);
    expect(second).toBe("Manual note: keep\nOA Status: hybrid\nFunding: NSFC (62370001)");
  });
});
