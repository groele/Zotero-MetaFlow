import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyStyleProfile,
  COMPLIANCE_STYLE_PROFILE_IDS,
  evaluateSubmissionCompliance,
  submissionDOIStatus,
} from "./style-profiles";

describe("compliance style profiles", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("applies preset preferences cleanly for every built-in profile", () => {
    const written = new Map<string, unknown>();
    vi.stubGlobal("Zotero", {
      Prefs: {
        get: (k: string) => written.get(k),
        set: (k: string, v: unknown) => written.set(k, v),
      },
    });

    for (const id of COMPLIANCE_STYLE_PROFILE_IDS) {
      written.clear();
      const count = applyStyleProfile(id);
      expect(count).toBeGreaterThanOrEqual(6);
      expect(written.get("extensions.zotero.metaflow.workflow.styleProfile")).toBe(id);
    }

    written.clear();
    applyStyleProfile("apa7");
    expect(written.get("extensions.zotero.metaflow.creators.disambiguation.format")).toBe("full-western");
    expect(written.get("extensions.zotero.metaflow.rule.require-journal-abbr.usefull")).toBe(true);
    expect(written.get("extensions.zotero.metaflow.rule.correct-title-sentence-case")).toBe(true);
  });

  it("reports exact missing submission fields according to the target style profile", () => {
    const missingIEEE = evaluateSubmissionCompliance({
      itemType: "journalArticle",
      creatorsCount: 2,
      fields: {
        title: "A Study",
        publicationTitle: "IEEE Transactions on Pattern Analysis",
        journalAbbreviation: "",
        date: "2025",
        volume: "47",
        pages: "",
        DOI: "",
      },
    }, "ieee-acm");
    expect(missingIEEE).toEqual(["journalAbbreviation", "pages", "DOI"]);

    const missingGBT = evaluateSubmissionCompliance({
      itemType: "thesis",
      creatorsCount: 1,
      fields: {
        title: "某研究",
        university: "清华大学",
        place: "",
        date: "2024",
      },
    }, "gbt7714");
    expect(missingGBT).toEqual(["place"]);
  });

  it("checks DOI syntax even on optional fields and keeps an empty optional DOI valid", () => {
    const fields = { title: "Test", publicationTitle: "Test", journalAbbreviation: "T.", date: "2025", volume: "42", pages: "e123" };
    const evaluate = (DOI: string) => evaluateSubmissionCompliance({ itemType: "journalArticle", creatorsCount: 1, fields: { ...fields, DOI } }, "nature-science");
    expect(evaluate("invalid")).toEqual(["DOI"]);
    expect(evaluate("10.1234/")).toEqual(["DOI"]);
    expect(evaluate("10.1234/abc extra")).toEqual(["DOI"]);
    expect(evaluate("10.1234/abc;10.1234/other")).toEqual(["DOI"]);
    expect(evaluate("10.1234/test-1(a)")).toEqual([]);
    expect(submissionDOIStatus("https://doi.org/10.1234/test")).toBe("prefixed");
    expect(evaluateSubmissionCompliance({ itemType: "preprint", creatorsCount: 1, fields }, "gbt7714")).toEqual([]);
    expect(evaluateSubmissionCompliance({ itemType: "preprint", creatorsCount: 1, fields: { ...fields, DOI: "invalid" } }, "gbt7714")).toEqual(["DOI"]);
  });
});
