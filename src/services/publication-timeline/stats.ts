import type { StoredTimelineEntry } from "./store";
import { resolveTimelineView } from "./store";

export type TimelineYearAxis = "received" | "published";

export interface JournalCycleGroupStats {
  journal: string;
  year: string;
  yearAxis: TimelineYearAxis;
  totalItems: number;
  validReceivedToAccepted: number;
  coverage: number;
  medianDays: number | null;
  q1Days: number | null;
  q3Days: number | null;
  smallSample: boolean;
  excludedReasons: Record<string, number>;
}

export interface TimelineAuditCsvRow {
  itemKey: string;
  doi: string;
  journal: string;
  itemType: string;
  status: string;
  received: string;
  revisions: string;
  accepted: string;
  online: string;
  published: string;
  receivedToAcceptedDays: string;
  receivedToPublishedDays: string;
  source: string;
  manualOverride: string;
  excludeReason: string;
}

function quantile(sorted: readonly number[], p: number): number | null {
  if (!sorted.length)
    return null;
  const pos = (sorted.length - 1) * p;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined)
    return Math.round((sorted[base] + rest * (sorted[base + 1] - sorted[base])) * 10) / 10;
  return sorted[base];
}

function deduplicateEntries(entries: readonly StoredTimelineEntry[]): StoredTimelineEntry[] {
  const seen = new Set<string>();
  const out: StoredTimelineEntry[] = [];
  for (const entry of entries) {
    const dedupKey = entry.doi?.trim()
      ? `doi:${entry.doi.trim().toLowerCase()}`
      : `item:${entry.libraryID}:${entry.itemKey}`;
    if (seen.has(dedupKey))
      continue;
    seen.add(dedupKey);
    out.push(entry);
  }
  return out;
}

export function computeJournalCycleStats(
  entries: readonly StoredTimelineEntry[],
  yearAxis: TimelineYearAxis = "received",
): JournalCycleGroupStats[] {
  const unique = deduplicateEntries(entries);
  const groups = new Map<string, { journal: string; year: string; total: number; days: number[]; excluded: Record<string, number> }>();

  for (const entry of unique) {
    const view = resolveTimelineView(entry);
    const journal = (entry.journalTitle || "Unknown Journal").trim();
    const axisDate = yearAxis === "received"
      ? view.received?.date
      : (view.published?.date || view.online?.date || view.accepted?.date);
    const year = axisDate ? axisDate.slice(0, 4) : "Unknown";
    const groupKey = `${journal}||${year}`;
    const bucket = groups.get(groupKey) ?? { journal, year, total: 0, days: [], excluded: {} };
    bucket.total++;

    const span = view.metrics.receivedToAcceptedDays;
    if (span !== null && !view.metrics.hasDateInversion && view.effectiveStatus !== "doi-mismatch") {
      bucket.days.push(span);
    }
    else {
      const reason = view.metrics.hasDateInversion ? "inverted-order" : view.effectiveStatus;
      bucket.excluded[reason] = (bucket.excluded[reason] || 0) + 1;
    }
    groups.set(groupKey, bucket);
  }

  const out: JournalCycleGroupStats[] = [];
  for (const g of groups.values()) {
    const sorted = [...g.days].sort((a, b) => a - b);
    const valid = sorted.length;
    out.push({
      journal: g.journal,
      year: g.year,
      yearAxis,
      totalItems: g.total,
      validReceivedToAccepted: valid,
      coverage: g.total > 0 ? Math.round((valid / g.total) * 1000) / 1000 : 0,
      medianDays: quantile(sorted, 0.5),
      q1Days: quantile(sorted, 0.25),
      q3Days: quantile(sorted, 0.75),
      smallSample: valid < 10,
      excludedReasons: g.excluded,
    });
  }
  return out.sort((a, b) => a.journal.localeCompare(b.journal) || b.year.localeCompare(a.year));
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, " ");
  if (/[",]/.test(safe))
    return `"${safe.replace(/"/g, "\"\"")}"`;
  return safe;
}

/** Exports auditable CSV detail rows (intentionally excludes raw PDF snippets and local file paths). */
export function buildTimelineAuditCSV(entries: readonly StoredTimelineEntry[]): string {
  const unique = deduplicateEntries(entries);
  const headers: (keyof TimelineAuditCsvRow)[] = [
    "itemKey",
    "doi",
    "journal",
    "itemType",
    "status",
    "received",
    "revisions",
    "accepted",
    "online",
    "published",
    "receivedToAcceptedDays",
    "receivedToPublishedDays",
    "source",
    "manualOverride",
    "excludeReason",
  ];
  const lines = [headers.join(",")];
  for (const entry of unique) {
    const view = resolveTimelineView(entry);
    const excludeReason = view.metrics.receivedToAcceptedDays !== null && !view.metrics.hasDateInversion
      ? ""
      : (view.metrics.hasDateInversion ? "inverted-order" : view.effectiveStatus);
    const row: TimelineAuditCsvRow = {
      itemKey: entry.itemKey,
      doi: entry.doi || "",
      journal: entry.journalTitle || "",
      itemType: entry.itemType || "unknown",
      status: view.effectiveStatus,
      received: view.received?.date || "",
      revisions: view.revisions.map(r => r.date || r.rawDate).join(";"),
      accepted: view.accepted?.date || "",
      online: view.online?.date || "",
      published: view.published?.date || "",
      receivedToAcceptedDays: view.metrics.receivedToAcceptedDays === null ? "" : String(view.metrics.receivedToAcceptedDays),
      receivedToPublishedDays: view.metrics.receivedToPublishedDays === null ? "" : String(view.metrics.receivedToPublishedDays),
      source: view.received?.source || view.accepted?.source || "",
      manualOverride: view.hasManualOverride ? "true" : "false",
      excludeReason,
    };
    lines.push(headers.map(h => escapeCsvCell(row[h])).join(","));
  }
  return lines.join("\n");
}
