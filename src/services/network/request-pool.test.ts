import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearRequestCache,
  clearServiceRequestCache,
  getRequestCacheStats,
  hasWarmPublicGET,
  invalidateServiceRequest,
  rememberServiceAliases,
  requestCachedGET,
  requestGET,
  requestServiceGET,
} from "./http";
import { RequestPool } from "./request-pool";

const db = vi.hoisted(() => ({
  readServiceCache: vi.fn(async (): Promise<unknown> => undefined),
  removeStoredServiceCache: vi.fn(async () => {}),
  clearStoredServiceCache: vi.fn(async () => {}),
  storeServiceAliases: vi.fn(async () => {}),
  storeServiceCache: vi.fn(async () => {}),
}));
vi.mock("../storage/service-cache-storage", () => db);
vi.mock("../preferences/prefs", () => ({ readIntPref: () => 90 }));
vi.mock("../../utils/throttle", () => ({ withThrottle: (fn: unknown) => fn }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const url = "https://example.org/lookup";
const json = { status: 200, response: "{\"id\":\"W1\",\"paperId\":\"paper-1\"}" };
function setup() {
  const request = vi.fn().mockResolvedValue(json);
  vi.stubGlobal("Zotero", { HTTP: { request } });
  return request;
}

afterEach(() => {
  clearRequestCache();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("separate in-flight and completed request budgets", () => {
  const load = async (value: string, bytes = 1, ttl = 10_000) => ({ value, bytes, expires: Date.now() + ttl });

  it("coalesces a synchronous second lookup issued while its loader starts", async () => {
    const pool = new RequestPool<string>(4, 16);
    const duplicate = vi.fn(() => load("duplicate"));
    let nested: Promise<string> | undefined;
    const first = pool.get("shared", () => {
      nested = pool.get("shared", duplicate);
      return load("original");
    });
    expect(await first).toBe("original");
    expect(await nested).toBe("original");
    expect(duplicate).not.toHaveBeenCalled();
    expect(pool.size).toBe(1);
  });

  it("does not revive an entry cleared during loader startup", async () => {
    const pool = new RequestPool<string>(4, 16);
    const stale = pool.get("item", () => {
      pool.clear(new Error("cleared on startup"));
      return load("obsolete");
    });
    await expect(stale).rejects.toThrow("cleared on startup");
    expect(pool.size).toBe(0);
    expect(await pool.get("item", () => load("new"))).toBe("new");
  });

  it("frees the key after a synchronous loader failure", async () => {
    const pool = new RequestPool<string>(4, 16);
    await expect(pool.get("item", () => {
      throw new Error("startup failed");
    })).rejects.toThrow("startup failed");
    expect(pool.size).toBe(0);
    expect(await pool.get("item", () => load("new"))).toBe("new");
  });

  it("settles invalidated subscribers even if their loader ignores cancellation", async () => {
    const pool = new RequestPool<string>(4, 16);
    const gate = deferred<Awaited<ReturnType<typeof load>>>();
    const old = pool.get("item", () => gate.promise);
    pool.invalidate("item", new Error("cancelled"));
    const result = await Promise.race([
      old.catch((error: Error) => error.message),
      new Promise(resolve => setTimeout(resolve, 40, "still waiting")),
    ]);
    expect(await pool.get("item", () => load("new"))).toBe("new");
    gate.resolve(await load("stale"));
    await Promise.resolve();
    expect(pool.peek("item")).toBe("new");
    expect(result).toBe("cancelled");
  });

  it("evicts by recency and size, reclaims expired records and ignores oversize records", async () => {
    vi.useFakeTimers();
    const pool = new RequestPool<string>(3, 6);
    await pool.get("a", () => load("A", 2));
    await pool.get("b", () => load("B", 2));
    await pool.get("c", () => load("C", 2, 40));
    expect(await pool.get("a", () => load("new"))).toBe("A");
    await pool.get("d", () => load("D", 2));
    expect(pool.peek("b")).toBeUndefined();
    expect(pool.peek("a")).toBe("A");
    await vi.advanceTimersByTimeAsync(40);
    expect(pool.size).toBe(2);
    await pool.get("e", () => load("E", 4));
    expect(pool.size).toBe(2);
    expect(pool.peek("a")).toBeUndefined();
    expect(await pool.get("large", () => load("Large", 7))).toBe("Large");
    expect(pool.has("large")).toBe(false);
    expect(pool.peek("d")).toBe("D");
  });

  it("keeps every cached hit usable while pending requests outnumber the ready budget", async () => {
    const pool = new RequestPool<string>(1, 4);
    await pool.get("hot", () => load("cached"));
    const missing = deferred<Awaited<ReturnType<typeof load>>>();
    const lookup = pool.get("cold", () => missing.promise);
    expect(pool.size).toBe(2);
    expect(await pool.get("hot", () => load("uncached"))).toBe("cached");
    missing.resolve(await load("cold"));
    await lookup;
    expect(pool.size).toBe(1);
    expect(pool.peek("cold")).toBe("cold");
  });

  it.each(["all", "namespace", "one"])("releases blocked disk readers on %s invalidation and rejects late data", async (scope) => {
    const request = setup();
    const gate = deferred<unknown>();
    db.readServiceCache.mockReturnValueOnce(gate.promise);
    const old = requestServiceGET("openalex", url);
    const cancelled = expect(old).rejects.toThrow(/cleared|invalidated/i);
    await Promise.resolve();
    expect(db.readServiceCache).toHaveBeenCalledOnce();
    if (scope === "all")
      clearRequestCache();
    else if (scope === "namespace")
      clearServiceRequestCache("openalex");
    else
      await invalidateServiceRequest("openalex", url);
    await cancelled;
    expect(getRequestCacheStats().serviceRequests).toBe(0);
    const fresh = await requestServiceGET("openalex", url);
    gate.resolve(undefined);
    await Promise.resolve();
    expect(await requestServiceGET("openalex", url)).toBe(fresh);
    expect(request).toHaveBeenCalledOnce();
    expect(db.storeServiceCache).toHaveBeenCalledOnce();
  });

  it("recovers from failed cache reads and malformed persisted provider data", async () => {
    const request = setup();
    db.readServiceCache.mockRejectedValueOnce(new Error("unreadable cache"));
    db.readServiceCache.mockResolvedValueOnce({ status: 200, response: "{\"error\":1}", _metaflowCacheExpires: Date.now() + 30000 });
    for (const key of ["a", "b"]) {
      expect(await requestServiceGET("openalex", url + key)).toMatchObject(json);
      expect(await requestServiceGET("openalex", url + key)).toMatchObject(json);
    }
    expect(request).toHaveBeenCalledTimes(2);
    expect(db.storeServiceCache).toHaveBeenCalledTimes(2);
  });

  it("observes background cache failures without logging raw storage errors or losing successful results", async () => {
    const request = setup();
    const debug = vi.fn();
    vi.stubGlobal("Zotero", { HTTP: { request }, debug });
    const failure = new Error("fixture-credential");
    db.storeServiceCache.mockRejectedValueOnce(failure);
    db.clearStoredServiceCache.mockRejectedValueOnce(failure);
    expect(await requestServiceGET("openalex", url)).toMatchObject(json);
    clearServiceRequestCache("openalex");
    await vi.waitFor(() => expect(debug).toHaveBeenCalledTimes(2));
    expect(JSON.stringify(debug.mock.calls)).not.toContain("fixture-credential");
  });

  it("does not resurrect cleared or mismatched service aliases", async () => {
    setup();
    const result = await requestServiceGET("semantic-scholar", url);
    const aliases = [`${url}/alias`];
    await rememberServiceAliases("semantic-scholar", url, aliases, { headers: { "x-api-key": "other" } }, result);
    expect(db.storeServiceAliases).not.toHaveBeenCalled();
    await rememberServiceAliases("semantic-scholar", url, aliases, {}, result);
    expect(db.storeServiceAliases).toHaveBeenCalledOnce();
    clearServiceRequestCache("semantic-scholar");
    await rememberServiceAliases("semantic-scholar", url, aliases, {}, result);
    expect(db.storeServiceAliases).toHaveBeenCalledOnce();
  });
});

describe("credential boundaries", () => {
  it("keeps only distinct same-origin service aliases without embedded credentials", async () => {
    setup();
    const result = await requestServiceGET("semantic-scholar", url);
    const alias = `${url}/other`;
    await rememberServiceAliases("semantic-scholar", url, [
      url,
      alias,
      alias,
      "https://other.example/record",
      "bad url",
      "https://user:fixture@example.org/private",
      `${url}?api%5Fkey=fixture`,
    ], {}, result);
    expect(db.storeServiceAliases).toHaveBeenCalledOnce();
    const [, aliases] = db.storeServiceAliases.mock.calls[0] as unknown as [string, string[]];
    expect(aliases).toHaveLength(1);
    expect(aliases[0]).toContain(alias);
  });

  it("does not retain oversized UTF-8 keys with tiny responses in either cache", async () => {
    const request = setup();
    const target = url + "/文章".repeat(90000);
    await requestCachedGET(target);
    await requestServiceGET("openalex", target);
    expect(request).toHaveBeenCalledTimes(2);
    expect(hasWarmPublicGET(target)).toBe(false);
    expect(getRequestCacheStats()).toEqual({ publicRequests: 0, serviceRequests: 0 });
    expect(db.storeServiceCache).not.toHaveBeenCalled();
  });

  it("skips a cache record when the combined key and response exceed the entry limit", async () => {
    setup().mockResolvedValue({ status: 200, response: "x".repeat(512 * 1024 - 2) });
    await requestCachedGET(url);
    expect(hasWarmPublicGET(url)).toBe(false);
  });

  it.each(["secret_key", "access-token", "api%5Fkey", "%74oken", "client_secret", "X-Amz-Signature"])("excludes %s from public and unpartitioned service stores", async (name) => {
    const request = setup();
    const target = `${url}?${name}=fixture`;
    await requestCachedGET(target);
    await requestCachedGET(target);
    await requestServiceGET("openalex", target);
    expect(request).toHaveBeenCalledTimes(3);
    expect(hasWarmPublicGET(target)).toBe(false);
    expect(getRequestCacheStats()).toEqual({ publicRequests: 0, serviceRequests: 0 });
    expect(db.readServiceCache).not.toHaveBeenCalled();
    expect(db.storeServiceCache).not.toHaveBeenCalled();
  });

  it("permits only the intended credential of the explicitly partitioned providers", async () => {
    const request = setup();
    for (const provider of ["semantic-scholar", "easyscholar"]) {
      await requestServiceGET(provider, url, { headers: { Authorization: "Bearer fixture" } });
      await requestServiceGET(provider, url, { headers: { Cookie: "session=fixture" } });
    }
    expect(request).toHaveBeenCalledTimes(4);
    expect(db.readServiceCache).not.toHaveBeenCalled();
  });
});

describe("cooperative origin cooldowns", () => {
  const limited = (seconds: number) => ({ status: 429, xmlhttp: { getResponseHeader: () => String(seconds) } });

  it("does not shorten a later deadline when two calls disagree, and rechecks already waiting callers", async () => {
    vi.useFakeTimers();
    const gate = deferred<never>();
    const request = setup().mockRejectedValueOnce(limited(1)).mockReturnValueOnce(gate.promise);
    const first = requestGET(url);
    const second = requestGET(`${url}/2`);
    await vi.advanceTimersByTimeAsync(200);
    const third = requestGET(`${url}/3`);
    gate.reject(limited(2));
    await vi.advanceTimersByTimeAsync(1999);
    expect(request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([first, second, third]);
    expect(request).toHaveBeenCalledTimes(5);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("detaches a completed transport before cooldown and releases its timer on cancellation", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const request = setup().mockImplementationOnce(async (_method, _url, options) => {
      options.cancellerReceiver(cancel);
      throw limited(1);
    });
    const owner = new AbortController();
    const pending = requestGET(url, {}, owner.signal);
    await vi.advanceTimersByTimeAsync(20);
    const cancelled = expect(pending).rejects.toThrow("Stopped");
    owner.abort(new Error("Stopped"));
    await cancelled;
    expect(request).toHaveBeenCalledOnce();
    expect(cancel).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
