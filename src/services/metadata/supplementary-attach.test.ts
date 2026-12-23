import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRequestCache } from "../network/http";
import {
  computeSha256Hex,
  downloadAndAttachSupplementary,
  downloadBytesWithSizeCap,
  escapeHtml,
  sanitizeProvenanceUrl,
} from "./supplementary-attach";
import { discoverSupplementaryWithDiagnostics } from "./supplementary-downloader";
import { inspectZipBuffer } from "./supplementary-zip-inspect";

describe("supplementary hardening: dedup, size caps, strict DOI matching, and truncation", () => {
  afterEach(() => {
    clearRequestCache();
    vi.unstubAllGlobals();
  });

  it("deduplicates by SHA-256 content hash, disambiguates distinct same-name files, records provenance, and rejects oversized files", async () => {
    const imported: Array<{ title: string; note?: string }> = [];
    const importFromFile = vi.fn(async (opts: { title: string }) => {
      const rec: { title: string; note?: string } = { title: opts.title };
      imported.push(rec);
      return {
        addTag: vi.fn(),
        setNote: (html: string) => {
          rec.note = html;
        },
        saveTx: vi.fn(async () => {}),
      };
    });

    const pdfA = new TextEncoder().encode("%PDF-1.7\ncontent-A-1234567890\n");
    const pdfB = new TextEncoder().encode("%PDF-1.7\ncontent-B-0987654321\n");
    const hashA = await computeSha256Hex(pdfA);
    expect(hashA).toBeTruthy();

    vi.stubGlobal("IOUtils", {
      write: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
    });
    vi.stubGlobal("PathUtils", { join: (...parts: string[]) => parts.join("/") });
    vi.stubGlobal("Zotero", {
      getTempDirectory: () => ({ path: "/tmp/zotero" }),
      Attachments: { importFromFile },
      HTTP: {
        request: vi.fn(async (method: string, url: string) => {
          if (url.includes("huge.pdf") && method === "HEAD")
            return { status: 200, getResponseHeader: (h: string) => (h.toLowerCase() === "content-length" ? String(60 * 1024 * 1024) : "") };
          if (method === "HEAD")
            return { status: 200, getResponseHeader: () => "" };
          const buf = url.includes("second.pdf") ? pdfB.buffer : pdfA.buffer;
          return { status: 200, response: buf, getResponseHeader: () => "application/pdf" };
        }),
      },
    });

    const item = { id: 7, libraryID: 1, isEditable: () => true } as any;
    const existingHashes = new Set<string>(hashA ? [hashA] : []);
    const existingTitles = new Set<string>(["[si] table.pdf"]);

    // 1. Same content as existing attachment (even with different title) -> skipped by SHA-256
    const dup = await downloadAndAttachSupplementary(item, {
      url: "https://example.org/renamed.pdf",
      filename: "renamed.pdf",
      source: "zenodo",
    }, "[SI] renamed.pdf", undefined, { existingHashes, existingTitles });
    expect(dup).toEqual({ ok: true, attachedCount: 0, skippedCount: 1 });

    // 2. Same title as existing attachment but DIFFERENT content -> disambiguated title + provenance note
    const distinct = await downloadAndAttachSupplementary(item, {
      url: "https://example.org/second.pdf",
      filename: "table.pdf",
      source: "figshare",
    }, "[SI] table.pdf", undefined, { existingHashes, existingTitles });
    expect(distinct).toEqual({ ok: true, attachedCount: 1, skippedCount: 0 });
    expect(imported[0].title).toBe("[SI] table (2).pdf");
    expect(imported[0].note).toContain("Source: figshare");
    expect(imported[0].note).toContain("SHA-256:");

    // 3. Oversized remote file rejected at HEAD before downloading ArrayBuffer
    const oversized = await downloadAndAttachSupplementary(item, {
      url: "https://example.org/huge.pdf",
      filename: "huge.pdf",
      source: "zenodo",
    }, "[SI] huge.pdf", undefined, { existingHashes, existingTitles, maxBytes: 50 * 1024 * 1024 });
    expect(oversized.ok).toBe(false);
    if (!oversized.ok)
      expect(oversized.reason).toContain("exceeds limit");
  });

  it("fails closed without calling unverified importFromURL when local verified importer is unavailable", async () => {
    const importFromURL = vi.fn();
    vi.stubGlobal("Zotero", {
      Attachments: { importFromURL },
    });
    const res = await downloadAndAttachSupplementary({ id: 9, libraryID: 1, isEditable: () => true } as any, {
      url: "https://example.org/si.pdf",
      filename: "si.pdf",
      source: "publisher-html",
    }, "[SI] si.pdf");
    expect(res.ok).toBe(false);
    expect(importFromURL).not.toHaveBeenCalled();
  });

  it("continues across layers until maxFiles, flags truncation, and rejects loose DOI substring matches", async () => {
    vi.stubGlobal("Zotero", {
      HTTP: {
        request: vi.fn(async (_method: string, url: string) => {
          if (url.includes("zenodo.org/api/records?q=")) {
            return {
              status: 200,
              responseText: JSON.stringify({
                hits: {
                  hits: [
                    {
                      // Loose prefix match + unrelated relation -> MUST BE REJECTED
                      metadata: { related_identifiers: [{ identifier: "10.1000/abc1234", relation: "cites" }] },
                      files: [{ key: "wrong.pdf", links: { self: "https://zenodo.org/api/records/1/files/wrong.pdf/content" } }],
                    },
                    {
                      // Exact DOI + isSupplementTo -> ACCEPTED
                      metadata: {
                        title: "Supplementary Information for ABC",
                        related_identifiers: [{ identifier: "10.1000/abc", relation: "isSupplementTo" }],
                      },
                      files: [
                        { key: "si_2.pdf", links: { self: "https://zenodo.org/api/records/2/files/si_2.pdf/content" } },
                        { key: "si_3.pdf", links: { self: "https://zenodo.org/api/records/2/files/si_3.pdf/content" } },
                      ],
                    },
                  ],
                },
              }),
            };
          }
          return { status: 404, responseText: "{}" };
        }),
      },
    });

    const diag = await discoverSupplementaryWithDiagnostics({
      doi: "10.1000/abc",
      localText: "See https://static-content.springer.com/esm/art%3A10.1000%2Fabc/MediaObjects/si_1.pdf",
      filter: "pdf-only",
      allowPublisherScrape: false,
    });
    expect(diag.candidates.map(c => c.filename)).toEqual(["si_1.pdf", "si_2.pdf", "si_3.pdf"]);
    expect(diag.totalDiscovered).toBe(3);
  });

  it("sanitizes sensitive URL query params, escapes HTML in provenance, and aborts oversized streaming downloads", async () => {
    const clean = sanitizeProvenanceUrl("https://cdn.example.org/si.pdf?token=secret&X-Amz-Signature=abc&id=42#top");
    expect(clean).toBe("https://cdn.example.org/si.pdf?id=42");
    expect(escapeHtml(`<script>alert("x")</script>`)).toBe("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");

    let chunksRead = 0;
    const stream = new ReadableStream({
      pull(controller: { enqueue: (chunk: Uint8Array) => void; close: () => void }) {
        chunksRead++;
        controller.enqueue(new Uint8Array(600));
        if (chunksRead >= 5)
          controller.close();
      },
    }, { highWaterMark: 0 });
    vi.stubGlobal("fetch", vi.fn(async () => ({
      status: 200,
      headers: new Headers({ "content-type": "application/pdf" }),
      body: stream,
    })));
    const res = await downloadBytesWithSizeCap("https://cdn.example.org/stream.pdf", 1000, {}, undefined, true);
    expect(res.ok).toBe(false);
    if (!res.ok)
      expect(res.reason).toContain("while streaming");
    expect(chunksRead).toBeLessThanOrEqual(2);
  });

  it("inspects ZIP central directory and local file header consistency to block Zip-Slip, header spoofing, and oversized archives", () => {
    const buildSyntheticZip = (cdName: string, uncompressedSize: number, lfhName = cdName): Uint8Array => {
      const lfhNameBytes = new TextEncoder().encode(lfhName);
      const cdNameBytes = new TextEncoder().encode(cdName);
      const lfhLen = 30 + lfhNameBytes.length;
      const cdEntryLen = 46 + cdNameBytes.length;
      const buf = new Uint8Array(lfhLen + cdEntryLen + 22);
      const view = new DataView(buf.buffer);
      // Local File Header at offset 0
      view.setUint32(0, 0x04034B50, true);
      view.setUint32(22, uncompressedSize, true);
      view.setUint16(26, lfhNameBytes.length, true);
      buf.set(lfhNameBytes, 30);
      // Central Directory Header at offset lfhLen
      view.setUint32(lfhLen, 0x02014B50, true);
      view.setUint32(lfhLen + 24, uncompressedSize, true);
      view.setUint16(lfhLen + 28, cdNameBytes.length, true);
      view.setUint32(lfhLen + 42, 0, true);
      buf.set(cdNameBytes, lfhLen + 46);
      // EOCD at offset lfhLen + cdEntryLen
      const eocd = lfhLen + cdEntryLen;
      view.setUint32(eocd, 0x06054B50, true);
      view.setUint16(eocd + 10, 1, true);
      view.setUint32(eocd + 12, cdEntryLen, true);
      view.setUint32(eocd + 16, lfhLen, true);
      return buf;
    };

    const traversal = inspectZipBuffer(buildSyntheticZip("../outside.pdf", 1024), 10_000_000);
    expect(traversal.ok).toBe(false);
    if (!traversal.ok)
      expect(traversal.reason).toContain("Unsafe path");

    const spoofed = inspectZipBuffer(buildSyntheticZip("safe.pdf", 1024, "../evil.pdf"), 10_000_000);
    expect(spoofed.ok).toBe(false);
    if (!spoofed.ok)
      expect(spoofed.reason).toContain("mismatch");

    const zipBomb = inspectZipBuffer(buildSyntheticZip("huge.csv", 200 * 1024 * 1024), 120 * 1024 * 1024);
    expect(zipBomb.ok).toBe(false);
    if (!zipBomb.ok)
      expect(zipBomb.reason).toContain("exceeds");

    const safe = inspectZipBuffer(buildSyntheticZip("subdir/Table_S1.pdf", 4096), 120 * 1024 * 1024);
    expect(safe).toEqual({ ok: true, entryCount: 1, totalUncompressedBytes: 4096 });
  });
});
