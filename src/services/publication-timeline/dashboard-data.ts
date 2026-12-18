import type { StoredTimelineEntry } from "./store";
import { diffCalendarDays } from "./dates";
import { deduplicateEntries, excluded, quantile } from "./stats";
import { resolveTimelineView } from "./store";

export const journalKey = (title?: string) => (title || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export function summarize(values: (number | null)[]) {
  const sorted = values.filter((v): v is number => v !== null && Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  const n = sorted.length;
  return {
    n,
    median: quantile(sorted, 0.5),
    q1: quantile(sorted, 0.25),
    q3: quantile(sorted, 0.75),
    average: n ? Math.round(10 * sorted.reduce((s, d) => s + d, 0) / n) / 10 : null,
    min: sorted[0] ?? null,
    max: sorted[n - 1] ?? null,
    sorted,
  };
}

export function matchesYearFilter(yearValue: string, filter: string, latestNumericYear: number | null): boolean {
  if (!filter)
    return true;
  if (filter.startsWith("recent:")) {
    const span = Number(filter.slice(7));
    const numeric = Number(yearValue);
    if (!Number.isFinite(span) || span <= 0 || !Number.isFinite(numeric) || latestNumericYear === null)
      return false;
    return numeric >= latestNumericYear - span + 1 && numeric <= latestNumericYear;
  }
  return yearValue === filter;
}

export function dashboardData(entries: StoredTimelineEntry[], libraryID: number, journal = "", year = "", published = false) {
  const raw = entries.filter(e => e.libraryID === libraryID && (!e.itemType || e.itemType === "journalArticle"));
  const unique = deduplicateEntries(raw).map((entry) => {
    const view = resolveTimelineView(entry);
    const axis = published ? view.published?.date || view.online?.date : view.received?.date;
    const reason = excluded(view);
    const invalid = ["doi-mismatch", "inverted-order", "needs-review"].includes(reason);
    return { entry, view, journal: journalKey(entry.journalTitle) || "?", year: axis?.slice(0, 4) || "?", invalid, reason, span: reason ? null : view.metrics.receivedToAcceptedDays };
  });
  const years = [...new Set(unique.map(r => r.year))].sort().reverse();
  const numericYears = years.map(Number).filter(Number.isFinite);
  const latestYear = numericYears.length ? Math.max(...numericYears) : null;
  const byJournal = unique.filter(r => !journal || r.journal === journal);
  const rows = byJournal.filter(r => matchesYearFilter(r.year, year, latestYear));
  const usable = rows.filter(r => !r.invalid);
  const cycle = summarize(rows.map(r => r.span));
  function group(data: typeof rows, key: "journal" | "year") {
    const map = new Map<string, (number | null)[]>();
    for (const r of data) {
      const bucket = map.get(r[key]) ?? [];
      bucket.push(r.span);
      map.set(r[key], bucket);
    }
    return [...map].map(([name, values]) => ({ name, total: values.length, ...summarize(values) }));
  }
  const journals = new Map(unique.map(r => [r.journal, r.entry.journalTitle?.trim() || "?"]));
  const trends = group(byJournal, "year").sort((a, b) => b.name.localeCompare(a.name));
  const period = unique.filter(r => matchesYearFilter(r.year, year, latestYear));
  const overall = { ...summarize(period.map(r => r.span)), total: period.length };
  const comparison = group(period, "journal")
    .sort((a, b) => b.n - a.n || b.total - a.total || a.name.localeCompare(b.name));
  const stages = [
    ["first", summarize(usable.map(r => diffCalendarDays(r.view.received?.date, r.view.revisions[0]?.date)))],
    ["last", summarize(usable.map(r => r.view.metrics.lastRevisionToAcceptedDays))],
    ["web", summarize(usable.map(r => r.view.metrics.acceptedToOnlineDays))],
    ["print", summarize(usable.map(r => r.view.metrics.acceptedToPublishedDays))],
    ["total", summarize(usable.map(r => r.view.metrics.receivedToPublishedDays))],
  ] as const;
  const bins = [0, 31, 61, 91, 121, 181, 366];
  const distribution = bins.map((low, i) => {
    const high = bins[i + 1] ?? Infinity;
    return { label: Number.isFinite(high) ? `${low}–${high - 1}` : `${low}+`, count: cycle.sorted.filter(d => d >= low && d < high).length };
  });
  return { rows, years, latestYear, overall, journals, trends, comparison, cycle, stages, distribution, records: raw.length, unique: unique.length, invalid: rows.length - usable.length, missing: usable.length - cycle.n, manual: rows.filter(r => r.view.hasManualOverride).length };
}
