import type { dashboardData } from "./dashboard-data";
import { MIN_PERIOD_SAMPLE, summarize } from "./dashboard-data";
import { calendarDay, diffCalendarDays } from "./dates";

export type StageRows = ReturnType<typeof dashboardData>["rows"];
export type StageRow = StageRows[number];

export const stageKeys = ["cycle", "first", "last", "web", "toOnline", "print", "total"] as const;
export type Stage = typeof stageKeys[number];
export type StageSelection = Stage | "all";

export interface StageAnomalies {
  inverted: number;
  doiMismatch: number;
  needsReview: number;
  invalidDate: number;
}

export interface StageSummary {
  n: number;
  median: number | null;
  q1: number | null;
  q3: number | null;
  p25: number | null;
  p50: number | null;
  p75: number | null;
  iqr: number | null;
  average: number | null;
  min: number | null;
  max: number | null;
  sorted: number[];
  count: number;
  coverage: number | null;
  smallSample: boolean;
  valid: StageRows;
  missing: StageRows;
  excluded: StageRows;
  anomalies: StageAnomalies;
}

export interface StageGroup {
  journal: string;
  year: string;
  group: StageRows;
}

export interface StageTrendPoint {
  year: string;
  summary: StageSummary;
  yoyDelta: number | null;
}

function strictIsoDate(date?: string | null): string | null {
  return date && calendarDay(date) !== null ? date : null;
}

function rawEndpointValues(row: StageRow, stage: Stage): Array<string | undefined> {
  const m = row.entry.manual;
  const a = row.entry.auto;
  const received = m?.received || a?.received?.date || a?.received?.rawDate;
  const accepted = m?.accepted || a?.accepted?.date || a?.accepted?.rawDate;
  const online = m?.online || a?.online?.date || a?.online?.rawDate;
  const published = m?.published || a?.published?.date || a?.published?.rawDate;
  const revisions = m?.revisions ?? a?.revisions.map(r => r.date || r.rawDate) ?? [];
  switch (stage) {
    case "cycle": return [received, accepted];
    case "first": return [received, revisions[0]];
    case "last": return [revisions.at(-1), accepted];
    case "web": return [accepted, online];
    case "toOnline": return [received, online];
    case "print": return [accepted, published];
    case "total": return [received, published];
  }
}

export function resolveEndpoints(row: StageRow, stage: Stage): [string | undefined, string | undefined] {
  const { view } = row;
  switch (stage) {
    case "cycle": return [view.received?.date, view.accepted?.date];
    case "first": return [view.received?.date, view.revisions.find(r => r.date)?.date];
    case "last": return [view.revisions.findLast(r => r.date)?.date, view.accepted?.date];
    case "web": return [view.accepted?.date, view.online?.date];
    case "toOnline": return [view.received?.date, view.online?.date];
    case "print": return [view.accepted?.date, view.published?.date];
    case "total": return [view.received?.date, view.published?.date];
  }
}

function compareJournalKey(a: string, b: string) {
  if (a === b)
    return 0;
  if (a === "?")
    return 1;
  if (b === "?")
    return -1;
  return a.localeCompare(b);
}

function compareYearDesc(a: string, b: string) {
  if (a === b)
    return 0;
  if (a === "?")
    return 1;
  if (b === "?")
    return -1;
  return b.localeCompare(a);
}

export function stageGroups(rows: StageRows, compare: boolean, picks: ReadonlySet<string>, annual: boolean): StageGroup[] {
  const groups = new Map<string, StageRows>();
  for (const row of rows) {
    if (compare && picks.size && !picks.has(row.journal))
      continue;
    const key = JSON.stringify([compare ? row.journal : "", annual ? row.year : ""]);
    const group = groups.get(key);
    if (group)
      group.push(row);
    else
      groups.set(key, [row]);
  }
  return [...groups.values()].map(group => ({
    journal: compare ? group[0].journal : "",
    year: annual ? group[0].year : "",
    group,
  })).sort((a, b) => compareJournalKey(a.journal, b.journal) || compareYearDesc(a.year, b.year));
}

export function stageSummary(group: StageRows, stage: Stage): StageSummary {
  const valid: StageRows = [];
  const missing: StageRows = [];
  const excluded: StageRows = [];
  const values: number[] = [];
  const anomalies: StageAnomalies = { inverted: 0, doiMismatch: 0, needsReview: 0, invalidDate: 0 };
  for (const row of group) {
    if (row.invalid) {
      excluded.push(row);
      if (row.reason === "inverted-order")
        anomalies.inverted++;
      else if (row.reason === "doi-mismatch")
        anomalies.doiMismatch++;
      else
        anomalies.needsReview++;
      continue;
    }
    const [startRaw, endRaw] = resolveEndpoints(row, stage);
    if (!startRaw || !endRaw) {
      const rawValues = rawEndpointValues(row, stage);
      if (rawValues.some(v => Boolean(v && !strictIsoDate(v)))) {
        excluded.push(row);
        anomalies.invalidDate++;
      }
      else {
        missing.push(row);
      }
      continue;
    }
    const start = strictIsoDate(startRaw);
    const end = strictIsoDate(endRaw);
    if (!start || !end) {
      excluded.push(row);
      anomalies.invalidDate++;
      continue;
    }
    const value = diffCalendarDays(start, end);
    if (value === null || !Number.isFinite(value) || value < 0) {
      excluded.push(row);
      if (value !== null && value < 0)
        anomalies.inverted++;
      else
        anomalies.invalidDate++;
      continue;
    }
    values.push(value);
    valid.push(row);
  }
  const stat = summarize(values);
  const count = group.length;
  const coverage = count > 0 ? Math.round((1000 * stat.n) / count) / 10 : null;
  const iqr = stat.q1 !== null && stat.q3 !== null ? Math.round((stat.q3 - stat.q1) * 10) / 10 : null;
  return {
    ...stat,
    p25: stat.q1,
    p50: stat.median,
    p75: stat.q3,
    iqr,
    coverage,
    smallSample: stat.n > 0 && stat.n < MIN_PERIOD_SAMPLE,
    valid,
    missing,
    excluded,
    anomalies,
    count,
  };
}

export function stageAnnualTrend(rows: StageRows, stage: Stage): {
  points: StageTrendPoint[];
  undated: StageSummary | null;
} {
  const byYear = new Map<string, StageRows>();
  for (const row of rows) {
    const bucket = byYear.get(row.year);
    if (bucket)
      bucket.push(row);
    else
      byYear.set(row.year, [row]);
  }
  const undatedRows = byYear.get("?");
  const numericYears = [...byYear.keys()].filter(y => /^\d{4}$/.test(y)).sort((a, b) => Number(a) - Number(b));
  const points: StageTrendPoint[] = [];
  const byNum = new Map<number, StageSummary>();
  for (const year of numericYears) {
    const summary = stageSummary(byYear.get(year)!, stage);
    byNum.set(Number(year), summary);
    const prev = byNum.get(Number(year) - 1);
    const yoyDelta = prev && prev.n >= MIN_PERIOD_SAMPLE && summary.n >= MIN_PERIOD_SAMPLE && prev.median !== null && summary.median !== null
      ? Math.round((summary.median - prev.median) * 10) / 10
      : null;
    points.push({ year, summary, yoyDelta });
  }
  return {
    points,
    undated: undatedRows?.length ? stageSummary(undatedRows, stage) : null,
  };
}

export function stageJournalTrends(rows: StageRows, picks: ReadonlySet<string>, stage: Stage, limit = 8) {
  const byJournal = new Map<string, StageRows>();
  for (const row of rows) {
    if (picks.size && !picks.has(row.journal))
      continue;
    const bucket = byJournal.get(row.journal);
    if (bucket)
      bucket.push(row);
    else
      byJournal.set(row.journal, [row]);
  }
  const ranked = [...byJournal.entries()]
    .map(([journal, list]) => ({ journal, list, validN: stageSummary(list, stage).n }))
    .sort((a, b) => b.validN - a.validN || b.list.length - a.list.length || compareJournalKey(a.journal, b.journal))
    .slice(0, limit);
  const yearSet = new Set<string>();
  const series = ranked.map(({ journal, list }) => {
    const { points } = stageAnnualTrend(list, stage);
    const validPoints = points.filter(p => p.summary.n > 0 && p.summary.median !== null);
    for (const p of validPoints)
      yearSet.add(p.year);
    return { journal, points: validPoints };
  }).filter(s => s.points.length > 0);
  const years = [...yearSet].sort((a, b) => Number(a) - Number(b));
  return { years, series };
}

export function buildStageExportRows(input: {
  groups: readonly StageGroup[];
  journals: ReadonlyMap<string, string>;
  scope: string;
  axis: string;
  period: string;
  unknownLabel: string;
  stageLabel: (stage: Stage) => string;
}): (string | number | null)[][] {
  const out: (string | number | null)[][] = [];
  for (const { journal, year, group } of input.groups) {
    const name = journal ? (journal === "?" ? input.unknownLabel : input.journals.get(journal) || input.unknownLabel) : input.scope;
    const yearLabel = year === "?" ? input.unknownLabel : year || input.period;
    for (const key of stageKeys) {
      const s = stageSummary(group, key);
      out.push([
        input.axis,
        input.period,
        name,
        yearLabel,
        input.stageLabel(key),
        s.count,
        s.n,
        s.coverage === null ? "" : `${s.coverage.toFixed(1)}%`,
        s.missing.length,
        s.excluded.length,
        s.q1,
        s.median,
        s.q3,
        s.average,
      ]);
    }
  }
  return out;
}

export function stageCsv(records: readonly (string | number | null | undefined)[][]) {
  return records.map(record => record.map((cell) => {
    const value = String(cell ?? "").replace(/\r?\n/g, " ");
    const escaped = /^\s*[=+@-]/.test(value) ? `'${value}` : value;
    return `"${escaped.replaceAll("\"", "\"\"")}"`;
  }).join(",")).join("\r\n");
}
