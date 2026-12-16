import { afterEach, describe, expect, it, vi } from "vitest";
import { clearSupplementalJournalCache, fetchSupplementalJournalRank, getNjauCore, invalidateSupplementalJournalTitle } from "./supplemental-journals";

describe("supplemental journal sources", () => {
  afterEach(() => {
    clearSupplementalJournalCache();
    vi.unstubAllGlobals();
  });
  it("reuses supplemental results until explicit clearing, then fetches fresh data", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ responseText: JSON.stringify({ journalName: "Cache reset fixture", classname: "old" }) })
      .mockResolvedValue({ responseText: JSON.stringify({ journalName: "Cache reset fixture", classname: "fresh" }) });
    vi.stubGlobal("Zotero", { HTTP: { request } });
    const fields = new Set(["njauQuality"] as const);
    expect((await fetchSupplementalJournalRank("Cache reset fixture", fields)).data.njauQuality).toBe("old");
    await fetchSupplementalJournalRank("Cache reset fixture", fields);
    expect(request).toHaveBeenCalledTimes(1);
    clearSupplementalJournalCache();
    expect((await fetchSupplementalJournalRank("Cache reset fixture", fields)).data.njauQuality).toBe("fresh");
    expect(request).toHaveBeenCalledTimes(2);
  });
  it("coalesces concurrent lookups and normalizes title casing/whitespace", async () => {
    let release!: (value: { responseText: string }) => void;
    const request = vi.fn().mockImplementationOnce(() => new Promise(resolve => release = resolve));
    vi.stubGlobal("Zotero", { HTTP: { request } });
    const fields = new Set(["njauQuality"] as const);
    const first = fetchSupplementalJournalRank("  Journal   of  Testing ", fields);
    const second = fetchSupplementalJournalRank("journal of testing", fields);
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    release({ responseText: JSON.stringify({ journalName: "Journal of Testing", classname: "A 类" }) });
    const [r1, r2] = await Promise.all([first, second]);
    expect(r1.data.njauQuality).toBe("A 类");
    expect(r2.data.njauQuality).toBe("A 类");
    expect(request).toHaveBeenCalledTimes(1);
    expect((await fetchSupplementalJournalRank("JOURNAL OF TESTING", fields)).data.njauQuality).toBe("A 类");
    expect(request).toHaveBeenCalledTimes(1);
    invalidateSupplementalJournalTitle("Journal of Testing");
    request.mockResolvedValueOnce({ responseText: JSON.stringify({ journalName: "Journal of Testing", classname: "B 类" }) });
    expect((await fetchSupplementalJournalRank("journal of testing", fields)).data.njauQuality).toBe("B 类");
    expect(request).toHaveBeenCalledTimes(2);
  });
  it("does not repopulate a cleared cache when an earlier request completes", async () => {
    let release!: (value: { responseText: string }) => void;
    const request = vi.fn()
      .mockImplementationOnce(() => new Promise(resolve => release = resolve))
      .mockResolvedValue({ responseText: JSON.stringify({ journalName: "Pending reset fixture", classname: "fresh" }) });
    vi.stubGlobal("Zotero", { HTTP: { request } });
    const fields = new Set(["njauQuality"] as const);
    const old = fetchSupplementalJournalRank("Pending reset fixture", fields);
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    clearSupplementalJournalCache();
    release({ responseText: JSON.stringify({ journalName: "Pending reset fixture", classname: "obsolete" }) });
    await old;
    expect((await fetchSupplementalJournalRank("Pending reset fixture", fields)).data.njauQuality).toBe("fresh");
    expect(request).toHaveBeenCalledTimes(2);
  });
  it("uses the attributed historical NJAU list and validates numeric impact factors", () => {
    expect(getNjauCore("病毒学报")).toBe("一类核心");
    expect(getNjauCore("\u6570\u5B66\u5E74\u520AA\u8F91")).toBe("二类核心");
    expect(getNjauCore("Unknown journal")).toBeUndefined();
  });
  it("reports source failures without discarding independent local results", async () => {
    vi.stubGlobal("Zotero", { HTTP: { request: vi.fn().mockRejectedValue(new Error("offline")) } });
    const result = await fetchSupplementalJournalRank("病毒学报", new Set(["njauCore", "njauQuality"]));
    expect(result.data.njauCore).toBe("一类核心");
    expect(result.errors).toHaveLength(1);
  });
  it("does not contact remote sources when their options are disabled", async () => {
    const request = vi.fn();
    vi.stubGlobal("Zotero", { HTTP: { request } });
    const result = await fetchSupplementalJournalRank("No remote lookup", new Set());
    expect(result).toEqual({ data: {}, errors: [] });
    expect(request).not.toHaveBeenCalled();
  });
  it("does not call a removed Chinese impact-factor proxy for Chinese journals", async () => {
    const request = vi.fn();
    vi.stubGlobal("Zotero", { HTTP: { request } });
    const result = await fetchSupplementalJournalRank("中文期刊", new Set(["compoundIF", "comprehensiveIF"]));
    expect(result).toEqual({ data: {}, errors: [] });
    expect(request).not.toHaveBeenCalled();
  });
  it("stops an aborted lookup before starting any request", async () => {
    const request = vi.fn();
    vi.stubGlobal("Zotero", { HTTP: { request } });
    const controller = new AbortController();
    controller.abort(new Error("cancelled"));
    await expect(fetchSupplementalJournalRank("Cancelled", new Set(["njauQuality"]), controller.signal)).rejects.toThrow("cancelled");
    expect(request).not.toHaveBeenCalled();
  });
  it("rejects NJAU results whose returned journal title or ISSN conflicts with the queried journal", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce({ responseText: JSON.stringify({ journalName: "Other Journal", classname: "A 类" }) })
      .mockResolvedValueOnce({ responseText: JSON.stringify({ journalName: "Target Journal", issn: "1234-5678", classname: "B 类" }) })
      .mockResolvedValueOnce({ responseText: JSON.stringify({ journalName: "Target Journal", issn: "1234-5678", classname: "B 类" }) });
    vi.stubGlobal("Zotero", { HTTP: { request } });
    const fields = new Set(["njauQuality"] as const);
    expect((await fetchSupplementalJournalRank("Mismatched Title Journal", fields, undefined, ["12345678"])).data.njauQuality).toBeUndefined();
    expect((await fetchSupplementalJournalRank("Target Journal", fields, undefined, ["87654321"])).data.njauQuality).toBeUndefined();
    clearSupplementalJournalCache();
    expect((await fetchSupplementalJournalRank("Target Journal", fields, undefined, ["12345678"])).data.njauQuality).toBe("B 类");
  });

  it("rejects NJAU responses that omit both journal title and ISSN even when classname is present", async () => {
    const request = vi.fn().mockResolvedValueOnce({ responseText: JSON.stringify({ classname: "A 类" }) });
    vi.stubGlobal("Zotero", { HTTP: { request } });
    const fields = new Set(["njauQuality"] as const);
    expect((await fetchSupplementalJournalRank("Ambiguous Journal", fields, undefined, ["12345678"])).data.njauQuality).toBeUndefined();
  });

  it("times out the remaining supplemental source and clears its timer", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal("Zotero", { HTTP: { request: vi.fn(async () => new Promise(() => {})) } });
      const pending = fetchSupplementalJournalRank("来源超时测试", new Set(["njauQuality"]));
      await vi.advanceTimersByTimeAsync(9000);
      const result = await pending;
      expect(result.data.njauQuality).toBeUndefined();
      expect(result.errors).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    }
    finally {
      vi.useRealTimers();
    }
  });
});
