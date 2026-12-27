import type { StoredTimelineEntry } from "./store";
import { calendarDay, diffCalendarDays } from "./dates";
import { journalPublishers } from "./publishers";
import { effectiveCycleDays, excluded, quantile, uniqueTimelineViews } from "./stats";
import { journalKey } from "./store";

export { journalKey } from "./store";
export const MIN_PERIOD_SAMPLE = 10;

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
  first: { n: number; median: number | null } | null,
  total: { n: number; median: number | null } | null,
  base: Date = new Date(),
) {
  const firstMedian = first && first.n >= MIN_PERIOD_SAMPLE ? first.median : null;
  const totalMedian = total && total.n >= MIN_PERIOD_SAMPLE ? total.median : null;
  const accepted = cycle.n >= MIN_PERIOD_SAMPLE && cycle.median !== null;
  if (!accepted && firstMedian === null && totalMedian === null)
    return null;
  return {
    startDate: addDaysISO(base, 0),
    firstRevision: firstMedian !== null ? addDaysISO(base, firstMedian) : null,
    acceptedFast: accepted && cycle.q1 !== null ? addDaysISO(base, cycle.q1) : null,
    acceptedMedian: accepted && cycle.median !== null ? addDaysISO(base, cycle.median) : null,
    acceptedSlow: accepted && cycle.q3 !== null ? addDaysISO(base, cycle.q3) : null,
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
  const unique = uniqueTimelineViews(raw);
  const spans = unique.map(view => excluded(view) ? null : effectiveCycleDays(view));
  const stat = summarize(spans);
  return { n: stat.n, total: unique.length, median: stat.median, q1: stat.q1, q3: stat.q3 };
}

export function dashboardData(entries: StoredTimelineEntry[], libraryID: number, journal = "", year = "", published = false) {
  return createDashboardQuery(entries, libraryID)(journal, year, published);
}

/**
 * One snapshot per dashboard refresh. Switching tabs and adjusting the forecast date
 * do not change the data. Only retain the current year axis and current scope.
 */
export function createDashboardQuery(entries: readonly StoredTimelineEntry[], libraryID: number) {
  let prepared: ReturnType<typeof prepareDashboard> | undefined;
  let previous: { journal: string; year: string; value: ReturnType<typeof selectDashboard> } | undefined;
  return (journal = "", year = "", published = false) => {
    if (!prepared || prepared.published !== published) {
      prepared = prepareDashboard(entries, libraryID, published);
      previous = undefined;
    }
    if (previous && previous.journal === journal && previous.year === year)
      return previous.value;
    const value = selectDashboard(prepared, journal, year);
    previous = { journal, year, value };
    return value;
  };
}

function prepareDashboard(entries: readonly StoredTimelineEntry[], libraryID: number, published: boolean) {
  const raw = entries.filter(e => e.libraryID === libraryID && (!e.itemType || e.itemType === "journalArticle"));
  const unique = uniqueTimelineViews(raw).map((view) => {
    const { entry } = view;
    const axis = published ? view.published?.date || view.online?.date : view.received?.date;
    const baseReason = excluded(view);
    const invalid = ["doi-mismatch", "inverted-order", "needs-review"].includes(baseReason);
    // A malformed endpoint excludes the acceptance interval only. Other stages may still be exact.
    const malformed = !invalid && baseReason && [
      entry.manual?.received || entry.auto?.received?.date || entry.auto?.received?.rawDate,
      entry.manual?.accepted || entry.auto?.accepted?.date || entry.auto?.accepted?.rawDate,
    ].some(value => value && calendarDay(value) === null);
    const reason = malformed ? "invalid-date" : baseReason;
    const primarySource = view.received?.source || view.revisions[0]?.source || view.accepted?.source || view.online?.source || view.published?.source;
    return {
      entry,
      view,
      journal: journalKey(entry.journalTitle) || "?",
      year: axis && calendarDay(axis) !== null ? axis.slice(0, 4) : "?",
      invalid,
      reason,
      span: reason ? null : effectiveCycleDays(view),
      firstDays: invalid ? null : diffCalendarDays(view.received?.date, view.revisions.find(r => r.date)?.date),
      totalDays: invalid ? null : view.metrics.receivedToPublishedDays,
      source: primarySource || "unknown" as const,
      isUnusuallyLong: !invalid && view.metrics.isUnusuallyLong,
    };
  });
  const years = [...new Set(unique.map(r => r.year))].sort().reverse();
  const numericYears = years.map(Number).filter(Number.isFinite);
  const latestYear = numericYears.length ? Math.max(...numericYears) : null;
  const publisherByJournal = journalPublishers(unique);
  const journals = new Map(unique.map(r => [r.journal, r.entry.journalTitle?.trim() || "?"]));
  return { records: raw.length, unique, years, latestYear, publisherByJournal, published, journals };
}

function selectDashboard(prepared: ReturnType<typeof prepareDashboard>, journal: string, year: string) {
  const { records, unique, years, latestYear, publisherByJournal, journals } = prepared;
  const byJournal = journal ? unique.filter(r => r.journal === journal || publisherByJournal.get(r.journal) === journal) : unique;
  const rows = year ? byJournal.filter(r => matchesYearFilter(r.year, year, latestYear)) : byJournal;
  const usable = rows.filter(r => !r.invalid);
  const cycleEligible = usable.length - usable.filter(r => r.reason === "invalid-date").length;
  const months = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const weekdays = [0, 0, 0, 0, 0, 0, 0];
  let dated = 0;
  for (const { view } of usable) {
    const iso = view.received?.date;
    const day = calendarDay(iso);
    if (!iso || day === null)
      continue;
    months[Number(iso.slice(5, 7)) - 1]++;
    weekdays[((day + 3) % 7 + 7) % 7]++;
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
    return [...map].map(([name, list]) => {
      const first = summarize(list.map(r => r.firstDays));
      const total = summarize(list.map(r => r.totalDays));
      return {
        name,
        total: list.length,
        ...summarize(list.map(r => r.span)),
        firstMedian: first.median,
        firstN: first.n,
        totalMedian: total.median,
        totalN: total.n,
      };
    });
  }

  const trends = group(byJournal, "year").sort((a, b) => b.name.localeCompare(a.name));
  const period = !journal ? rows : year ? unique.filter(r => matchesYearFilter(r.year, year, latestYear)) : unique;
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
  const overall = { ...(period === rows ? cycle : summarize(period.map(r => r.span))), total: period.length };
  const comparison = group(period, "journal")
    .sort((a, b) => b.n - a.n || b.total - a.total || a.name.localeCompare(b.name));
  const stages = [
    ["first", summarize(usable.map(r => r.firstDays))],
    ["last", summarize(usable.map(r => r.view.metrics.lastRevisionToAcceptedDays))],
    ["web", summarize(usable.map(r => r.view.metrics.acceptedToOnlineDays))],
    ["toOnline", summarize(usable.map(r => diffCalendarDays(r.view.received?.date, r.view.online?.date)))],
    ["print", summarize(usable.map(r => r.view.metrics.acceptedToPublishedDays))],
    ["total", summarize(usable.map(r => r.totalDays))],
  ] as const;

  const bins = [0, 31, 61, 91, 121, 181, 366];
  const distribution = bins.map((low, i) => {
    const high = bins[i + 1] ?? Infinity;
    return { low, high, label: Number.isFinite(high) ? `${low}–${high - 1}` : `${low}+`, count: cycle.sorted.filter(d => d >= low && d < high).length };
  });

  const roundBuckets = [1, 2, 3, 0].map((k) => {
    const matched = usable.filter(r => (k < 3 ? r.view.revisions.length === k : r.view.revisions.length >= 3));
    return {
      rounds: k === 0 ? "unknown" : k < 3 ? String(k) : "3+",
      count: matched.length,
      median: summarize(matched.map(r => r.span)).median,
      cycleN: matched.filter(r => r.span !== null).length,
    };
  });

  const sourceKeys = ["pdf", "fulltext", "online", "manual", "unknown"] as const;
  const sources = sourceKeys
    .map(key => ({ key, count: rows.filter(r => r.source === key).length }))
    .filter(s => s.count > 0);

  return {
    rows,
    allRows: unique,
    scope: { journal, year, published: prepared.published },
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
    records,
    unique: unique.length,
    invalid: rows.length - cycleEligible,
    missing: cycleEligible - cycle.n,
    manual: rows.filter(r => r.view.hasManualOverride).length,
    unusuallyLong: rows.filter(r => r.isUnusuallyLong).length,
  };
}
