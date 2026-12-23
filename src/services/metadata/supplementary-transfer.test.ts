import { afterEach, describe, expect, it, vi } from "vitest";
import { collectExistingAttachmentHashes } from "./supplementary-local";
import { downloadBytesWithSizeCap, supplementaryFileLimitBytes } from "./supplementary-transfer";

const url = "https://example.org/supplement.pdf";

describe("bounded SI transfers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("permits the 65.3 MiB sample by default and respects a lower limit before GET", async () => {
    const advertised = Math.ceil(65.3 * 1024 * 1024);
    const get = vi.fn().mockReturnValueOnce(80).mockReturnValueOnce(50);
    vi.stubGlobal("addon", { kernel: { prefs: { get } } });
    const fetch = vi.fn(async () => new Response(null, { headers: { "content-length": String(advertised) } }));
    vi.stubGlobal("fetch", fetch);
    const limit = supplementaryFileLimitBytes();
    expect(limit).toBeGreaterThan(advertised);
    const request = vi.fn(async () => ({ status: 200, getResponseHeader: () => String(advertised) }));
    vi.stubGlobal("Zotero", { HTTP: { request } });
    const result = await downloadBytesWithSizeCap(url, supplementaryFileLimitBytes(), {}, undefined, true);
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining("50 MiB") });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([3, 4, 5])("checks actual bytes against declared length %i", async (length) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([1, 2, 3, 4]), {
      headers: { "content-length": String(length) },
    })));
    const result = await downloadBytesWithSizeCap(url, 10, {}, undefined, true);
    expect(result.ok).toBe(length === 4);
    if (result.ok)
      expect([...result.bytes]).toEqual([1, 2, 3, 4]);
    else
      expect(result.reason).toContain("Content-Length");
  });

  it("does not interpret encoded size as decoded size", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(7), {
      headers: { "content-length": "3", "content-encoding": "gzip" },
    })));
    expect(await downloadBytesWithSizeCap(url, 10, {}, undefined, true)).toMatchObject({ ok: true });
  });

  it("bounds a stalled fetch even when the transport ignores cancellation", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const result = downloadBytesWithSizeCap(url, 10, {}, undefined, true, 1000);
    await vi.advanceTimersByTimeAsync(1100);
    expect(await result).toMatchObject({ ok: false, reason: "Download timed out (1s idle or 4s total)" });
  });

  it.each([3, 8])("allows slow progress but caps the total duration for %i chunks", async (count) => {
    vi.useFakeTimers();
    let sent = 0;
    const stream = new ReadableStream({
      async pull(controller: { enqueue: (chunk: Uint8Array) => void; close: () => void }) {
        await new Promise(resolve => setTimeout(resolve, 750));
        controller.enqueue(new Uint8Array([1]));
        if (++sent === count)
          controller.close();
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(stream)));
    const result = downloadBytesWithSizeCap(url, 10, {}, undefined, true, 1000);
    await vi.advanceTimersByTimeAsync(4200);
    expect((await result).ok).toBe(count === 3);
  });

  it("reads titles during the hash pass and stops between attachments", async () => {
    const abort = new AbortController();
    const getAsync = vi.fn(async () => {
      abort.abort();
      return { getField: () => "Supplement S1" };
    });
    vi.stubGlobal("Zotero", { Items: { getAsync } });
    const audit = await collectExistingAttachmentHashes({ getAttachments: () => [1, 2] } as Zotero.Item, 100, abort.signal);
    expect(getAsync).toHaveBeenCalledTimes(1);
    expect(audit.titles.has("supplement s1")).toBe(true);
  });
});
