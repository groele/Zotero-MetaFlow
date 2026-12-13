import { afterEach, describe, expect, it, vi } from "vitest";
import { clearLastModifiedCache, fetchUrlLastModifiedDate, parseHttpLastModifiedDate } from "./url-last-modified";

vi.mock("../../utils/throttle", () => ({
  withThrottle: <T>(fn: T) => fn,
}));

describe("parseHttpLastModifiedDate", () => {
  it("parses valid RFC 7231 HTTP dates into YYYY-MM-DD", () => {
    expect(parseHttpLastModifiedDate("Wed, 21 Oct 2015 07:28:00 GMT")).toBe("2015-10-21");
    expect(parseHttpLastModifiedDate("Thu, 01 Jan 2026 23:59:59 GMT")).toBe("2026-01-01");
  });

  it("rejects empty, invalid, or out-of-range dates", () => {
    expect(parseHttpLastModifiedDate("")).toBe("");
    expect(parseHttpLastModifiedDate(null)).toBe("");
    expect(parseHttpLastModifiedDate("not-a-date")).toBe("");
    expect(parseHttpLastModifiedDate("Thu, 01 Jan 1970 00:00:00 GMT")).toBe("");
  });
});

describe("fetchUrlLastModifiedDate", () => {
  afterEach(() => {
    clearLastModifiedCache();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("fetches Last-Modified via HEAD and caches repeated requests", async () => {
    const request = vi.fn().mockResolvedValue({
      status: 200,
      getResponseHeader: (name: string) => (name === "Last-Modified" ? "Tue, 14 May 2024 12:00:00 GMT" : null),
    });
    vi.stubGlobal("Zotero", { getMainWindow: () => ({ AbortController }), HTTP: { request } });
    expect(await fetchUrlLastModifiedDate("https://example.com/article")).toBe("2024-05-14");
    expect(await fetchUrlLastModifiedDate("https://example.com/article")).toBe("2024-05-14");
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("HEAD", "https://example.com/article", expect.any(Object));
  });

  it("rejects non-HTTP URLs, caches 405 responses temporarily, and fails gracefully on network errors", async () => {
    expect(await fetchUrlLastModifiedDate("ftp://example.com/file")).toBe("");
    expect(await fetchUrlLastModifiedDate("not a url")).toBe("");

    const methodNotAllowed = vi.fn().mockResolvedValue({ status: 405, getResponseHeader: () => null });
    vi.stubGlobal("Zotero", { getMainWindow: () => ({ AbortController }), HTTP: { request: methodNotAllowed } });
    expect(await fetchUrlLastModifiedDate("https://example.com/no-head")).toBe("");
    expect(await fetchUrlLastModifiedDate("https://example.com/no-head")).toBe("");
    expect(methodNotAllowed).toHaveBeenCalledTimes(1);

    vi.stubGlobal("Zotero", { getMainWindow: () => ({ AbortController }), HTTP: { request: vi.fn().mockRejectedValue(new Error("offline")) } });
    expect(await fetchUrlLastModifiedDate("https://example.com/down")).toBe("");
  });

  it("retries transient 429/5xx responses with bounded backoff and does not cache failures forever", async () => {
    vi.useFakeTimers();
    const request = vi.fn()
      .mockResolvedValueOnce({ status: 429, getResponseHeader: (n: string) => (n === "Retry-After" ? "0" : null) })
      .mockResolvedValueOnce({ status: 503, getResponseHeader: () => null })
      .mockResolvedValueOnce({ status: 503, getResponseHeader: () => null })
      .mockResolvedValueOnce({
        status: 200,
        getResponseHeader: (n: string) => (n === "Last-Modified" ? "Tue, 14 May 2024 12:00:00 GMT" : null),
      });
    vi.stubGlobal("Zotero", { getMainWindow: () => ({ AbortController }), HTTP: { request } });

    const firstPromise = fetchUrlLastModifiedDate("https://example.com/flaky");
    await vi.advanceTimersByTimeAsync(5000);
    expect(await firstPromise).toBe("");
    expect(request).toHaveBeenCalledTimes(3);

    const secondPromise = fetchUrlLastModifiedDate("https://example.com/flaky");
    await vi.advanceTimersByTimeAsync(2000);
    expect(await secondPromise).toBe("2024-05-14");
    expect(request).toHaveBeenCalledTimes(4);
  });

  it("honors long Retry-After across calls without blocking the runner", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const request = vi.fn()
      .mockResolvedValueOnce({ status: 429, getResponseHeader: (n: string) => (n === "Retry-After" ? "3600" : null) })
      .mockResolvedValueOnce({
        status: 200,
        getResponseHeader: (n: string) => (n === "Last-Modified" ? "Tue, 14 May 2024 12:00:00 GMT" : null),
      });
    vi.stubGlobal("Zotero", { getMainWindow: () => ({ AbortController }), HTTP: { request } });

    expect(await fetchUrlLastModifiedDate("https://example.com/rate-limited")).toBe("");
    expect(request).toHaveBeenCalledTimes(1);
    expect(await fetchUrlLastModifiedDate("https://example.com/rate-limited")).toBe("");
    expect(request).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 3_600_001);
    expect(await fetchUrlLastModifiedDate("https://example.com/rate-limited")).toBe("2024-05-14");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("expires negative cache entries after TTL", async () => {
    vi.useFakeTimers();
    const request = vi.fn()
      .mockResolvedValueOnce({ status: 405, getResponseHeader: () => null })
      .mockResolvedValueOnce({
        status: 200,
        getResponseHeader: (n: string) => (n === "Last-Modified" ? "Tue, 14 May 2024 12:00:00 GMT" : null),
      });
    vi.stubGlobal("Zotero", { getMainWindow: () => ({ AbortController }), HTTP: { request } });

    const first = fetchUrlLastModifiedDate("https://example.com/expiring-negative");
    await vi.advanceTimersByTimeAsync(1000);
    expect(await first).toBe("");
    expect(await fetchUrlLastModifiedDate("https://example.com/expiring-negative")).toBe("");
    expect(request).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5 * 60_000 + 100);
    const afterExpiry = fetchUrlLastModifiedDate("https://example.com/expiring-negative");
    await vi.advanceTimersByTimeAsync(1000);
    expect(await afterExpiry).toBe("2024-05-14");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("propagates abort errors immediately when signal is aborted", async () => {
    const controller = new AbortController();
    const request = vi.fn().mockImplementation(async () => {
      controller.abort(new DOMException("Aborted", "AbortError"));
      throw new Error("Request aborted");
    });
    vi.stubGlobal("Zotero", { getMainWindow: () => ({ AbortController }), HTTP: { request } });
    await expect(fetchUrlLastModifiedDate("https://example.com/aborted", controller.signal)).rejects.toThrow();
  });
});
