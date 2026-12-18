import type { StoredTimelineEntry } from "../../services/publication-timeline/store";
import { describe, expect, it } from "vitest";
import { journalNumericDisplayValue } from "../../services/journals/journal-column-sort";
import { encodeTimelineCycleColumnValue, formatTimelineFallbackDays } from "./item-tree";

function makeEntry(dates: { received?: string; accepted?: string; online?: string; published?: string }): StoredTimelineEntry {
  const ev = (kind: "received" | "accepted" | "online" | "published", date?: string) =>
    date ? { kind, date, rawDate: date, rawLabel: kind, snippet: "", source: "pdf" as const } : undefined;
  return {
    key: "1:TEST",
    libraryID: 1,
    itemKey: "TEST",
    journalTitle: "Small",
    auto: {
      libraryID: 1,
      itemKey: "TEST",
      parserVersion: "1",
      status: dates.received && dates.accepted ? "complete" : "partial",
      extractedAt: 1,
      received: ev("received", dates.received),
      revisions: [],
      accepted: ev("accepted", dates.accepted),
      online: ev("online", dates.online),
      published: ev("published", dates.published),
      issues: [],
    },
  };
}

describe("encodeTimelineCycleColumnValue", () => {
  it("encodes exact received-to-accepted days without fallback suffix", () => {
    const encoded = encodeTimelineCycleColumnValue(makeEntry({ received: "2024-01-01", accepted: "2024-02-12", online: "2024-03-01" }));
    expect(encoded.endsWith("::pub")).toBe(false);
    expect(journalNumericDisplayValue(encoded)).toBe("42");
  });

  it("falls back to received-to-online days when accepted date is absent and preserves numeric sort order", () => {
    const exact = encodeTimelineCycleColumnValue(makeEntry({ received: "2024-01-01", accepted: "2024-02-12" }));
    const fallback = encodeTimelineCycleColumnValue(makeEntry({ received: "2024-05-29", online: "2024-09-05", published: "2024-09-05" }));
    expect(fallback.endsWith("::pub")).toBe(true);
    expect(journalNumericDisplayValue(fallback.slice(0, -5))).toBe("99");
    expect(exact < fallback).toBe(true);
  });

  it("falls back to received-to-published when both accepted and online are absent", () => {
    const fallback = encodeTimelineCycleColumnValue(makeEntry({ received: "2024-05-01", published: "2024-07-01" }));
    expect(fallback.endsWith("::pub")).toBe(true);
    expect(journalNumericDisplayValue(fallback.slice(0, -5))).toBe("61");
  });

  it("falls back to online-to-published days when both received and accepted are absent", () => {
    const issueFallback = encodeTimelineCycleColumnValue(makeEntry({ online: "2018-03-19", published: "2018-04-24" }));
    expect(issueFallback.endsWith("::issue")).toBe(true);
    expect(journalNumericDisplayValue(issueFallback.slice(0, -7))).toBe("36");
    expect(encodeTimelineCycleColumnValue(makeEntry({ online: "2018-03-19", published: "2018-04-24" }), "hide")).toBe("");
    expect(encodeTimelineCycleColumnValue(makeEntry({ online: "2024-09-05", published: "2024-09-05" }))).toBe("");
  });

  it("returns empty string on missing pair or date inversion", () => {
    expect(encodeTimelineCycleColumnValue(makeEntry({ online: "2024-09-05" }))).toBe("");
    expect(encodeTimelineCycleColumnValue(makeEntry({ received: "2024-09-05", online: "2024-05-29" }))).toBe("");
    expect(encodeTimelineCycleColumnValue(makeEntry({ online: "2018-04-24", published: "2018-03-19" }))).toBe("");
  });

  it("supports customizable fallback display formats and hide mode", () => {
    const entry = makeEntry({ received: "2024-05-29", online: "2024-09-05" });
    expect(formatTimelineFallbackDays("153", "asterisk")).toBe("153 d*");
    expect(formatTimelineFallbackDays("153", "tilde")).toBe("~153 d");
    expect(formatTimelineFallbackDays("153", "plain")).toBe("153 d");
    expect(formatTimelineFallbackDays("153", "hide")).toBe("");
    expect(encodeTimelineCycleColumnValue(entry, "hide")).toBe("");
  });
});
