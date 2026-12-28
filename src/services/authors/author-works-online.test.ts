import type { HTTPTransport } from "../network/http-transport";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearRequestCache, getRequestCacheStats } from "../network/http";
import { AuthorWorksIndex } from "./author-works-index";
import { AuthorWorksError, createAuthorWorksReader, fetchAuthorWorksPage } from "./author-works-online";

const prefs = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../preferences/prefs", () => ({
  getPref: (key: string, fallback: unknown) => prefs.get(key) ?? fallback,
}));

const orcid = "0000-0002-1825-0097";
const other = "0000-0002-1694-233X";
const author = { id: "https://openalex.org/A12", orcid: `https://orcid.org/${orcid}` };
const key = "fixture-key.abc";
const cursor = "QWE+ab/cd==";
const valid = {
  id: "https://openalex.org/W99",
  title: "Study of H<sub>2</sub>O",
  doi: "https://doi.org/10.1000/TEST",
  publication_year: 2026,
  primary_location: { source: { display_name: "Example Journal" }, landing_page_url: "javascript:unsafe" },
  authorships: [{ author }],
  is_retracted: false,
};

const request = vi.fn<HTTPTransport>();
let controller: AbortController;

function response(data: unknown, status = 200) {
  request.mockResolvedValueOnce({ status, response: data } as Awaited<ReturnType<HTTPTransport>>);
}

function page(results: unknown[], next: string | null = null, total = results.length) {
  response({ meta: { count: total, next_cursor: next }, results });
}

function fetchPage(extra: { cursor?: string; orcid?: string; openAlexId?: string | null } = {}) {
  return fetchAuthorWorksPage({ signal: controller.signal, openAlexId: "A12", ...extra });
}

function url(index = 0) {
  return new URL(request.mock.calls[index][1]);
}

describe("manual OpenAlex author works", () => {
  beforeEach(() => {
    prefs.clear();
    request.mockReset();
    controller = new AbortController();
    vi.stubGlobal("Zotero", { HTTP: { request } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    expect(getRequestCacheStats()).toEqual({ publicRequests: 0, serviceRequests: 0 });
    clearRequestCache();
  });

  it("retrieves only a requested page, by canonical author ID, without any local metadata", async () => {
    page([valid, valid, { ...valid, id: "W100", is_retracted: true }, { ...valid, id: "W101", is_pulled: true }], cursor, 250);
    const result = await fetchPage();
    expect(request).toHaveBeenCalledOnce();
    expect(url().origin).toBe("https://api.openalex.org");
    expect(url().pathname).toBe("/works");
    expect(Object.fromEntries(url().searchParams)).toMatchObject({
      filter: "authorships.author.id:A12",
      cursor: "*",
      corpus: "all",
      include_pulled: "true",
      per_page: "100",
      sort: "publication_date:desc",
    });
    expect(url().searchParams.get("select")).not.toContain("abstract");
    expect(url().searchParams.has("search")).toBe(false);
    expect(request.mock.calls[0][2].headers).toEqual({ Accept: "application/json" });
    expect(result).toMatchObject({ authorId: "A12", total: 250, nextCursor: cursor });
    expect(result.works).toHaveLength(3);
    expect(result.works[0]).toEqual({
      id: "W99",
      title: "Study of H2O",
      doi: "10.1000/test",
      url: "https://openalex.org/W99",
      year: "2026",
      journal: "Example Journal",
      retracted: false,
    });
    expect(result.works[1].retracted).toBe(true);
    expect(result.works[2]).toMatchObject({ pulled: true, retracted: false });
  });

  it("uses an exact, unique ORCID filter and checks the selected profile's primary ORCID", async () => {
    response({ meta: { count: 1 }, results: [author] });
    page([valid], cursor);
    const result = await fetchPage({ openAlexId: null, orcid });
    expect(url().pathname).toBe("/authors");
    expect(url().searchParams.get("filter")).toBe(`orcid:${orcid}`);
    expect(url().searchParams.get("select")).toBe("id,orcid");
    expect(url(1).searchParams.get("filter")).toBe("authorships.author.id:A12");
    expect(result.nextCursor).toBeNull();
  });

  it.each([
    { meta: { count: 0 }, results: [] },
    { meta: { count: 2 }, results: [author, author] },
    { meta: { count: 1 }, results: [{ ...author, orcid: other }] },
    { meta: { count: 1 }, results: [{ ...author, orcid: null }] },
  ])("never falls back to searching by name when ORCID resolution is ambiguous", async (data) => {
    response(data);
    await expect(fetchPage({ openAlexId: null, orcid })).rejects.toMatchObject({ code: "identity" });
    expect(request).toHaveBeenCalledOnce();
  });

  it("requires both identifiers to match and rechecks permissions before the works request", async () => {
    response({ ...author, id: "A13" });
    await expect(fetchPage({ orcid })).rejects.toMatchObject({ code: "identity" });
    expect(url().pathname).toBe("/authors/A12");
    response({ ...author, orcid: other });
    await expect(fetchPage({ orcid })).rejects.toMatchObject({ code: "identity" });
    request.mockImplementationOnce(async () => {
      prefs.set("authors.onlineWorks.enabled", false);
      return { status: 200, response: author } as Awaited<ReturnType<HTTPTransport>>;
    });
    await expect(fetchPage({ orcid })).rejects.toMatchObject({ code: "authorization" });
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("keeps the key in the Authorization header, preserves opaque cursors and stops at an empty page", async () => {
    await expect(fetchPage({ cursor, orcid })).rejects.toMatchObject({ code: "authorization" });
    expect(request).not.toHaveBeenCalled();
    prefs.set("authors.openAlexApiKey", key);
    response(author);
    page([], null, 230);
    const result = await fetchPage({ cursor, orcid });
    for (const [, endpoint, options] of request.mock.calls) {
      expect(endpoint).not.toContain(key);
      expect(options.headers).toMatchObject({ Authorization: `Bearer ${key}` });
    }
    expect(url(1).searchParams.get("cursor")).toBe(cursor);
    expect(result).toEqual({ authorId: "A12", total: 230, works: [], nextCursor: null });
  });

  it("rejects unsupported identifiers, invalid cursors and header injection before contacting the API", async () => {
    for (const openAlexId of ["W1", "A0", "a12", "A12&search=foo", "https://openalex.org/A12", null])
      await expect(fetchPage({ openAlexId })).rejects.toMatchObject({ code: "identity" });
    await expect(fetchPage({ orcid: "0000-0002-1825-0098" })).rejects.toMatchObject({ code: "identity" });
    for (const cursor of ["", "start&search=secret", "*?", "a".repeat(2049)])
      await expect(fetchPage({ cursor })).rejects.toMatchObject({ code: "cursor" });
    prefs.set("authors.openAlexApiKey", "unsafe\r\nAuthorization: Bearer secret");
    await expect(fetchPage()).rejects.toMatchObject({ code: "authorization" });
    expect(request).not.toHaveBeenCalled();
  });

  it.each(["subsystem.authors", "authors.works.enabled", "authors.onlineWorks.enabled"])("honors the %s switch", async (pref) => {
    prefs.set(pref, false);
    await expect(fetchPage()).rejects.toMatchObject({ code: "authorization" });
    expect(request).not.toHaveBeenCalled();
  });

  it("rejects a different author, ORCID, or a silently redirected merged profile", async () => {
    page([{ ...valid, authorships: [{ author: { id: "A13" } }] }]);
    await expect(fetchPage()).rejects.toMatchObject({ code: "identity" });
    response(author);
    page([{ ...valid, authorships: [{ author: { ...author, orcid: other } }] }]);
    await expect(fetchPage({ orcid })).rejects.toMatchObject({ code: "identity" });
    response({ results: [valid], meta: { count: 1, next_cursor: null, merged_ids: [{ id: "A12", merge_into_id: "A13" }] } });
    await expect(fetchPage()).rejects.toMatchObject({ code: "identity" });
  });

  it("retains a documented 100-author projection only for a truncated byline", async () => {
    const authorships = Array.from({ length: 100 }, (_, i) => ({ author: { id: `A${1000 + i}` } }));
    page([{ ...valid, authorships, is_authors_truncated: true }]);
    expect((await fetchPage()).works).toHaveLength(1);
    page([{ ...valid, authorships, is_authors_truncated: false }]);
    await expect(fetchPage()).rejects.toMatchObject({ code: "identity" });
  });

  it("keeps verified works and the next cursor when individual rows fail, without counting duplicate IDs as skips", async () => {
    response(author);
    page([
      valid,
      { ...valid, id: "W10", authorships: [{ author: { id: "A13" } }] },
      { ...valid, id: "W11", authorships: [{ author: { ...author, orcid: other } }] },
      { ...valid, id: "W12", authorships: [] },
      { ...valid, id: "https://untrusted.invalid/W13" },
      null,
      valid,
      { ...valid, id: "W14" },
    ], cursor, 210);
    const pageOne = await fetchPage({ orcid });
    expect(pageOne).toMatchObject({ authorId: "A12", total: 210, nextCursor: cursor, skipped: 5 });
    expect(pageOne.works.map(work => work.id)).toEqual(["W99", "W14"]);
    prefs.set("authors.openAlexApiKey", key);
    response(author);
    page([{ ...valid, id: "W15" }], null, 210);
    const pageTwo = await fetchPage({ orcid, cursor: pageOne.nextCursor! });
    expect(pageTwo.works.map(work => work.id)).toEqual(["W15"]);
    expect(pageTwo).not.toHaveProperty("skipped");
  });

  it("rejects the whole page when no row is trustworthy and prioritizes conflicting identity over a malformed row", async () => {
    page([null, { ...valid, id: "bad" }], cursor, 200);
    await expect(fetchPage()).rejects.toMatchObject({ code: "response" });
    page([null, { ...valid, authorships: [{ author: { id: "A13" } }] }], cursor, 200);
    await expect(fetchPage()).rejects.toMatchObject({ code: "identity" });
  });

  it("rejects forged URLs and fails closed on malformed data or a repeating cursor", async () => {
    for (const data of ["not json", null, {}, { meta: { count: -1 }, results: [] }]) {
      response(data);
      await expect(fetchPage()).rejects.toMatchObject({ code: "response" });
    }
    page([{ ...valid, id: "https://example.invalid/W12" }]);
    await expect(fetchPage()).rejects.toMatchObject({ code: "response" });
    page([{ ...valid, doi: "javascript:alert(1)", publication_year: null }]);
    expect((await fetchPage()).works[0]).toMatchObject({ doi: "", year: "", url: "https://openalex.org/W99" });
    prefs.set("authors.openAlexApiKey", key);
    page([valid], cursor, 200);
    await expect(fetchPage({ cursor })).rejects.toMatchObject({ code: "cursor" });
  });

  it.each([[401, "authorization"], [403, "authorization"], [429, "rate-limit"], [404, "identity"], [502, "network"]] as const)("sanitizes HTTP %s errors", async (status, code) => {
    prefs.set("authors.openAlexApiKey", key);
    request.mockRejectedValueOnce(Object.assign(new Error(key), { status, xmlhttp: { getResponseHeader: () => "60" } }));
    const error = await fetchPage().catch(e => e);
    expect(error).toBeInstanceOf(AuthorWorksError);
    expect(error.code).toBe(code);
    expect(String(error) + JSON.stringify(error)).not.toContain(key);
  });

  it("cancels a pending profile lookup before any works request", async () => {
    const cancel = vi.fn();
    request.mockImplementationOnce(async (_method, _url, options) => {
      options.cancellerReceiver?.(cancel);
      return new Promise<never>(() => {});
    });
    const pending = fetchPage({ orcid });
    await Promise.resolve();
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(cancel).toHaveBeenCalled();
    await expect(fetchPage()).rejects.toMatchObject({ name: "AbortError" });
    expect(request).toHaveBeenCalledOnce();
  });

  it.each(["A12", null])("checks ORCID once per uninterrupted load with starting ID %s", async (openAlexId) => {
    prefs.set("authors.openAlexApiKey", key);
    let pageNumber = 0;
    request.mockImplementation(async (_, endpoint) => {
      const path = new URL(endpoint).pathname;
      const profile = path === "/authors" ? { meta: { count: 1 }, results: [author] } : author;
      const n = path === "/works" ? ++pageNumber : 0;
      const data = !n
        ? profile
        : {
            meta: { count: 100, next_cursor: n === 100 ? null : `cursor${n}` },
            results: [{ ...valid, id: `W${n}` }],
          };
      return { status: 200, response: data } as Awaited<ReturnType<HTTPTransport>>;
    });
    const index = new AuthorWorksIndex({ openAlexId, orcid });
    await index.load(controller.signal, true, vi.fn());
    expect(index.works.map(w => w.id)).toEqual(Array.from({ length: 100 }, (_, i) => `W${i + 1}`));
    const paths = request.mock.calls.map(([, endpoint]) => new URL(endpoint).pathname);
    expect(paths.filter(p => p !== "/works")).toEqual([openAlexId ? "/authors/A12" : "/authors"]);
    expect(paths.filter(p => p === "/works")).toHaveLength(100);
  });

  it("revalidates the profile on retry and never lets an ORCID conflict enter later pages", async () => {
    prefs.set("authors.openAlexApiKey", key);
    response(author);
    page([valid], cursor, 2);
    page([{ ...valid, id: "W100", authorships: [{ author: { ...author, orcid: other } }] }], null, 2);
    const index = new AuthorWorksIndex({ openAlexId: "A12", orcid });
    await expect(index.load(controller.signal, true, vi.fn())).rejects.toMatchObject({ code: "identity" });
    expect(index.works.map(w => w.id)).toEqual(["W99"]);
    expect(url(2).pathname).toBe("/works");
    response({ ...author, orcid: other });
    await expect(index.load(controller.signal, true, vi.fn())).rejects.toMatchObject({ code: "identity" });
    expect(url(3).pathname).toBe("/authors/A12");
    expect(index.works).toHaveLength(1);
    response(author);
    page([{ ...valid, id: "W100" }], null, 2);
    await index.load(controller.signal, true, vi.fn());
    expect(url(5).searchParams.get("cursor")).toBe(cursor);
    expect(index.works).toHaveLength(2);
  });

  it("stops before the next page if permission is withdrawn between batches", async () => {
    prefs.set("authors.openAlexApiKey", key);
    response(author);
    page([valid], cursor, 2);
    const index = new AuthorWorksIndex({ openAlexId: "A12", orcid });
    await expect(index.load(controller.signal, true, () => {
      prefs.set("authors.onlineWorks.enabled", false);
    })).rejects.toMatchObject({ code: "authorization" });
    expect(index.works).toHaveLength(1);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("does not continue a verified stream with a replacement API key", async () => {
    prefs.set("authors.openAlexApiKey", key);
    response(author);
    page([valid], cursor, 2);
    page([{ ...valid, id: "W100" }], null, 2);
    const index = new AuthorWorksIndex({ openAlexId: "A12", orcid });
    await expect(index.load(controller.signal, true, () => {
      prefs.set("authors.openAlexApiKey", "replacement");
    })).rejects.toMatchObject({ code: "authorization" });
    expect(request).toHaveBeenCalledTimes(2);
    expect(index.works.map(w => w.id)).toEqual(["W99"]);
  });

  it("drops the prior verification even when the next attempt fails before transport", async () => {
    prefs.set("authors.openAlexApiKey", key);
    const read = createAuthorWorksReader();
    const query = { signal: controller.signal, openAlexId: "A12", orcid };
    response(author);
    page([valid], cursor, 2);
    await read(query);
    prefs.set("authors.onlineWorks.enabled", false);
    await expect(read({ ...query, cursor })).rejects.toMatchObject({ code: "authorization" });
    prefs.set("authors.onlineWorks.enabled", true);
    response({ ...author, orcid: other });
    await expect(read({ ...query, cursor })).rejects.toMatchObject({ code: "identity" });
    expect(url(2).pathname).toBe("/authors/A12");
  });

  it.each(["authors.onlineWorks.enabled", "authors.openAlexApiKey"])("discards a pending response when %s changes", async (pref) => {
    prefs.set("authors.openAlexApiKey", key);
    request.mockImplementationOnce(async () => {
      prefs.set(pref, pref.endsWith("enabled") ? false : "replacement");
      return { status: 200, response: { meta: { count: 1, next_cursor: null }, results: [valid] } } as Awaited<ReturnType<HTTPTransport>>;
    });
    const index = new AuthorWorksIndex({ openAlexId: "A12", orcid: null });
    const changed = vi.fn();
    await expect(index.load(controller.signal, true, changed)).rejects.toMatchObject({ code: "authorization" });
    expect(index.works).toHaveLength(0);
    expect(changed).not.toHaveBeenCalled();
  });
});
