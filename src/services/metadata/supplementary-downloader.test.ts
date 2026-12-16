import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRequestCache } from "../network/http";
import {
  discoverSupplementaryFiles,
  discoverSupplementaryWithDiagnostics,
  downloadAndAttachSupplementary,
  extractSupplementaryLinksFromHTML,
} from "./supplementary-downloader";
import {
  buildPlosDirectUrl,
  buildSpringerEsmProbeCandidates,
  extractRepositoryRefsFromText,
  looksLikeHtmlErrorPage,
} from "./supplementary-patterns";
import { extractJatsSupplementaryHrefs } from "./supplementary-sources";

describe("supplementary material downloader", () => {
  afterEach(() => {
    clearRequestCache();
    vi.unstubAllGlobals();
  });

  it("extracts publisher supplementary links across Nature, Elsevier, Wiley, and PLOS HTML", () => {
    const html = `
      <html><body>
        <a href="https://static-content.springer.com/esm/art%3A10.1038%2Fs41467-023-00001-1/MediaObjects/41467_2023_MOESM1_ESM.pdf">Supplementary Information</a>
        <a href="/action/downloadSupplement?doi=10.1002%2Fsmll.202400001&amp;file=smll202400001-sup-0001-SuppMat.pdf">Supporting Information</a>
        <a href="https://ars.els-cdn.com/content/image/1-s2.0-S009286742300001X-mmc1.xlsx">Table S1</a>
        <a href="/article/fulltext.html">Main Article</a>
      </body></html>
    `;
    const all = extractSupplementaryLinksFromHTML(html, "https://onlinelibrary.wiley.com/doi/10.1002/smll.202400001", "all");
    expect(all.map(c => c.filename)).toEqual([
      "41467_2023_MOESM1_ESM.pdf",
      "smll202400001-sup-0001-SuppMat.pdf",
      "1-s2.0-S009286742300001X-mmc1.xlsx",
    ]);

    const pdfOnly = extractSupplementaryLinksFromHTML(html, "https://onlinelibrary.wiley.com/doi/10.1002/smll.202400001", "pdf-only");
    expect(pdfOnly.map(c => c.filename)).toEqual([
      "41467_2023_MOESM1_ESM.pdf",
      "smll202400001-sup-0001-SuppMat.pdf",
    ]);
  });

  it("builds deterministic Springer ESM CDN probes, PLOS direct URLs, JATS hrefs, and local repo refs", () => {
    const springerProbes = buildSpringerEsmProbeCandidates("10.1038/s41467-024-47136-4", 2);
    expect(springerProbes[0].url).toBe("https://static-content.springer.com/esm/art%3A10.1038%2Fs41467-024-47136-4/MediaObjects/41467_2024_47136_MOESM1_ESM.pdf");
    expect(springerProbes[1].filename).toBe("41467_2024_47136_MOESM2_ESM.pdf");

    const plos = buildPlosDirectUrl("10.1371/journal.pone.0261498", "pone.0261498.s001.zip");
    expect(plos?.url).toBe("https://journals.plos.org/plosone/article/file?type=supplementary&id=10.1371/journal.pone.0261498.s001");

    const jatsHrefs = extractJatsSupplementaryHrefs(`<supplementary-material><media xlink:href="41467_2024_47136_MOESM1_ESM.pdf"/></supplementary-material>`);
    expect(jatsHrefs).toEqual(["41467_2024_47136_MOESM1_ESM.pdf"]);

    const refs = extractRepositoryRefsFromText("Data available at https://doi.org/10.5281/zenodo.1234567 and 10.6084/m9.figshare.7654321.");
    expect(refs.zenodoIds).toEqual(["1234567"]);
    expect(refs.figshareIds).toEqual(["7654321"]);
  });

  it("resolves Springer Nature SI via NCBI PMC JATS XML even when publisher HTML shows a client challenge", async () => {
    vi.stubGlobal("Zotero", {
      HTTP: {
        request: vi.fn(async (method: string, url: string) => {
          if (url.includes("pmc.ncbi.nlm.nih.gov/tools/idconv")) {
            return {
              status: 200,
              responseText: JSON.stringify({ records: [{ pmcid: "PMC11893136" }] }),
            };
          }
          if (url.includes("efetch.fcgi")) {
            return {
              status: 200,
              responseText: `<article><supplementary-material><media xlink:href="41467_2024_47136_MOESM1_ESM.pdf"/></supplementary-material></article>`,
            };
          }
          if (method === "HEAD")
            return { status: 403, getResponseHeader: () => "" };
          return { status: 200, responseText: "<html><title>Client Challenge</title></html>" };
        }),
      },
    });

    const results = await discoverSupplementaryFiles({
      doi: "10.1038/s41467-024-47136-4",
      filter: "pdf-only",
      allowPublisherScrape: true,
      maxFiles: 5,
    });

    expect(results).toHaveLength(1);
    expect(results[0].source).toBe("springer-cdn");
    expect(results[0].url).toBe("https://static-content.springer.com/esm/art%3A10.1038%2Fs41467-024-47136-4/MediaObjects/41467_2024_47136_MOESM1_ESM.pdf");
  });

  it("resolves Zenodo record files directly from local item text and flags publisher anti-bot challenges clearly", async () => {
    vi.stubGlobal("Zotero", {
      HTTP: {
        request: vi.fn(async (_method: string, url: string) => {
          if (url === "https://zenodo.org/api/records/9876543") {
            return {
              status: 200,
              responseText: JSON.stringify({
                files: [{ key: "Supplementary_Data.pdf", links: { self: "https://zenodo.org/api/records/9876543/files/Supplementary_Data.pdf/content" } }],
              }),
            };
          }
          if (url === "https://doi.org/10.1002/smll.202400001") {
            return {
              status: 200,
              responseURL: "https://onlinelibrary.wiley.com/doi/10.1002/smll.202400001",
              responseText: "<html><head><title>Just a moment...</title></head><body></body></html>",
            };
          }
          return { status: 404, responseText: "{}" };
        }),
      },
    });

    const zenodoResults = await discoverSupplementaryFiles({
      localText: "Supporting data: https://doi.org/10.5281/zenodo.9876543",
      filter: "pdf-only",
      allowPublisherScrape: false,
      maxFiles: 5,
    });
    expect(zenodoResults).toHaveLength(1);
    expect(zenodoResults[0].source).toBe("zenodo");
    expect(zenodoResults[0].filename).toBe("Supplementary_Data.pdf");

    const blockedDiag = await discoverSupplementaryWithDiagnostics({
      doi: "10.1002/smll.202400001",
      filter: "all",
      allowPublisherScrape: true,
      maxFiles: 5,
    });
    expect(blockedDiag.candidates).toHaveLength(0);
    expect(blockedDiag.blockedReason).toContain("onlinelibrary.wiley.com");
  });

  it("downloads binary payload with browser headers, imports via importFromFile, tags supplementary, and rejects HTML challenge pages", async () => {
    const writtenFiles: string[] = [];
    const removedFiles: string[] = [];
    const addTag = vi.fn();
    const saveTx = vi.fn(async () => {});
    const importFromFile = vi.fn(async () => ({ addTag, saveTx }));

    const pdfBytes = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n").buffer;
    const htmlBytes = new TextEncoder().encode("<!DOCTYPE html><html><title>Just a moment</title></html>").buffer;

    vi.stubGlobal("IOUtils", {
      write: vi.fn(async (path: string) => {
        writtenFiles.push(path);
      }),
      remove: vi.fn(async (path: string) => {
        removedFiles.push(path);
      }),
    });
    vi.stubGlobal("PathUtils", {
      join: (...parts: string[]) => parts.join("/"),
    });
    vi.stubGlobal("Zotero", {
      getTempDirectory: () => ({ path: "/tmp/zotero" }),
      Attachments: { importFromFile },
      HTTP: {
        request: vi.fn(async (_method: string, url: string) => {
          if (url.includes("blocked")) {
            return {
              status: 200,
              response: htmlBytes,
              getResponseHeader: () => "text/html; charset=utf-8",
            };
          }
          return {
            status: 200,
            response: pdfBytes,
            getResponseHeader: () => "application/pdf",
          };
        }),
      },
    });

    const item = { id: 42, libraryID: 1 } as any;
    const ok = await downloadAndAttachSupplementary(item, {
      url: "https://static-content.springer.com/esm/test_MOESM1_ESM.pdf",
      filename: "test_MOESM1_ESM.pdf",
      source: "springer-cdn",
      contentType: "application/pdf",
      referrer: "https://www.nature.com/articles/test",
    }, "[SI] test_MOESM1_ESM.pdf");

    expect(ok).toEqual({ ok: true });
    expect(importFromFile).toHaveBeenCalledTimes(1);
    expect(addTag).toHaveBeenCalledWith("supplementary", 0);
    expect(writtenFiles).toHaveLength(1);
    expect(removedFiles).toEqual(writtenFiles);

    const blocked = await downloadAndAttachSupplementary(item, {
      url: "https://onlinelibrary.wiley.com/blocked.pdf",
      filename: "blocked.pdf",
      source: "publisher-html",
      contentType: "application/pdf",
    }, "[SI] blocked.pdf");
    expect(blocked.ok).toBe(false);
    expect(looksLikeHtmlErrorPage(new Uint8Array(htmlBytes), "application/pdf", "blocked.pdf")).toBe(true);
  });
});
