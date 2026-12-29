import { afterEach, describe, expect, it, vi } from "vitest";
import { connectFlowNetwork, disconnectFlowNetwork, runFlowNetwork } from "../../../network/flowNetwork";
import { clearRetryState } from "../../../network/request-policy";
import { doTranslate, URLTranslateService } from "./translate-service";

afterEach(() => vi.useRealTimers());

describe("web document admission", () => {
  afterEach(() => {
    disconnectFlowNetwork();
    clearRetryState();
    vi.unstubAllGlobals();
  });

  function fixture() {
    const processDocuments = vi.fn(async () => [{}]);
    const setDocument = vi.fn();
    const host = {
      HTTP: { processDocuments },
      Translate: { Web: class {
        setDocument = setDocument;
        getTranslators = async () => [];
      } },
    };
    vi.stubGlobal("Zotero", host);
    connectFlowNetwork(host, "MetaFlow");
    const context = (signal: AbortSignal, url = "https://article.example/page") => ({
      item: {} as Zotero.Item,
      identifiers: { URL: url },
      isPreprint: false,
      debug: vi.fn(),
      signal,
    });
    return { context, processDocuments, setDocument };
  }

  it("does not pass credentials to the host document loader", () => {
    const { context } = fixture();
    const signal = new AbortController().signal;
    for (const url of ["https://user:pw@article.example", "https://article.example/page?%74oken=abc"])
      expect(URLTranslateService.shouldApply(context(signal, url))).toBe(false);
    expect(URLTranslateService.shouldApply(context(signal))).toBe(true);
  });

  it("cancels queued web lookups without touching the host or blocking another source", async () => {
    const { context, processDocuments } = fixture();
    const gate = Promise.withResolvers<void>();
    const hold = Array.from({ length: 4 }, () => runFlowNetwork("https://article.example", undefined, Date.now() + 15000, () => gate.promise));
    try {
      const controller = new AbortController();
      const pending = URLTranslateService.fetch!(context(controller.signal));
      await vi.waitFor(() => expect((Zotero as any).ZoteroFlowNetworkV1.pending.length).toBe(1));
      await expect(runFlowNetwork("https://other.example", undefined, Date.now() + 15000, async () => 1)).resolves.toBe(1);
      controller.abort(new Error("cancelled"));
      await expect(pending).rejects.toThrow("cancelled");
      expect(processDocuments).not.toHaveBeenCalled();
      expect((Zotero as any).ZoteroFlowNetworkV1.pending.length).toBe(0);
    }
    finally {
      gate.resolve();
      await Promise.all(hold);
    }
  });

  it("releases a stalled document loader and never translates a late page", async () => {
    const { context, processDocuments, setDocument } = fixture();
    const gate = Promise.withResolvers<object[]>();
    processDocuments.mockReturnValueOnce(gate.promise);
    const parent = new AbortController();
    const pending = URLTranslateService.fetch!(context(parent.signal));
    await vi.waitFor(() => expect(processDocuments).toHaveBeenCalledOnce());
    parent.abort(new Error("left"));
    await expect(pending).rejects.toThrow("left");
    await vi.waitFor(() => expect((Zotero as any).ZoteroFlowNetworkV1.active.length).toBe(0));
    gate.resolve([{}]);
    await Promise.resolve();
    expect(setDocument).not.toHaveBeenCalled();
  });

  it("publishes document loader backoff to other queued traffic", async () => {
    const { context, processDocuments } = fixture();
    processDocuments.mockRejectedValueOnce({ status: 503, xmlhttp: { getResponseHeader: () => "60" } });
    await expect(URLTranslateService.fetch!(context(new AbortController().signal))).rejects.toMatchObject({ status: 503 });
    await expect(runFlowNetwork("https://article.example", undefined, Date.now() + 15000, async () => 1)).rejects.toMatchObject({ status: 503 });
  });
});

describe("native translator lifetime", () => {
  it("does not start translation after cancellation during detection", async () => {
    let release!: (value: string[]) => void;
    const translator = {
      getTranslators: () => new Promise<string[]>((resolve) => { release = resolve; }),
      setTranslator: vi.fn(),
      translate: vi.fn(),
    };
    const parent = new AbortController();
    const pending = doTranslate(translator, parent.signal);
    await Promise.resolve();
    parent.abort(new Error("cancelled"));
    await expect(pending).rejects.toThrow("cancelled");
    release(["Crossref"]);
    await Promise.resolve();
    expect(translator.translate).not.toHaveBeenCalled();
  });

  it("releases a stalled translator after 15 seconds and ignores its late result", async () => {
    vi.useFakeTimers();
    let release!: (value: object[]) => void;
    const translator = {
      getTranslators: async () => ["Crossref"],
      setTranslator: vi.fn(),
      translate: vi.fn(() => new Promise<object[]>((resolve) => { release = resolve; })),
    };
    const pending = doTranslate(translator);
    const rejected = expect(pending).rejects.toThrow("Translation deadline exceeded");
    await vi.advanceTimersByTimeAsync(15_000);
    await rejected;
    release([{ title: "Late response" }]);
    await Promise.resolve();
    expect(vi.getTimerCount()).toBe(0);
    expect(translator.translate).toHaveBeenCalledWith({ libraryID: false });
  });

  it("returns metadata without saving native items and clears its deadline", async () => {
    vi.useFakeTimers();
    const translate = vi.fn(async () => [{ title: "Paper" }]);
    expect(await doTranslate({ getTranslators: async () => ["Crossref"], setTranslator: vi.fn(), translate })).toEqual({ title: "Paper" });
    expect(translate).toHaveBeenCalledWith({ libraryID: false });
    expect(vi.getTimerCount()).toBe(0);
  });
});
