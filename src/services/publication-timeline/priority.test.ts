import type { TimelineEventEvidence } from "./parser";
import { expect, it } from "vitest";
import { parsePublicationTimelineText } from "./parser";
import { mergeTimeline } from "./priority";

function event(kind: TimelineEventEvidence["kind"], date: string, rawLabel = "CrossRef assertion"): TimelineEventEvidence {
  return { kind, date, rawDate: date, rawLabel, snippet: "", source: "online" };
}

it("prefers PDF over assertions and uses compatible alternatives for missing dates", () => {
  const local = parsePublicationTimelineText({ text: "Received 1 July 2025; Revised 16 August 2025" });
  const merged = mergeTimeline(local, { candidates: [
    event("received", "2025-07-05"),
    event("accepted", "2025-08-01"),
    event("accepted", "2025-09-01", "CrossRef accepted"),
    event("online", "2025-08-30", "CrossRef published-online"),
  ] });
  expect(merged.received?.date).toBe("2025-07-01");
  expect(merged.accepted?.date).toBe("2025-09-01");
  expect(merged.online).toBeUndefined();
  expect(merged.status).toBe("complete");
  expect(merged.metrics.receivedToAcceptedDays).toBe(62);
  expect(merged.issues).toHaveLength(3);
});

it("sorts revisions, removes duplicate dates and prioritizes assertions over standard fields", () => {
  const merged = mergeTimeline(undefined, { candidates: [
    event("accepted", "2024-03-01", "CrossRef accepted"),
    event("accepted", "2024-03-04"),
    event("revision", "2024-02-29"),
    event("revision", "2024-01-15"),
    event("revision", "2024-02-29"),
    event("received", "2024-02-30"),
  ] });
  expect(merged.revisions.map(e => e.date)).toEqual(["2024-01-15", "2024-02-29"]);
  expect(merged.received).toBeUndefined();
  expect(merged.accepted?.date).toBe("2024-03-04");
  expect(merged.metrics.hasDateInversion).toBe(false);
});

it("does not merge a foreign PDF", () => {
  const local = parsePublicationTimelineText({ text: "DOI: 10.1038/other-paper\nReceived 1 May 2024", expectedDOI: "10.1038/expected-paper" });
  expect(mergeTimeline(local, { accepted: event("accepted", "2024-05-12") }).status).toBe("doi-mismatch");
});

it("keeps a higher-priority online assertion above an inconsistent ordinary acceptance date", () => {
  const merged = mergeTimeline(undefined, { candidates: [
    event("online", "2025-08-30"),
    event("accepted", "2025-09-01", "CrossRef accepted"),
  ] });
  expect(merged.accepted).toBeUndefined();
  expect(merged.online?.date).toBe("2025-08-30");
});

it("prefers a coherent pair over an earlier conflicting mention in the same PDF", () => {
  const local = parsePublicationTimelineText({ text: "Received 1 May 2025; Received 1 May 2024; Accepted 2 July 2024" });
  const merged = mergeTimeline(local);
  expect(merged.received?.date).toBe("2024-05-01");
  expect(merged.status).toBe("complete");
});

it("accepts legacy online evidence without an optional label", () => {
  const accepted = event("accepted", "2024-05-12");
  Reflect.deleteProperty(accepted, "rawLabel");
  expect(mergeTimeline(undefined, { accepted }).accepted?.date).toBe("2024-05-12");
});

it("preserves needs-review status for unusually long cycles and unresolved review issues", () => {
  const longLocal = parsePublicationTimelineText({ text: "Received 2020-01-01; Accepted 2026-01-01" });
  expect(longLocal.status).toBe("needs-review");
  expect(mergeTimeline(longLocal).status).toBe("needs-review");

  const flagged = {
    status: "needs-review" as const,
    received: event("received", "2024-01-01"),
    revisions: [],
    accepted: event("accepted", "2024-02-01"),
    issues: ["received: ambiguous-date (01/02/2024)"],
    metrics: {
      receivedToAcceptedDays: 31,
      lastRevisionToAcceptedDays: null,
      acceptedToOnlineDays: null,
      acceptedToPublishedDays: null,
      receivedToPublishedDays: null,
      intervals: [],
      hasDateInversion: false,
      isUnusuallyLong: false,
    },
  };
  expect(mergeTimeline(flagged).status).toBe("needs-review");
});
