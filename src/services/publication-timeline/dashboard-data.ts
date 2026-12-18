import type { StoredTimelineEntry } from "./store";
import { diffCalendarDays } from "./dates";
import { journalPublishers } from "./publishers";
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

export function addDaysISO(base: Date, days: number): string {
  const d = new Date(Date.UTC(base.getFullYear(), base.getMonth(), base.getDate()));
  d.setUTCDate(d.getUTCDate() + Math.round(days));
  return d.toISOString().slice(0, 10);
}

export function computeForecast(
  cycle: { n: number; q1: number | null; median: number | null; q3: number | null },
  firstMedian: number | null,
  totalMedian: number | null,
  base: Date = new Date(),
) {
  if (!cycle.n || cycle.median === null)
    return null;
  return {
    startDate: addDaysISO(base, 0),
    firstRevision: firstMedian !== null ? addDaysISO(base, firstMedian) : null,
    acceptedFast: cycle.q1 !== null ? addDaysISO(base, cycle.q1) : null,
    acceptedMedian: addDaysISO(base, cycle.median),
    acceptedSlow: cycle.q3 !== null ? addDaysISO(base, cycle.q3) : null,
    published: totalMedian !== null ? addDaysISO(base, totalMedian) : null,
  };
}

export function journalCycleSummary(entries: readonly StoredTimelineEntry[], libraryID: number, journalTitle: string) {
  const target = journalKey(journalTitle);
  if (!target)
    return { n: 0, total: 0, median: null, q1: null, q3: null };
  const raw = entries.filter(e =>
    e.libraryID === libraryID
    && (!e.itemType || e.itemType === "journalArticle")
    && journalKey(e.journalTitle) === target,
  );
  const unique = deduplicateEntries(raw);
  const spans = unique.map((entry) => {
    const view = resolveTimelineView(entry);
    return excluded(view) ? null : view.metrics.receivedToAcceptedDays;
  });
  const stat = summarize(spans);
  return { n: stat.n, total: unique.length, median: stat.median, q1: stat.q1, q3: stat.q3 };
}

export function dashboardData(entries: StoredTimelineEntry[], libraryID: number, journal = "", year = "", published = false) {
  const raw = entries.filter(e => e.libraryID === libraryID && (!e.itemType || e.itemType === "journalArticle"));
  const unique = deduplicateEntries(raw).map((entry) => {
    const view = resolveTimelineView(entry);
    const axis = published ? view.published?.date || view.online?.date : view.received?.date;
    const reason = excluded(view);
    const invalid = ["doi-mismatch", "inverted-order", "needs-review"].includes(reason);
    const primarySource = view.hasManualOverride
      ? "manual"
      : view.received?.source || view.accepted?.source || view.published?.source || view.online?.source || "pdf";
    return {
      entry,
      view,
      journal: journalKey(entry.journalTitle) || "?",
      year: axis?.slice(0, 4) || "?",
      invalid,
      reason,
      span: reason ? null : view.metrics.receivedToAcceptedDays,
      firstDays: invalid ? null : diffCalendarDays(view.received?.date, view.revisions[0]?.date),
      totalDays: invalid ? null : view.metrics.receivedToPublishedDays,
      source: primarySource as "manual" | "pdf" | "fulltext" | "online",
      isUnusuallyLong: !invalid && view.metrics.isUnusuallyLong,
    };
  });
  const years = [...new Set(unique.map(r => r.year))].sort().reverse();
  const numericYears = years.map(Number).filter(Number.isFinite);
  const latestYear = numericYears.length ? Math.max(...numericYears) : null;
  const publisherByJournal = journalPublishers(unique);
  const byJournal = unique.filter(r => !journal || r.journal === journal || publisherByJournal.get(r.journal) === journal);
  const rows = byJournal.filter(r => matchesYearFilter(r.year, year, latestYear));
  const usable = rows.filter(r => !r.invalid);
  const months = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const weekdays = [0, 0, 0, 0, 0, 0, 0];
  let dated = 0;
  for (const { view } of usable) {
    const iso = view.received?.date;
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso))
      continue;
    const date = new Date(`${iso}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== iso)
      continue;
    months[date.getUTCMonth()]++;
    weekdays[(date.getUTCDay() + 6) % 7]++;
    dated++;
  }
  const cycle = summarize(rows.map(r => r.span));

  function group(data: typeof rows, key: "journal" | "year") {
    const map = new Map<string, typeof rows>();
    for (const r of data) {
      const bucket = map.get(r[key]) ?? [];
      bucket.push(r);
      map.set(r[key], bucket);
    }
    return [...map].map(([name, list]) => ({
      name,
      total: list.length,
      ...summarize(list.map(r => r.span)),
      firstMedian: summarize(list.map(r => r.firstDays)).median,
      totalMedian: summarize(list.map(r => r.totalDays)).median,
    }));
  }

  const journals = new Map(unique.map(r => [r.journal, r.entry.journalTitle?.trim() || "?"]));
  const trends = group(byJournal, "year").sort((a, b) => b.name.localeCompare(a.name));
  const period = unique.filter(r => matchesYearFilter(r.year, year, latestYear));
  const buckets = new Map<string, typeof period>();
  for (const row of period) {
    const key = publisherByJournal.get(row.journal)!;
    const bucket = buckets.get(key) ?? [];
    bucket.push(row);
    buckets.set(key, bucket);
  }
  const publisherStats = [...buckets].map(([name, list]) => ({
    name,
    total: list.length,
    ...summarize(list.map(r => r.span)),
  }));
  const overall = { ...summarize(period.map(r => r.span)), total: period.length };
  const comparison = group(period, "journal")
    .sort((a, b) => b.n - a.n || b.total - a.total || a.name.localeCompare(b.name));
  const stages = [
    ["first", summarize(usable.map(r => r.firstDays))],
    ["last", summarize(usable.map(r => r.view.metrics.lastRevisionToAcceptedDays))],
    ["web", summarize(usable.map(r => r.view.metrics.acceptedToOnlineDays))],
    ["print", summarize(usable.map(r => r.view.metrics.acceptedToPublishedDays))],
    ["total", summarize(usable.map(r => r.totalDays))],
  ] as const;

  const bins = [0, 31, 61, 91, 121, 181, 366];
  const distribution = bins.map((low, i) => {
    const high = bins[i + 1] ?? Infinity;
    return { low, high, label: Number.isFinite(high) ? `${low}–${high - 1}` : `${low}+`, count: cycle.sorted.filter(d => d >= low && d < high).length };
  });

  const roundBuckets = [0, 1, 2, 3].map((k) => {
    const matched = usable.filter(r => (k < 3 ? r.view.revisions.length === k : r.view.revisions.length >= 3));
    return {
      rounds: k < 3 ? String(k) : "3+",
      count: matched.length,
      median: summarize(matched.map(r => r.span)).median,
    };
  });

  const sourceKeys = ["pdf", "fulltext", "online", "manual"] as const;
  const sources = sourceKeys
    .map(key => ({ key, count: rows.filter(r => r.source === key).length }))
    .filter(s => s.count > 0);

  return {
    rows,
    years,
    latestYear,
    overall,
    publisherStats,
    publisherByJournal,
    journals,
    trends,
    period,
    comparison,
    cycle,
    stages,
    distribution,
    calendar: { months, weekdays, dated, omitted: rows.length - dated },
    revisionRounds: roundBuckets,
    sources,
    records: raw.length,
    unique: unique.length,
    invalid: rows.length - usable.length,
    missing: usable.length - cycle.n,
    manual: rows.filter(r => r.view.hasManualOverride).length,
    unusuallyLong: rows.filter(r => r.isUnusuallyLong).length,
  };
}
