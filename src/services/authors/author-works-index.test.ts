import type { AuthorIdentityEvidence } from "../publication-timeline/author-stats-types";
import type { AuthorWorksPage, OnlineAuthorWork } from "./author-works-online";
import { describe, expect, it, vi } from "vitest";
import { AuthorWorksIndex, onlineIdentity } from "./author-works-index";
import { AuthorWorksError } from "./author-works-online";

const identity = { openAlexId: "A123", orcid: null };
const evidence: AuthorIdentityEvidence = { ...identity, status: "verified", aliases: ["Alex W"], linkedPapers: 2, reasons: [] };
function page(ids: number[], cursor: string | null, authorId = "A123"): AuthorWorksPage {
  const works: OnlineAuthorWork[] = ids.map(i => ({
    id: `W${i}`,
    year: String(2025 - i),
    journal: `Letters ${i}`,
    doi: `10.1010/test.${i}`,
    title: `Optics ${i}`,
    url: `https://openalex.org/W${i}`,
    retracted: i === 3,
  }));
  return { authorId, works, nextCursor: cursor, total: 3 };
}

describe("expanded author works", () => {
  it("never uses a name or a disputed ID to list external works", () => {
    expect(onlineIdentity()).toBeNull();
    expect(onlineIdentity({ ...evidence, status: "review" })).toBeNull();
    expect(onlineIdentity({ ...evidence, status: "name" })).toBeNull();
    expect(onlineIdentity({ ...evidence, openAlexId: "javascript:bad" })).toBeNull();
    expect(onlineIdentity(evidence)).toEqual(identity);
  });

  it("loads only on demand and preserves all pages, including retractions, with bounded duplicate handling", async () => {
    const fetchPage = vi.fn().mockResolvedValueOnce(page([1], "a")).mockResolvedValueOnce(page([1, 2], "b")).mockResolvedValueOnce(page([3], null));
    const index = new AuthorWorksIndex(identity, fetchPage);
    const { signal } = new AbortController();
    expect(fetchPage).not.toHaveBeenCalled();
    await index.load(signal, false, vi.fn());
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(index.needsKey).toBe(true);
    await index.load(signal, true, vi.fn());
    expect(index.works.map(w => w.id)).toEqual(["W1", "W2", "W3"]);
    expect(index.filter("LETTERS   test.3", "2022")[0]?.retracted).toBe(true);
    expect(index.done).toBe(true);
    await index.load(signal, true, vi.fn());
    expect(fetchPage.mock.calls.map(([q]) => q.cursor)).toEqual([undefined, "a", "b"]);
  });

  it("pauses automatic paging on repeated duplicate-only pages while keeping a resumable cursor", async () => {
    const fetchPage = vi.fn().mockResolvedValueOnce(page([1], "a")).mockResolvedValueOnce(page([1], "b")).mockResolvedValueOnce(page([1], "c")).mockResolvedValueOnce(page([2, 3], null));
    const index = new AuthorWorksIndex(identity, fetchPage);
    const { signal } = new AbortController();
    await expect(index.load(signal, true, vi.fn())).rejects.toMatchObject({ code: "cursor" });
    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(index.done).toBe(false);
    await index.load(signal, false, vi.fn());
    expect(fetchPage.mock.calls.at(-1)?.[0].cursor).toBe("c");
    expect(index.works.map(w => w.id)).toEqual(["W1", "W2", "W3"]);
  });

  it("extends an active search without rereading previously indexed titles", async () => {
    const first = page([1], "a");
    const title = vi.fn(() => "Optics 1");
    Object.defineProperty(first.works[0], "title", { get: title });
    const fetchPage = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(page([2, 3], null));
    const index = new AuthorWorksIndex(identity, fetchPage);
    const { signal } = new AbortController();
    await index.load(signal, false, vi.fn());
    expect(index.filter("optics", "")).toHaveLength(1);
    await index.load(signal, false, vi.fn());
    expect(index.filter(" OPTICS ", "")).toHaveLength(3);
    expect(index.filter("letters", "2024")).toHaveLength(1);
    expect(title).toHaveBeenCalledTimes(1);
  });

  it("uses the same scientific text and link search for online works as for local papers", async () => {
    const data = page([1, 2], null);
    data.works[0].title = "García · ReS₂ under in‑plane strain";
    data.works[0].year = "";
    const index = new AuthorWorksIndex(identity, vi.fn().mockResolvedValue(data));
    await index.load(new AbortController().signal, false, vi.fn());
    expect(index.filter("garcia ReS2 in-plane https://doi.org/10.1010/test.1", "")).toEqual([data.works[0]]);
    expect(index.filter("https://openalex.org/W1", "?")).toEqual([data.works[0]]);
    expect(index.filter("", "?")).toEqual([data.works[0]]);
    expect(index.filter("https://doi.org/10.1010/test.2", "2023")).toEqual([data.works[1]]);
    expect(index.filter("https://doi.org/", "")).toHaveLength(0);
  });

  it("treats pasted resolver links as exact identifiers, keeping free text search separate", async () => {
    const data = page([1, 10], null);
    const index = new AuthorWorksIndex(identity, vi.fn().mockResolvedValue(data));
    await index.load(new AbortController().signal, false, vi.fn());
    expect(index.filter("https://openalex.org/W1", "")).toEqual([data.works[0]]);
    expect(index.filter("https://doi.org/10.1010/test.1", "")).toEqual([data.works[0]]);
    expect(index.filter("https://openalex.org/W1/ optics", "")).toEqual([data.works[0]]);
    expect(index.filter("test.1", "")).toEqual(data.works);
    expect(index.filter("https://doi.org/10.1010/test.1 other", "")).toHaveLength(0);
  });

  it("keeps skipped records out of the list and continues to the final cursor", async () => {
    const fetchPage = vi.fn().mockResolvedValueOnce({ ...page([1], "a"), skipped: 1 }).mockResolvedValueOnce(page([3], null));
    const index = new AuthorWorksIndex(identity, fetchPage);
    await index.load(new AbortController().signal, true, vi.fn());
    expect(index.works.map(w => w.id)).toEqual(["W1", "W3"]);
    expect(index.skipped).toBe(1);
    expect(index.total).toBe(3);
    expect(index.done).toBe(true);
  });

  it("continues at the last successful cursor after a rate limit", async () => {
    const fetchPage = vi.fn().mockResolvedValueOnce(page([1, 2], "next")).mockRejectedValueOnce(new AuthorWorksError("rate-limit")).mockResolvedValueOnce(page([3], null));
    const index = new AuthorWorksIndex(identity, fetchPage);
    const { signal } = new AbortController();
    await expect(index.load(signal, true, vi.fn())).rejects.toMatchObject({ code: "rate-limit" });
    expect(index.works).toHaveLength(2);
    await index.load(signal, true, vi.fn());
    expect(fetchPage.mock.calls.map(([q]) => q.cursor)).toEqual([undefined, "next", "next"]);
    expect(index.works).toHaveLength(3);
  });

  it.each([
    ["identity", page([2], null, "A456")],
    ["cursor", page([2], "a")],
  ] as const)("stops a bad %s without replacing valid records", async (code, response) => {
    const fetchPage = vi.fn().mockResolvedValueOnce(page([1], "a")).mockResolvedValueOnce(response);
    const index = new AuthorWorksIndex(identity, fetchPage);
    await expect(index.load(new AbortController().signal, true, vi.fn())).rejects.toMatchObject({ code });
    expect(index.works.map(row => row.id)).toEqual(["W1"]);
  });

  it("ignores stale results and concurrent clicks after the panel is closed", async () => {
    let resolve!: (page: AuthorWorksPage) => void;
    const promise = new Promise<AuthorWorksPage>((ready) => {
      resolve = ready;
    });
    const fetchPage = vi.fn().mockReturnValueOnce(promise).mockResolvedValueOnce(page([3], null));
    const index = new AuthorWorksIndex(identity, fetchPage);
    const initial = new AbortController();
    const changed = vi.fn();
    const first = index.load(initial.signal, false, changed);
    await index.load(initial.signal, false, changed);
    expect(fetchPage).toHaveBeenCalledTimes(1);
    initial.abort();
    await index.load(new AbortController().signal, false, changed);
    resolve(page([1], "x"));
    await first;
    expect(index.works.map(w => w.id)).toEqual(["W3"]);
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
