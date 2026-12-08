import { afterEach, describe, expect, it, vi } from "vitest";
import { clearLastModifiedCache, fetchUrlLastModifiedDate, parseHttpLastModifiedDate } from "./url-last-modified";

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

  it("rejects non-HTTP URLs, caches 405 responses, and fails gracefully on network errors", async () => {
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
