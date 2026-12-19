import type { OnlineTimelineDates } from "./online-dates";
import type { ParsedTimelineResult, TimelineEventEvidence } from "./parser";
import { parseTimelineDate } from "./dates";
import { computeTimelineMetrics } from "./parser";

const order = { received: 0, revision: 1, accepted: 2, online: 3, published: 4 };
const importance = { received: 0, accepted: 1, online: 2, published: 3, revision: 4 };

function rank(ev: TimelineEventEvidence) {
  if (ev.source === "online")
    return ev.rawLabel?.startsWith("CrossRef assertion") ? 3 : 4;
  return { manual: 0, pdf: 1, fulltext: 2 }[ev.source];
}

function events(data?: OnlineTimelineDates) {
  return data?.candidates ?? [data?.received, data?.accepted, data?.online, data?.published, ...data?.revisions ?? []]
    .filter((ev): ev is TimelineEventEvidence => !!ev);
}

export function mergeTimeline(local?: ParsedTimelineResult, online?: OnlineTimelineDates): ParsedTimelineResult {
  if (local?.status === "doi-mismatch")
    return local;
  const issues = [...local?.issues ?? []];
  const chosen: TimelineEventEvidence[] = [];
  const candidates = [...events(local), ...events(online)]
    .filter(ev => ev.date && parseTimelineDate(ev.date)?.iso === ev.date && ev.conflictReason !== "doi-mismatch");
  // Within a source, prefer a receipt that can form a valid pair with an acceptance.
  const latest = new Map<number, string>();
  for (const ev of candidates) {
    if (ev.kind === "accepted" && ev.date! > (latest.get(rank(ev)) ?? ""))
      latest.set(rank(ev), ev.date!);
  }
  const incompatible = (ev: TimelineEventEvidence) =>
    Number(ev.kind === "received" && ev.date! > (latest.get(rank(ev)) ?? "9999-12-31"));
  candidates.sort((a, b) => rank(a) - rank(b) || importance[a.kind] - importance[b.kind] || incompatible(a) - incompatible(b));
  for (const candidate of candidates) {
    const { kind, source } = candidate;
    const date = candidate.date!;
    if (chosen.some(e => e.kind === kind && e.date === date))
      continue;
    const blocker = chosen.find(e => e.kind === kind
      ? kind !== "revision"
      : order[e.kind] < order[kind] ? e.date! > date : e.date! < date);
    if (blocker && source !== "manual") {
      issues.push(`priority: ${kind} ${date} (${candidate.rawLabel}) excluded by ${blocker.kind} ${blocker.date} (${blocker.source})`);
      continue;
    }
    chosen.push({ ...candidate, source, conflictReason: undefined });
  }
  const fields = {
    received: chosen.find(e => e.kind === "received"),
    revisions: chosen.filter(e => e.kind === "revision").sort((a, b) => a.date!.localeCompare(b.date!)),
    accepted: chosen.find(e => e.kind === "accepted"),
    online: chosen.find(e => e.kind === "online"),
    published: chosen.find(e => e.kind === "published"),
  };
  const metrics = computeTimelineMetrics(fields);
  const hasReviewIssue = metrics.hasDateInversion
    || metrics.isUnusuallyLong
    || issues.some(issue =>
      !issue.startsWith("priority:")
      && !issue.includes(": conflicting dates (")
      && !issue.startsWith("inverted-order:"),
    );
  const status = hasReviewIssue
    ? "needs-review"
    : fields.received && fields.accepted
      ? "complete"
      : local?.status === "needs-review"
        ? "needs-review"
        : chosen.length
          ? "partial"
          : "unmatched";
  return { ...fields, status, issues, metrics };
}
