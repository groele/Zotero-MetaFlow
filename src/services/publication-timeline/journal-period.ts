import type { dashboardData } from "./dashboard-data";
import type { Stage, StageRows } from "./stage-analysis";
import { MIN_PERIOD_SAMPLE, summarize } from "./dashboard-data";
import { diffCalendarDays } from "./dates";
import { resolveEndpoints, stageSummary } from "./stage-analysis";

export type PeriodModel = ReturnType<typeof dashboardData>;
export { MIN_PERIOD_SAMPLE } from "./dashboard-data";

function cohort(year: string, records: StageRows) {
  const valid = records.filter(row => row.span !== null);
  return { year, total: records.length, valid, median: summarize(valid.map(row => row.span)).median };
}

/** Compare one observed year with its peers, or two adjacent years within the active filter. */
export function periodComparison(model: PeriodModel) {
  const { rows, scope, period, publisherByJournal } = model;
  if (model.cycle.n < MIN_PERIOD_SAMPLE || scope.journal === "?")
    return null;
  let year = "";
  for (const row of rows) {
    if (row.year !== "?" && row.year > year)
      year = row.year;
  }
  if (!year)
    return null;
  const focus = cohort(year, rows.filter(r => r.year === year));
  if (focus.median === null || focus.valid.length < MIN_PERIOD_SAMPLE)
    return null;
  const peers = Boolean(scope.journal);
  const otherYear = peers ? year : String(Number(year) - 1);
  const reference = cohort(otherYear, peers
    ? period.filter(r => r.year === year && r.journal !== "?" && r.journal !== scope.journal && publisherByJournal.get(r.journal) !== scope.journal)
    : rows.filter(r => r.year === otherYear));
  if (reference.median === null || reference.valid.length < MIN_PERIOD_SAMPLE)
    return null;
  return { focus, reference, peers, delta: Math.round((focus.median - reference.median) * 10) / 10 };
}

export function missingCycleGroups(rows: StageRows) {
  const groups = { received: [] as StageRows, accepted: [] as StageRows, both: [] as StageRows };
  for (const row of rows) {
    if (row.invalid || row.reason === "invalid-date" || row.span !== null)
      continue;
    const key = row.view.received?.date ? "accepted" : row.view.accepted?.date ? "received" : "both";
    groups[key].push(row);
  }
  return groups;
}

/** An audit opened from a stage must sort, count and label the same interval. */
export function stageAuditRows(rows: readonly StageRows[number][], stage: Stage) {
  if (stage === "cycle") {
    return rows.some(row => row.reason === "invalid-date")
      ? rows.map(row => row.reason === "invalid-date" ? { ...row, invalid: true } : row)
      : rows;
  }
  const summary = stageSummary([...rows], stage);
  const excluded = new Set(summary.excluded);
  const valid = new Set(summary.valid);
  return rows.map(row => ({
    ...row,
    invalid: excluded.has(row),
    reason: !row.invalid && excluded.has(row) ? "invalid-date" : row.reason,
    span: valid.has(row) ? diffCalendarDays(...resolveEndpoints(row, stage)) : null,
  }));
}
