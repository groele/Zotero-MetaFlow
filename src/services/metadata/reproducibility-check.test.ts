import { afterEach, describe, expect, it, vi } from "vitest";
import { md5Hex } from "../../utils/md5";
import {
  checkReproducibilityStatus,
  clearReproducibilityCache,
  doiMd5Prefix,
  extractFloraArticleResult,
  prefetchReproducibilityStatuses,
} from "./reproducibility-check";

describe("md5Hex & doiMd5Prefix", () => {
  it("computes standard RFC 1321 MD5 digests and 3-char DOI prefixes", () => {
    expect(md5Hex("")).toBe("d41d8cd98f00b204e9800998ecf8427e");
    expect(md5Hex("abc")).toBe("900150983cd24fb0d6963f7d28e17f72");
    expect(doiMd5Prefix("10.1038/s41586-020-00001-1")).toHaveLength(3);
    expect(doiMd5Prefix("10.1038/S41586-020-00001-1")).toBe(doiMd5Prefix("10.1038/s41586-020-00001-1"));
  });
});

describe("extractFloraArticleResult", () => {
  it("parses replications, mixed outcomes, and originals from FLoRA records", () => {
    expect(extractFloraArticleResult({
      doi: "10.1000/ok",
      url: "https://forrt.org/flora/1",
      record: {
        stats: { n_replications: 2 },
        replications: [{ outcome: "successful" }, { outcome: "successful" }],
      },
    }, "10.1000/ok")).toEqual({
      doi: "10.1000/ok",
      status: "replicated",
      replicationCount: 2,
      summaryUrl: "https://forrt.org/flora/1",
    });

    expect(extractFloraArticleResult({
      doi: "10.1000/mix",
      record: {
        replications: [{ outcome: "successful" }, { outcome: "failed" }],
      },
    }, "10.1000/mix")).toEqual({
      doi: "10.1000/mix",
      status: "mixed",
      replicationCount: 2,
      summaryUrl: undefined,
    });

    expect(extractFloraArticleResult({
      doi: "10.1000/orig",
      record: {
        stats: { n_originals: 1 },
        originals: [{ doi: "10.1000/parent", url: "https://forrt.org/flora/orig" }],
      },
    }, "10.1000/orig")).toEqual({
      doi: "10.1000/orig",
      status: "original-study",
      replicationCount: 1,
      summaryUrl: "https://forrt.org/flora/orig",
    });
  });
});

describe("prefetchReproducibilityStatuses & checkReproducibilityStatus", () => {
  afterEach(() => {
    clearReproducibilityCache();
    vi.unstubAllGlobals();
  });

  it("batches prefix-lookup POST requests and caches both hits and misses", async () => {
    const doi1 = "10.1038/s41586-020-00001-1";
    const doi2 = "10.1000/unmatched";
    const prefix1 = doiMd5Prefix(doi1);

    const request = vi.fn().mockResolvedValue({
      status: 200,
      response: {
        results: {
          [prefix1]: [
            {
              doi: doi1,
              url: "https://forrt.org/flora/x",
              record: {
                stats: { n_replications: 1 },
                replications: [{ outcome: "failed" }],
              },
            },
          ],
        },
      },
    });
    vi.stubGlobal("Zotero", { getMainWindow: () => ({ AbortController }), HTTP: { request } });

    await prefetchReproducibilityStatuses([`https://doi.org/${doi1}`, doi2]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(
      "POST",
      "https://rep-api.forrt.org/v1/prefix-lookup",
      expect.objectContaining({
        headers: { "Content-Type": "application/json" },
      }),
    );

    // Subsequent per-item checks hit memoryCache with zero extra HTTP calls
    expect(await checkReproducibilityStatus(doi1)).toEqual({
      doi: doi1,
      status: "failed-to-replicate",
      replicationCount: 1,
      summaryUrl: "https://forrt.org/flora/x",
    });
    expect(await checkReproducibilityStatus(doi2)).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("returns null gracefully when offline or DOI is invalid", async () => {
    expect(await checkReproducibilityStatus("")).toBeNull();
    vi.stubGlobal("Zotero", { getMainWindow: () => ({ AbortController }), HTTP: { request: vi.fn().mockRejectedValue(new Error("Network error")) } });
    expect(await checkReproducibilityStatus("10.1000/offline")).toBeNull();
  });
});
