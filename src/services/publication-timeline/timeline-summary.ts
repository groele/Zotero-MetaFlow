import type { TimelineEventEvidence, TimelineEventKind } from "./parser";
import type { ResolvedTimelineView, StoredTimelineEntry } from "./timeline-types";
import { diffCalendarDays, parseTimelineDate } from "./dates";
import { effectiveCycleDays, excluded } from "./stats";
import { getTimelineEntrySync } from "./store";

const kinds = ["received", "revision", "accepted", "online", "published"] as const;

export interface ArticleEvent {
  event: TimelineEventEvidence;
  label: "received" | "revised" | "accepted" | "online" | "published";
  ordinal?: number;
  gap: number | null;
}

export function timelineSummary(view: ResolvedTimelineView) {
  const events = [view.received, ...view.revisions, view.accepted, view.online, view.published]
    .filter((event): event is TimelineEventEvidence => Boolean(event?.date));
  const known = new Set<TimelineEventKind>(events.map(event => event.kind));
  const missing = kinds.filter(kind => !known.has(kind)).map(kind => kind === "revision" ? "revised" : kind);
  const review = view.metrics.hasDateInversion || ["needs-review", "doi-mismatch"].includes(view.effectiveStatus)
    || (view.hasCandidateConflict && !view.hasManualOverride)
    || events.some(e => parseTimelineDate(e.date!)?.iso !== e.date);
  // A calendar gap may be meaningful without representing a review or acceptance cycle.
  const days = review || excluded(view) ? null : effectiveCycleDays(view);
  let revision = 0;
  const rows = events.map((event, index): ArticleEvent => {
    const gap = review ? null : diffCalendarDays(events[index - 1]?.date, event.date);
    const ordinal = event.kind === "revision" && view.revisions.length > 1 ? ++revision : undefined;
    return {
      event,
      label: event.kind === "revision" ? "revised" : event.kind,
      ordinal,
      gap: gap !== null && gap >= 0 ? gap : null,
    };
  });
  return { rows, days, missing, review };
}

export function currentTimelineEntry(item: Zotero.Item) {
  if (!item.libraryID || !item.key || item.deleted || (item as Zotero.Item & { inTrash?: boolean }).inTrash)
    return;
  const entry = getTimelineEntrySync(item.libraryID, item.key);
  if (entry && entry.libraryID === item.libraryID && entry.itemKey === item.key
    && (entry.doi || "") === String(item.getField("DOI") || "").trim()) {
    return entry;
  }
}

/** Front-matter extraction covers up to two pages. Never claim an exact page for a snippet. */
export async function openTimelinePdf(item: Zotero.Item, entry: StoredTimelineEntry, isCurrent: () => boolean) {
  const key = entry.auto?.attachmentKey;
  if (!key || !isCurrent() || currentTimelineEntry(item) !== entry)
    return false;
  const att = await Zotero.Items.getByLibraryAndKeyAsync(entry.libraryID, key);
  if (!att || !isCurrent() || currentTimelineEntry(item) !== entry || att.deleted || (att as Zotero.Item & { inTrash?: boolean }).inTrash
    || att.libraryID !== entry.libraryID || att.key !== key || att.parentItemID !== item.id || !att.isAttachment()
    || (att.attachmentContentType !== "application/pdf" && !/\.pdf$/i.test(att.attachmentFilename || ""))) {
    return false;
  }
  await Zotero.Reader.open(att.id);
  return true;
}
