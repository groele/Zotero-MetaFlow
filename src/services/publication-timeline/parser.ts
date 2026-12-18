import type { DateParseIssue } from "./dates";
import { normalizeDOI } from "../metadata/tool-update-metadata/policy";
import { diffCalendarDays, parseTimelineDate } from "./dates";

export type TimelineEventKind = "received" | "revision" | "accepted" | "online" | "published";

export interface TimelineEventEvidence {
  kind: TimelineEventKind;
  date?: string;
  rawDate: string;
  rawLabel: string;
  snippet: string;
  pageNumber?: number;
  source: "pdf" | "fulltext" | "online" | "manual";
  conflictReason?: DateParseIssue | "duplicate-conflict" | "inverted-order" | "doi-mismatch";
}

export interface TimelineMetrics {
  receivedToAcceptedDays: number | null;
  lastRevisionToAcceptedDays: number | null;
  acceptedToOnlineDays: number | null;
  acceptedToPublishedDays: number | null;
  receivedToPublishedDays: number | null;
  intervals: Array<{ from: TimelineEventKind; to: TimelineEventKind; days: number | null; inverted?: boolean }>;
  hasDateInversion: boolean;
  isUnusuallyLong: boolean;
}

export interface ParsedTimelineResult {
  candidates?: TimelineEventEvidence[];
  status: "complete" | "partial" | "needs-review" | "unmatched" | "doi-mismatch";
  received?: TimelineEventEvidence;
  revisions: TimelineEventEvidence[];
  accepted?: TimelineEventEvidence;
  online?: TimelineEventEvidence;
  published?: TimelineEventEvidence;
  issues: string[];
  metrics: TimelineMetrics;
}

// Use Unicode escapes for CJK date units so autocorrect never mutates regex quantifiers inside string literals.
const DATE_CAPTURE = String.raw`\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{4}\s*\u5E74\s*\d{1,2}\s*\u6708(?:\s*\d{1,2}\s*\u65E5?)?|\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3,9}\.?,?\s+\d{4}|[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}|\d{4}\s+[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}[/-]\d{1,2}[/-]\d{4}|[a-z]{3,9}\.?\s+\d{4}|\d{4}[-/]\d{1,2}`;

// Ordered carefully: more specific phrases (e.g. "Received in revised form", "Available online") come before generic ones.
const EVENT_PATTERNS: ReadonlyArray<{ kind: TimelineEventKind; re: RegExp }> = [
  {
    kind: "revision",
    re: new RegExp(`(Received\\s+in\\s+revised\\s+form|Revised(?:\\s+manuscript)?(?:\\s+received)?|Revision\\s+received|修回日期|修订日期|修改稿收到日期)\\s*(?:[:：]\\s*)?(${DATE_CAPTURE})`, "gi"),
  },
  {
    kind: "received",
    re: new RegExp(`(?<!in\\s+revised\\s+form\\s*)(Received(?:\\s+date)?|Submitted|收稿日期|投稿日期)\\s*(?:[:：]\\s*)?(${DATE_CAPTURE})`, "gi"),
  },
  {
    kind: "accepted",
    re: new RegExp(`(Accepted(?!\\s+(?:manuscript|version|article|author))|录用日期|接收日期)\\s*(?:[:：]\\s*)?(${DATE_CAPTURE})`, "gi"),
  },
  {
    kind: "online",
    re: new RegExp(`(Available\\s+online|First\\s+published\\s+online|Published\\s+online|Online\\s+first|网络首发(?:日期)?)\\s*(?:[:：]\\s*)?(${DATE_CAPTURE})`, "gi"),
  },
  {
    kind: "published",
    re: new RegExp(`(Published(?!\\s+online)|Publication\\s+date|出版日期|发表日期)\\s*(?:[:：]\\s*)?(${DATE_CAPTURE})`, "gi"),
  },
];

const IDENTITY_DOI_RE = /\b(10\.\d{4,9}\/[^\s"'<>)\]]+)/g;
const REF_HEADING_RE = /\n\s*(?:references|bibliography|参考文献)\s*\n/i;

export function extractFrontMatterDOIs(text: string): string[] {
  const beforeRefs = text.split(REF_HEADING_RE)[0] || text;
  const frontChunk = beforeRefs.slice(0, 4500);
  const found = new Set<string>();
  for (const m of frontChunk.matchAll(IDENTITY_DOI_RE)) {
    const clean = normalizeDOI(m[1].replace(/[.,;]+$/, ""));
    if (clean)
      found.add(clean.toLowerCase());
  }
  return [...found];
}

export function computeTimelineMetrics(events: {
  received?: TimelineEventEvidence;
  revisions: readonly TimelineEventEvidence[];
  accepted?: TimelineEventEvidence;
  online?: TimelineEventEvidence;
  published?: TimelineEventEvidence;
}): TimelineMetrics {
  const ordered: TimelineEventEvidence[] = [];
  if (events.received?.date)
    ordered.push(events.received);
  for (const rev of events.revisions) {
    if (rev.date)
      ordered.push(rev);
  }
  if (events.accepted?.date)
    ordered.push(events.accepted);
  if (events.online?.date)
    ordered.push(events.online);
  if (events.published?.date)
    ordered.push(events.published);

  let hasDateInversion = false;
  const intervals: TimelineMetrics["intervals"] = [];
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1];
    const curr = ordered[i];
    const days = diffCalendarDays(prev.date, curr.date);
    const inverted = days !== null && days < 0;
    if (inverted)
      hasDateInversion = true;
    intervals.push({ from: prev.kind, to: curr.kind, days: inverted ? null : days, inverted });
  }

  const safeSpan = (a?: string, b?: string): number | null => {
    const d = diffCalendarDays(a, b);
    if (d === null)
      return null;
    if (d < 0) {
      hasDateInversion = true;
      return null;
    }
    return d;
  };

  const validRevisions = events.revisions.filter(r => Boolean(r.date));
  const lastRevision = validRevisions.at(-1);
  const receivedToAcceptedDays = safeSpan(events.received?.date, events.accepted?.date);
  const lastRevisionToAcceptedDays = safeSpan(lastRevision?.date, events.accepted?.date);
  const acceptedToOnlineDays = safeSpan(events.accepted?.date, events.online?.date);
  const acceptedToPublishedDays = safeSpan(events.accepted?.date, events.published?.date);
  const receivedToPublishedDays = safeSpan(events.received?.date, events.published?.date || events.online?.date);
  const isUnusuallyLong = (receivedToAcceptedDays !== null && receivedToAcceptedDays > 1095)
    || (receivedToPublishedDays !== null && receivedToPublishedDays > 1825);

  return {
    receivedToAcceptedDays,
    lastRevisionToAcceptedDays,
    acceptedToOnlineDays,
    acceptedToPublishedDays,
    receivedToPublishedDays,
    intervals,
    hasDateInversion,
    isUnusuallyLong,
  };
}

export function parsePublicationTimelineText(input: {
  text: string;
  pageNumber?: number;
  expectedDOI?: string;
  source?: "pdf" | "fulltext" | "online";
}): ParsedTimelineResult {
  const source = input.source ?? "pdf";
  const issues: string[] = [];

  // Guard against DOI mismatch in the front-matter identity area
  const cleanExpected = input.expectedDOI ? normalizeDOI(input.expectedDOI)?.toLowerCase() : undefined;
  if (cleanExpected) {
    const frontDOIs = extractFrontMatterDOIs(input.text);
    if (frontDOIs.length > 0 && !frontDOIs.includes(cleanExpected)) {
      issues.push(`doi-mismatch: expected ${cleanExpected}, found ${frontDOIs[0]}`);
      return {
        status: "doi-mismatch",
        revisions: [],
        issues,
        metrics: computeTimelineMetrics({ revisions: [] }),
      };
    }
  }

  // Normalize line wraps & non-breaking spaces without merging paragraph breaks
  const normalized = input.text
    .replace(/\u00A0/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/([A-Z,;:])\n([A-Z0-9])/gi, "$1 $2");

  const matchedRanges: Array<[number, number]> = [];
  const overlaps = (start: number, end: number) =>
    matchedRanges.some(([s, e]) => start < e && end > s);

  const collected: TimelineEventEvidence[] = [];
  for (const { kind, re } of EVENT_PATTERNS) {
    re.lastIndex = 0;
    for (const match of normalized.matchAll(re)) {
      const idx = match.index ?? 0;
      const end = idx + match[0].length;
      if (overlaps(idx, end))
        continue;
      const rawLabel = match[1].replace(/\s+/g, " ").trim();
      const rawDate = match[2].replace(/\s+/g, " ").trim();
      const parsed = parseTimelineDate(rawDate);
      if (!parsed)
        continue;

      matchedRanges.push([idx, end]);
      const snippetStart = Math.max(0, idx - 24);
      const snippetEnd = Math.min(normalized.length, end + 24);
      const snippet = normalized.slice(snippetStart, snippetEnd).replace(/\s+/g, " ").trim();

      collected.push({
        kind,
        date: parsed.iso,
        rawDate: parsed.raw,
        rawLabel,
        snippet,
        pageNumber: input.pageNumber,
        source,
        conflictReason: parsed.issue,
      });
    }
  }

  let received: TimelineEventEvidence | undefined;
  const revisions: TimelineEventEvidence[] = [];
  let accepted: TimelineEventEvidence | undefined;
  let online: TimelineEventEvidence | undefined;
  let published: TimelineEventEvidence | undefined;

  const seenRevisions = new Set<string>();
  const assignSingle = (
    current: TimelineEventEvidence | undefined,
    candidate: TimelineEventEvidence,
    label: string,
  ): TimelineEventEvidence => {
    if (!current)
      return candidate;
    if (current.date && candidate.date && current.date !== candidate.date) {
      issues.push(`${label}: conflicting dates (${current.date} vs ${candidate.date})`);
      return { ...current, conflictReason: "duplicate-conflict" };
    }
    return current;
  };

  for (const ev of collected) {
    if (ev.conflictReason)
      issues.push(`${ev.kind}: ${ev.conflictReason} (${ev.rawDate})`);
    if (ev.kind === "received") {
      received = assignSingle(received, ev, "received");
    }
    else if (ev.kind === "revision") {
      const key = ev.date || ev.rawDate;
      if (!seenRevisions.has(key)) {
        seenRevisions.add(key);
        revisions.push(ev);
      }
    }
    else if (ev.kind === "accepted") {
      accepted = assignSingle(accepted, ev, "accepted");
    }
    else if (ev.kind === "online") {
      online = assignSingle(online, ev, "online");
    }
    else if (ev.kind === "published") {
      published = assignSingle(published, ev, "published");
    }
  }

  const metrics = computeTimelineMetrics({ received, revisions, accepted, online, published });
  if (metrics.hasDateInversion)
    issues.push("inverted-order: chronological conflict detected");
  if (metrics.isUnusuallyLong)
    issues.push("unusually-long-cycle: review recommended");

  const hasAny = Boolean(received || revisions.length || accepted || online || published);
  let status: ParsedTimelineResult["status"] = "unmatched";
  if (issues.length > 0)
    status = "needs-review";
  else if (received?.date && accepted?.date)
    status = "complete";
  else if (hasAny)
    status = "partial";

  return {
    status,
    candidates: collected,
    received,
    revisions,
    accepted,
    online,
    published,
    issues,
    metrics,
  };
}
