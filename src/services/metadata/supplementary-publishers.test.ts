import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRequestCache } from "../network/http";
import { downloadAndAttachSupplementary } from "./supplementary-attach";
import { discoverSupplementaryWithDiagnostics, extractSupplementaryLinksFromHTML } from "./supplementary-downloader";
import { resolveDownloadName } from "./supplementary-mime";
import { buildPlosDirectUrl } from "./supplementary-patterns";
import { jatsCandidates, pmcInventory } from "./supplementary-pmc";

afterEach(() => {
  clearRequestCache();
  vi.unstubAllGlobals();
});

describe("publisher SI links", () => {
  it("keeps extensionless APS PDF responses and excludes ZIP in PDF mode", async () => {
    const input = { doi: "10.1103/PhysRevLett.1.123", filter: "pdf-only" as const, allowPublisherScrape: false };
    let mime = "application/pdf";
    vi.stubGlobal("Zotero", { HTTP: {
      request: async (_: string, url: string) => url.startsWith("https://link.aps.org/")
        ? { status: 200, responseURL: url, getResponseHeader: () => mime }
        : { status: 404, responseText: "{}" },
    } });
    const results = await discoverSupplementaryWithDiagnostics(input);
    expect(results.candidates[0].filename).toMatch(/\.pdf$/);
    mime = "application/zip";
    expect((await discoverSupplementaryWithDiagnostics(input)).candidates).toEqual([]);
  });

  it.each([
    ["pubs.acs.org", "/doi/suppl/10.1021/acsnano.x/suppl_file/nn_si_001.pdf"],
    ["www.science.org", "/doi/suppl/10.1126/science.x/suppl_file/science.x_sm.pdf"],
    ["www.pnas.org", "/doi/suppl/10.1073/pnas.123/suppl_file/pnas.123SI.pdf"],
    ["journals.aps.org", "/prl/supplemental/10.1103/PhysRevLett.1.123/example.pdf"],
    ["www.rsc.org", "/suppdata/d4/nr/d4nr00837e/d4nr00837e1.pdf"],
    ["onlinelibrary.wiley.com", "/action/downloadSupplement?doi=10.1002%2Fadma.1&amp;file=adma-sup-001.pdf"],
    ["www.mdpi.com", "/article_deploy/suppl/materials-12-345-s001.pdf"],
    ["www.frontiersin.org", "/files/Articles/123/DataSheet_1.pdf"],
    ["iopscience.iop.org", "/article/10.1088/test/multimedia/file.pdf"],
    ["academic.oup.com", "/files/journal_supplementary_data.pdf"],
    ["pubs.aip.org", "/supplementary-data/data.pdf"],
    ["www.tandfonline.com", "/doi/suppl/10.1080/123/suppl_file/pdf.pdf"],
    ["www.biorxiv.org", "/content/early/2025/abc.suppl/DC1/file.pdf"],
  ])("recognizes %s asset links without treating the article as SI", (host, link) => {
    const html = `<a href="/doi/pdf/10.11/main.pdf">Supplementary</a>
      <button data-download-url = '${link}#view'>PDF</button>
      <a href="${link}">PDF</a><a href="/doi/suppl/10.11/title">Supporting Information</a>`;
    const items = extractSupplementaryLinksFromHTML(html, `https://${host}/article`, "pdf-only");
    expect(items.map(i => i.url)).toEqual([`https://${host}${link.replace("&amp;", "&")}`]);
  });

  it("handles metadata, escaped assets, localized labels and dataset-only links", () => {
    const html = String.raw`<meta content="/si.pdf" name="citation_supplementary_material_url">
      <a href="/x.xlsx"><b>Source data</b></a><a href="/y.pdf">补充材料</a>
      <a href="/article.pdf">Download PDF</a>
      <script>{"src":"https:\/\/ars.els-cdn.com\/content\/image\/1-s2.0-S009286742300001X-mmc1.xlsx"}</script>`;
    const files = extractSupplementaryLinksFromHTML(html, "https://www.cell.com/article");
    expect(files.map(f => f.filename)).toEqual(["si.pdf", "x.xlsx", "y.pdf", "1-s2.0-S009286742300001X-mmc1.xlsx"]);
    expect(files[1].kind).toBe("related-dataset");
  });

  it("only expands discovery by explicit opt-in and orders PDFs before spreadsheets", async () => {
    const landingUrl = "https://www.example.org/article";
    const request = vi.fn(async () => ({ status: 200, responseText: "<a href=\"/extra.pdf\">SI Appendix</a><a href=\"/data.xlsx\">Source Data</a>" }));
    vi.stubGlobal("Zotero", { HTTP: { request } });
    const input = { landingUrl, localText: "Supplementary https://www.example.org/Table.xlsx", filter: "all" as const, allowPublisherScrape: true };
    expect((await discoverSupplementaryWithDiagnostics(input)).candidates).toHaveLength(1);
    await discoverSupplementaryWithDiagnostics({ ...input, allowPublisherScrape: false, searchBeyondMirrors: true });
    expect(request).not.toHaveBeenCalled();
    const result = await discoverSupplementaryWithDiagnostics({ ...input, searchBeyondMirrors: true });
    expect(result.candidates.map(c => c.filename)).toEqual(["extra.pdf", "Table.xlsx"]);
    expect(result.relatedDatasetCount).toBe(1);
  });

  it("skips a known non-PDF response before fetching a large opaque PLOS attachment", async () => {
    const request = vi.fn(async () => ({
      status: 200,
      getResponseHeader: (key: string) => key === "Content-Length" ? "68449747" : "application/zip",
    }));
    vi.stubGlobal("IOUtils", { write: vi.fn() });
    vi.stubGlobal("Zotero", {
      getTempDirectory: () => ({ path: "/tmp" }),
      Attachments: { importFromFile: vi.fn() },
      HTTP: { request },
    });
    const file = {
      filename: "s001.pending",
      source: "plos-direct" as const,
      url: "https://journals.plos.org/plosone/article/file?type=supplementary&id=10.1371/journal.pone.0261498.s001",
    };
    expect(await downloadAndAttachSupplementary({} as Zotero.Item, file, "[SI] s001.pending", undefined, { filter: "pdf-only" }))
      .toEqual({ ok: true, filtered: true, attachedCount: 0, skippedCount: 0 });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("HEAD", file.url, expect.anything());
  });

  it("never guesses the PLOS journal or the payload format", () => {
    expect(buildPlosDirectUrl("10.1371/journal.pntd.001", "a.s001.pdf")?.url).toContain("/plosntds/");
    expect(buildPlosDirectUrl("10.1371/journal.nonexistent.001", "a.s001.pdf")).toBeNull();
    const [file] = extractSupplementaryLinksFromHTML("<a href=\"/article/file?id=10.1371/journal.pone.001.s001&amp;type=supplementary\">S1 File</a>", "https://journals.plos.org", "pdf-only");
    const bytes = new TextEncoder().encode("%PDF-1.7\nSupplementary");
    expect(resolveDownloadName(file.filename, "attachment; filename*=UTF-8''My%20SI.pdf", "", bytes)).toBe("My SI.pdf");
    expect(resolveDownloadName(file.filename, "", "binary/octet-stream", bytes)).toBe("journal.pone.001.s001.pdf");
    expect(resolveDownloadName(file.filename, "", "application/zip", new Uint8Array([80, 75]))).toBe("journal.pone.001.s001.zip");
  });
});

describe("verified open copies", () => {
  const inventory = pmcInventory("PMC123", [
    "PMC123.1/old.pdf",
    "PMC123.2/PMC123.2.xml",
    "PMC123.2/PMC123.2.pdf",
    "PMC123.2/fig1.jpg",
    "PMC123.2/info.pdf",
    "PMC123.2/table.xlsx",
    "PMC1234.2/other.pdf",
  ].map(key => `<Key>${key}</Key>`).join(""));
  const xml = `<article-id pub-id-type="doi">10.1000/test</article-id>
    <supplementary-material xlink:href="info.pdf"/>
    <supplementary-material><media xlink:href="table.xlsx"><caption>Source data</caption></media></supplementary-material>
    <supplementary-material><media xlink:href="old.pdf"/></supplementary-material>`;
  it("requires DOI, version, exact object key and supplementary-material membership", () => {
    expect(jatsCandidates("10.1000/other", xml, "all", inventory)).toEqual([]);
    const files = jatsCandidates("10.1000/test", xml, "all", inventory);
    expect(files.map(f => f.filename)).toEqual(["info.pdf", "table.xlsx"]);
    expect(files[1].kind).toBe("related-dataset");
    expect(files[0].url).toBe("https://pmc-oa-opendata.s3.amazonaws.com/PMC123.2/info.pdf");
  });

  it("recovers from an HTML challenge, records the actual source and checks writability after I/O", async () => {
    const note = vi.fn();
    const importFromFile = vi.fn(async () => ({ setNote: note, saveTx: vi.fn() }));
    const item = { id: 3, isEditable: () => true };
    const ctrl = new AbortController();
    const write = vi.fn(async () => {});
    vi.stubGlobal("IOUtils", { write, remove: vi.fn() });
    vi.stubGlobal("Zotero", {
      getTempDirectory: () => ({ path: "/tmp" }),
      Attachments: { importFromFile },
      HTTP: { request: async (_: string, url: string) => ({
        status: 200,
        response: new TextEncoder().encode(url.includes("amazonaws") ? "%PDF-1.7\nSupplementary data" : "<html>access denied</html>"),
        getResponseHeader: () => "",
      }) },
    });
    const file = {
      filename: "info.pdf",
      url: "https://example.org/info.pdf",
      source: "springer-cdn" as const,
      alternateUrl: "https://pmc-oa-opendata.s3.amazonaws.com/PMC123.2/info.pdf",
    };
    const download = () => downloadAndAttachSupplementary(item as Zotero.Item, file, "[SI] info.pdf", ctrl.signal);
    expect(await download()).toMatchObject({ ok: true, via: "pmc-open" });
    expect(note).toHaveBeenCalledWith(expect.stringContaining(file.alternateUrl));
    write.mockImplementationOnce(async () => {
      item.isEditable = () => false;
    });
    expect(await download()).toMatchObject({ ok: false });
    item.isEditable = () => true;
    write.mockImplementationOnce(async () => {
      ctrl.abort();
    });
    expect(await download()).toMatchObject({ ok: false, cancelled: true });
    expect(importFromFile).toHaveBeenCalledTimes(1);
  });
});
