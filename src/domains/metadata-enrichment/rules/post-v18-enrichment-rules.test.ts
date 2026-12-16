import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRequestCache } from "../../../services/network/http";
import { ToolAuditIntegrityRisks } from "./tool-audit-integrity-risks";
import { ToolReplacePublishedPdf } from "./tool-replace-published-pdf";

describe("post-v18 enrichment rules safety & deduplication", () => {
  afterEach(() => {
    clearRequestCache();
    vi.unstubAllGlobals();
  });

  it("toolAuditIntegrityRisks emits warning (never error) so Extra and risk tags are preserved, and reads CAS warnings", async () => {
    const prefs: Record<string, boolean> = {
      "integrity.audit.writeToExtra": true,
      "integrity.audit.addRiskTag": true,
    };
    vi.stubGlobal("Zotero", {
      Prefs: {
        get: (key: string) => {
          const clean = key.replace(/^extensions\.zotero\.metaflow\./, "");
          return prefs[clean];
        },
      },
      HTTP: {
        request: vi.fn(async (_method: string, url: string) => {
          if (url.includes("api.openalex.org")) {
            return {
              status: 200,
              responseText: JSON.stringify({ is_retracted: true }),
            };
          }
          return { status: 200, responseText: "{}" };
        }),
      },
    });

    let extra = "中科院预警：高";
    const tags = new Set<string>();
    const reports: Array<{ level: string; message: string }> = [];
    const item: any = {
      id: 101,
      itemType: "journalArticle",
      getField: (f: string) => (f === "DOI" ? "10.1038/retracted-test" : f === "extra" ? extra : ""),
      setField: (f: string, v: string) => {
        if (f === "extra")
          extra = v;
      },
      hasTag: (t: string) => tags.has(t),
      addTag: (t: string) => tags.add(t),
    };

    await ToolAuditIntegrityRisks.apply({
      item,
      options: {},
      signal: new AbortController().signal,
      debug: () => {},
      report: info => reports.push({ level: info.level || "info", message: info.message }),
    });

    expect(reports).toHaveLength(1);
    expect(reports[0].level).toBe("warning");
    expect(extra).toContain("Integrity Alert: RETRACTED");
    expect(extra).toContain("高");
    expect(tags.has("MetaFlow:Retracted")).toBe(true);
  });

  it("toolReplacePublishedPdf skips duplicate [Published PDF] attachments without hitting network", async () => {
    const httpSpy = vi.fn();
    vi.stubGlobal("Zotero", {
      Prefs: { get: () => "side-by-side" },
      Items: {
        getAsync: vi.fn(async () => ({
          id: 9,
          deleted: false,
          attachmentContentType: "application/pdf",
          getField: () => "Demo Paper [Published PDF]",
        })),
      },
      HTTP: { request: httpSpy },
    });

    const reports: Array<{ level: string; message: string }> = [];
    const item: any = {
      id: 102,
      libraryID: 1,
      getField: (f: string) => (f === "DOI" ? "10.1038/demo" : f === "title" ? "Demo Paper" : ""),
      getAttachments: () => [9],
    };

    await ToolReplacePublishedPdf.apply({
      item,
      options: {},
      signal: new AbortController().signal,
      debug: () => {},
      report: info => reports.push({ level: info.level || "info", message: info.message }),
    });

    expect(httpSpy).not.toHaveBeenCalled();
    expect(reports).toHaveLength(1);
    expect(reports[0].level).toBe("info");
  });
});
