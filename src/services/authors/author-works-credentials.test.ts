import { afterEach, expect, it, vi } from "vitest";
import { getRequestCacheStats } from "../network/http";
import { fetchAuthorWorksPage } from "./author-works-online";

// Exercise the real sensitivity router. No native or external request is made.
vi.unmock("../network/http-transport");
vi.mock("../preferences/prefs", () => ({
  getPref: (name: string, fallback: unknown) => name === "authors.openAlexApiKey" ? "fixture-secret" : fallback,
}));

afterEach(() => vi.unstubAllGlobals());

it("sends OpenAlex credentials only over the privileged transport, without logging or caching", async () => {
  const log = vi.fn();
  const native = vi.fn();
  const open = vi.fn();
  const header = vi.fn();
  class MockXHR {
    status = 200;
    responseText = JSON.stringify({ results: [], meta: { count: 0, next_cursor: null } });
    onload?: () => void;
    open = open;
    setRequestHeader = header;
    send() { this.onload?.(); }
  }
  vi.stubGlobal("XMLHttpRequest", MockXHR);
  vi.stubGlobal("Zotero", { HTTP: { request: native }, debug: log, logError: log });
  const result = await fetchAuthorWorksPage({ openAlexId: "A500", signal: new AbortController().signal });
  expect(result.works).toEqual([]);
  expect(header).toHaveBeenCalledWith("Authorization", "Bearer fixture-secret");
  expect(open).toHaveBeenCalledOnce();
  expect(open.mock.calls[0][1]).not.toContain("fixture-secret");
  expect(native).not.toHaveBeenCalled();
  expect(log).not.toHaveBeenCalled();
  expect(getRequestCacheStats()).toEqual({ publicRequests: 0, serviceRequests: 0 });
});
