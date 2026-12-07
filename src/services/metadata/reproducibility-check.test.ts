import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRequestCache } from "../../utils/http";
import { checkReproducibilityStatus, clearReproducibilityCache, extractFloraStatus } from "./reproducibility-check";

describe("extractFloraStatus", () => {
  it("parses replication arrays with homogeneous and mixed outcomes", () => {
    expect(extractFloraStatus({
      replications: [{ outcome: "Replicated", url: "https://forrt.org/flora/1" }, { outcome: "Confirmed" }],
    }, "10.1000/test")).toEqual({
      doi: "10.1000/test",
      status: "replicated",
      replicationCount: 2,
      summaryUrl: "https://forrt.org/flora/1",
    });

    expect(extractFloraStatus({
      outcomes: [{ status: "Replicated" }, { status: "Failed to replicate" }],
    }, "10.1000/mixed")).toEqual({
      doi: "10.1000/mixed",
      status: "mixed",
      replicationCount: 2,
      summaryUrl: undefined,
    });
  });

  it("returns null for empty or non-object payloads", () => {
    expect(extractFloraStatus(null, "10.1000/a")).toBeNull();
    expect(extractFloraStatus({ replications: [] }, "10.1000/a")).toBeNull();
  });
});

describe("checkReproducibilityStatus", () => {
  afterEach(() => {
    clearReproducibilityCache();
    clearRequestCache();
    vi.unstubAllGlobals();
  });

  it("queries FLoRA once per DOI and reuses memory cache", async () => {
    const request = vi.fn().mockResolvedValue({
      status: 200,
      response: { replications: [{ outcome: "Failed to replicate" }], url: "https://forrt.org/flora/x" },
    });
    vi.stubGlobal("Zotero", { getMainWindow: () => ({ AbortController }), HTTP: { request } });
    const first = await checkReproducibilityStatus("https://doi.org/10.1038/s41586-020-00001-1");
    const second = await checkReproducibilityStatus("10.1038/s41586-020-00001-1");
    expect(first).toEqual({
      doi: "10.1038/s41586-020-00001-1",
      status: "failed-to-replicate",
      replicationCount: 1,
      summaryUrl: "https://forrt.org/flora/x",
    });
    expect(second).toEqual(first);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("returns null gracefully when offline or DOI is invalid", async () => {
    expect(await checkReproducibilityStatus("")).toBeNull();
    vi.stubGlobal("Zotero", { getMainWindow: () => ({ AbortController }), HTTP: { request: vi.fn().mockRejectedValue(new Error("Network error")) } });
    expect(await checkReproducibilityStatus("10.1000/offline")).toBeNull();
  });
});
