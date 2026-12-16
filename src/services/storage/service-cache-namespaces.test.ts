import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearRequestCache, clearServiceRequestCache, requestServiceGET } from "../network/http";
import { clearStoredServiceCache, flushServiceCache, getServiceCacheStatus, resetServiceCacheSession } from "./service-cache-storage";

vi.mock("../../utils/logger", () => ({ createLogger: () => ({ debug: vi.fn() }) }));
vi.mock("../../utils/throttle", () => ({ withThrottle: (fn: unknown) => fn }));

describe("extended service cache namespaces", () => {
  const files = new Map<string, any>();
  const response = (data: unknown) => ({ status: 200, response: JSON.stringify(data), responseText: JSON.stringify(data) });
  let request: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.useFakeTimers();
    request = vi.fn(async () => response({}));
    vi.stubGlobal("Zotero", { HTTP: { request }, Profile: { dir: "/isolated-profile" }, Utilities: { Internal: { md5: (key: string) => createHash("md5").update(key).digest("hex") } } });
    vi.stubGlobal("PathUtils", { join: (...parts: string[]) => parts.join("/") });
    vi.stubGlobal("IOUtils", {
      makeDirectory: async () => {},
      exists: async (path: string) => files.has(path),
      stat: async (path: string) => ({ size: JSON.stringify(files.get(path) || {}).length }),
      readJSON: async (path: string) => structuredClone(files.get(path)),
      writeJSON: async (path: string, data: any) => { files.set(path, structuredClone(data)); },
    });
    resetServiceCacheSession();
    clearRequestCache();
    await clearStoredServiceCache();
  });

  afterEach(async () => {
    clearRequestCache();
    await flushServiceCache();
    resetServiceCacheSession();
    files.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("validates, persists, counts, and clears openalex, datacite, europepmc, and flora namespaces", async () => {
    const cases = [
      { ns: "openalex" as const, url: "https://api.openalex.org/works/W1", invalid: { error: "bad" }, valid: { id: "https://openalex.org/W1", title: "Valid" } },
      { ns: "datacite" as const, url: "https://api.datacite.org/dois/10.5281/zenodo.1", invalid: { data: {} }, valid: { data: { id: "10.5281/zenodo.1", attributes: { titles: [{ title: "Dataset" }] } } } },
      { ns: "europepmc" as const, url: "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=1", invalid: { hitCount: 0 }, valid: { resultList: { result: [{ title: "Paper" }] } } },
      { ns: "flora" as const, url: "https://rep-api.forrt.org/v1/prefix-lookup?p=abc", invalid: { results: [] }, valid: { results: { abc: [] } } },
    ];
    for (const item of cases) {
      request.mockResolvedValueOnce(response(item.invalid));
      await requestServiceGET(item.ns, item.url);
      request.mockResolvedValueOnce(response(item.valid));
      await requestServiceGET(item.ns, item.url);
    }
    expect(request).toHaveBeenCalledTimes(8);
    await flushServiceCache();
    clearRequestCache();
    resetServiceCacheSession();

    const status = await getServiceCacheStatus();
    expect(status.namespaces.openalex.entries).toBe(1);
    expect(status.namespaces.datacite.entries).toBe(1);
    expect(status.namespaces.europepmc.entries).toBe(1);
    expect(status.namespaces.flora.entries).toBe(1);

    for (const item of cases)
      await requestServiceGET(item.ns, item.url);
    expect(request).toHaveBeenCalledTimes(8);

    clearServiceRequestCache("openalex");
    await clearStoredServiceCache("openalex");
    expect((await getServiceCacheStatus()).namespaces.openalex.entries).toBe(0);
    expect((await getServiceCacheStatus()).namespaces.datacite.entries).toBe(1);
  });
});
