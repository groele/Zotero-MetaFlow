import { deflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRequestCache } from "../network/http";
import { discoverSupplementaryWithDiagnostics } from "./supplementary-downloader";
import { downloadBytesWithSizeCap } from "./supplementary-transfer";
import { extractSafeZipEntries, inspectZipBuffer } from "./supplementary-zip-inspect";

function buildZip(opts: {
  name: string;
  payload?: Uint8Array;
  uncompressedSize?: number;
  externalAttr?: number;
  flags?: number;
}): Uint8Array {
  const nameBytes = new TextEncoder().encode(opts.name);
  const compressed = opts.payload ? deflateRawSync(opts.payload) : new Uint8Array(0);
  const uncompressedSize = opts.uncompressedSize ?? (opts.payload?.byteLength ?? 0);
  const flags = opts.flags ?? 0;
  const lfhLen = 30 + nameBytes.length;
  const cdOffset = lfhLen + compressed.byteLength;
  const cdEntryLen = 46 + nameBytes.length;
  const buf = new Uint8Array(cdOffset + cdEntryLen + 22);
  const view = new DataView(buf.buffer);

  // Local File Header
  view.setUint32(0, 0x04034B50, true);
  view.setUint16(6, flags, true);
  view.setUint16(8, opts.payload ? 8 : 0, true);
  view.setUint32(18, compressed.byteLength, true);
  view.setUint32(22, uncompressedSize, true);
  view.setUint16(26, nameBytes.length, true);
  buf.set(nameBytes, 30);
  buf.set(compressed, lfhLen);

  // Central Directory
  view.setUint32(cdOffset, 0x02014B50, true);
  view.setUint16(cdOffset + 8, flags, true);
  view.setUint16(cdOffset + 10, opts.payload ? 8 : 0, true);
  view.setUint32(cdOffset + 20, compressed.byteLength, true);
  view.setUint32(cdOffset + 24, uncompressedSize, true);
  view.setUint16(cdOffset + 28, nameBytes.length, true);
  view.setUint32(cdOffset + 38, opts.externalAttr ?? 0, true);
  view.setUint32(cdOffset + 42, 0, true);
  buf.set(nameBytes, cdOffset + 46);

  // EOCD
  const eocd = cdOffset + cdEntryLen;
  view.setUint32(eocd, 0x06054B50, true);
  view.setUint16(eocd + 10, 1, true);
  view.setUint32(eocd + 12, cdEntryLen, true);
  view.setUint32(eocd + 16, cdOffset, true);
  return buf;
}

describe("supplementary ZIP security, non-streaming fallback, SI vs dataset isolation, and source error propagation", () => {
  afterEach(() => {
    clearRequestCache();
    vi.unstubAllGlobals();
  });

  it("rejects real Deflate high-ratio zip bombs, UNIX symlinks, and zero-size spoofed entries before unzip", async () => {
    // 1. Real 15 MiB zero-filled Deflate payload (compresses to ~15 KiB -> >1000:1 ratio)
    const bomb = buildZip({ name: "bomb.csv", payload: new Uint8Array(15 * 1024 * 1024) });
    const bombRes = inspectZipBuffer(bomb, 120 * 1024 * 1024);
    expect(bombRes.ok).toBe(false);
    if (!bombRes.ok)
      expect(bombRes.reason).toContain("compression ratio");

    // 2. UNIX symlink mode 0o120777 in externalFileAttributes high 16 bits
    const symlink = buildZip({ name: "link.pdf", payload: new TextEncoder().encode("/etc/passwd"), externalAttr: (0o120777 << 16) >>> 0 });
    const symRes = inspectZipBuffer(symlink, 120 * 1024 * 1024);
    expect(symRes.ok).toBe(false);
    if (!symRes.ok)
      expect(symRes.reason).toContain("symlink");

    // 3. Spoofed 0-byte uncompressed size with non-empty compressed payload (Data Descriptor)
    const spoofedZero = buildZip({ name: "hidden.pdf", payload: new TextEncoder().encode("%PDF-1.7 test data"), uncompressedSize: 0, flags: 0x08 });
    const zeroRes = inspectZipBuffer(spoofedZero, 120 * 1024 * 1024);
    expect(zeroRes.ok).toBe(false);
    if (!zeroRes.ok)
      expect(zeroRes.reason).toContain("zero uncompressed size");

    // 4. Stored entry (method === 0) with compressedSize !== uncompressedSize
    const storedName = new TextEncoder().encode("stored.pdf");
    const storedPayload = new Uint8Array(64);
    const lfhLen = 30 + storedName.length;
    const cdOffset = lfhLen + storedPayload.byteLength;
    const cdEntryLen = 46 + storedName.length;
    const storedBuf = new Uint8Array(cdOffset + cdEntryLen + 22);
    const sView = new DataView(storedBuf.buffer);
    sView.setUint32(0, 0x04034B50, true);
    sView.setUint16(8, 0, true);
    sView.setUint32(18, storedPayload.byteLength, true);
    sView.setUint32(22, 16, true);
    sView.setUint16(26, storedName.length, true);
    storedBuf.set(storedName, 30);
    storedBuf.set(storedPayload, lfhLen);
    sView.setUint32(cdOffset, 0x02014B50, true);
    sView.setUint16(cdOffset + 10, 0, true);
    sView.setUint32(cdOffset + 20, storedPayload.byteLength, true);
    sView.setUint32(cdOffset + 24, 16, true);
    sView.setUint16(cdOffset + 28, storedName.length, true);
    sView.setUint32(cdOffset + 42, 0, true);
    storedBuf.set(storedName, cdOffset + 46);
    const sEocd = cdOffset + cdEntryLen;
    sView.setUint32(sEocd, 0x06054B50, true);
    sView.setUint16(sEocd + 10, 1, true);
    sView.setUint32(sEocd + 12, cdEntryLen, true);
    sView.setUint32(sEocd + 16, cdOffset, true);
    const storedRes = await extractSafeZipEntries(storedBuf, 1024 * 1024, 2 * 1024 * 1024, () => true);
    expect(storedRes.ok).toBe(false);
    if (!storedRes.ok)
      expect(storedRes.reason).toContain("Stored ZIP entry size mismatch");
  });

  it("refuses blind archive downloads when streaming fetch is unavailable and HEAD lacks Content-Length", async () => {
    vi.stubGlobal("fetch", undefined);
    vi.stubGlobal("Zotero", {
      HTTP: {
        request: vi.fn(async (method: string) => {
          if (method === "HEAD")
            return { status: 200, getResponseHeader: () => "" };
          throw new Error("should not reach GET");
        }),
      },
    });
    const res = await downloadBytesWithSizeCap("https://example.org/huge_bundle.zip", 80 * 1024 * 1024, {});
    expect(res.ok).toBe(false);
    if (!res.ok)
      expect(res.reason).toContain("without streaming support");
  });

  it("separates formal SI from related datasets by default and surfaces per-source network errors", async () => {
    vi.stubGlobal("Zotero", {
      HTTP: {
        request: vi.fn(async (_method: string, url: string) => {
          if (url.includes("api.crossref.org"))
            throw Object.assign(new Error("Service Unavailable"), { status: 503 });
          if (url.includes("datadryad.org/api/v2/search")) {
            return {
              status: 200,
              responseText: JSON.stringify({
                _embedded: {
                  "stash:datasets": [{
                    relatedWorks: [{ identifier: "10.1000/si-test", relationship: "primary_article" }],
                    _links: { "stash:version": { href: "/api/v2/versions/12" } },
                  }],
                },
              }),
            };
          }
          if (url === "https://datadryad.org/api/v2/versions/12/files") {
            return {
              status: 200,
              responseText: JSON.stringify({
                _embedded: {
                  "stash:files": [{
                    path: "raw_measurements.csv",
                    mimeType: "text/csv",
                    _links: { "stash:download": { href: "/api/v2/files/99/download" } },
                  }],
                },
              }),
            };
          }
          return { status: 404, responseText: "{}" };
        }),
      },
    });

    // Default: includeRelatedDatasets = false -> Dryad dataset excluded, CrossRef 503 reported in failedSources
    const strict = await discoverSupplementaryWithDiagnostics({
      doi: "10.1000/si-test",
      filter: "all",
      allowPublisherScrape: false,
      includeRelatedDatasets: false,
    });
    expect(strict.candidates).toHaveLength(0);
    expect(strict.relatedDatasetCount).toBe(1);
    expect(strict.failedSources.some(e => e.includes("crossref: HTTP 503"))).toBe(true);

    // Opt-in: includeRelatedDatasets = true -> Dryad dataset included with kind = "related-dataset"
    const optIn = await discoverSupplementaryWithDiagnostics({
      doi: "10.1000/si-test",
      filter: "all",
      allowPublisherScrape: false,
      includeRelatedDatasets: true,
    });
    expect(optIn.candidates).toHaveLength(1);
    expect(optIn.candidates[0].kind).toBe("related-dataset");
    expect(optIn.candidates[0].filename).toBe("raw_measurements.csv");
  });
});
