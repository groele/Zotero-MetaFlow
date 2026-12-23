import { assert } from "chai";
import { config } from "../../package.json";
import { computeSha256Hex, downloadBytesWithSizeCap } from "../../src/services/metadata/supplementary-attach";
import { extractSafeZipEntries, inspectZipBuffer } from "../../src/services/metadata/supplementary-zip-inspect";

function buildStoredZip(entries: Array<{ name: string; content: Uint8Array }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = new TextEncoder().encode(entry.name);
    const lfh = new Uint8Array(30 + nameBytes.length + entry.content.byteLength);
    const lfhView = new DataView(lfh.buffer);
    lfhView.setUint32(0, 0x04034B50, true);
    lfhView.setUint16(4, 20, true);
    lfhView.setUint32(18, entry.content.byteLength, true);
    lfhView.setUint32(22, entry.content.byteLength, true);
    lfhView.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);
    lfh.set(entry.content, 30 + nameBytes.length);
    localParts.push(lfh);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cdView = new DataView(cd.buffer);
    cdView.setUint32(0, 0x02014B50, true);
    cdView.setUint16(4, 20, true);
    cdView.setUint16(6, 20, true);
    cdView.setUint32(20, entry.content.byteLength, true);
    cdView.setUint32(24, entry.content.byteLength, true);
    cdView.setUint16(28, nameBytes.length, true);
    cdView.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += lfh.byteLength;
  }

  const cdSize = cdParts.reduce((sum, part) => sum + part.byteLength, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054B50, true);
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, offset, true);

  const out = new Uint8Array(offset + cdSize + 22);
  let pos = 0;
  for (const part of [...localParts, ...cdParts, eocd]) {
    out.set(part, pos);
    pos += part.byteLength;
  }
  return out;
}

describe("supplementary host security and runtime capabilities in Zotero 10", function () {
  it("verifies crypto.subtle SHA-256, safe in-memory ZIP extraction via DecompressionStream, and Zip-Slip rejection", async function () {
    assert.isFunction((globalThis as any).DecompressionStream, "Zotero 10 host exposes native DecompressionStream");
    const pdfPayload = new TextEncoder().encode("%PDF-1.7\n%ZoteroHostTest\n");
    const hash = await computeSha256Hex(pdfPayload);
    assert.isString(hash);
    assert.lengthOf(hash!, 64, "Zotero 10 host must provide native crypto.subtle SHA-256");

    const validZip = buildStoredZip([{ name: "subdir/SI_Table1.pdf", content: pdfPayload }]);
    const extracted = await extractSafeZipEntries(validZip, 10 * 1024 * 1024, 20 * 1024 * 1024, () => true);
    assert.isTrue(extracted.ok);
    if (extracted.ok) {
      assert.lengthOf(extracted.entries, 1);
      assert.equal(extracted.entries[0].name, "SI_Table1.pdf");
      assert.equal(await computeSha256Hex(extracted.entries[0].bytes), hash, "extracted bytes must match SHA-256");
    }

    const maliciousZip = buildStoredZip([{ name: "../escape.pdf", content: pdfPayload }]);
    const badInspect = inspectZipBuffer(maliciousZip, 10 * 1024 * 1024);
    assert.isFalse(badInspect.ok, "Zip-Slip archive must be rejected before extraction");
  });

  it("discovers an exact open JATS asset via the running add-on and ignores an unrelated figure", async function () {
    const api = (Zotero as any)[config.addonInstance].api;
    const transport = api.testing.useHTTPTransport(async (_method: string, url: string) => {
      let responseText = "{}";
      if (url.includes("/tools/idconv/"))
        responseText = JSON.stringify({ records: [{ pmcid: "PMC12371329" }] });
      if (url.includes("list-type=2"))
        responseText = ["PMC12371329.1.xml", "body.jpg", "table.xlsx"].map(name => `<Key>PMC12371329.1/${name}</Key>`).join("");
      if (url.endsWith(".xml"))
        responseText = `<article-id pub-id-type="doi">10.1093/bioadv/vbaf155</article-id><supplementary-material><media xlink:href="table.xlsx"/></supplementary-material>`;
      return { responseText, status: 200, getResponseHeader: () => "" };
    });
    try {
      const result = await api.enrichment.discoverSupplementaryWithDiagnostics({
        doi: "10.1093/bioadv/vbaf155",
        filter: "all",
        allowPublisherScrape: false,
      });
      assert.lengthOf(result.candidates, 1);
      assert.equal(result.candidates[0].url, "https://pmc-oa-opendata.s3.amazonaws.com/PMC12371329.1/table.xlsx");
    }
    finally {
      transport();
    }
  });

  it("supports native streaming fetch size-cap abort and AbortSignal cancellation in Zotero 10", async function () {
    assert.isFunction((globalThis as any).fetch, "Zotero 10 host exposes native fetch");
    const ctrl = new AbortController();
    ctrl.abort();
    const cancelled = await downloadBytesWithSizeCap("https://example.org/test.pdf", 1024, {}, ctrl.signal, true, 5_000);
    assert.isFalse(cancelled.ok);
    if (!cancelled.ok)
      assert.isTrue(cancelled.cancelled);
  });
});
