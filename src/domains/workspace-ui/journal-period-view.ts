import type { PeriodModel } from "../../services/publication-timeline/journal-period";
import type { Stage, StageRows } from "../../services/publication-timeline/stage-analysis";
import { MIN_PERIOD_SAMPLE, missingCycleGroups, periodComparison } from "../../services/publication-timeline/journal-period";
import { stageSummary } from "../../services/publication-timeline/stage-analysis";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { getString } from "../../utils/locale";

type Drill = (rows: StageRows, label: string, stage?: Stage) => void;
export function periodText(key: string, args: Record<string, string | number> = {}) {
  return getString(`journal-period-${key}` as Parameters<typeof getString>[0], { args });
}

function countButton(parent: HTMLElement, label: string, count: number | string, action: () => void) {
  const button = add(parent, "button", "journal-period-link");
  button.type = "button";
  add(button, "span", "", label);
  add(button, "b", "", String(count));
  button.onclick = action;
  return button;
}

function periodTitle(model: PeriodModel) {
  const { cycle } = model;
  if (!cycle.n)
    return periodText("no-acceptance");
  if (cycle.n < MIN_PERIOD_SAMPLE)
    return periodText("limited", { count: cycle.n });
  return periodText("middle", { low: String(cycle.q1), high: String(cycle.q3) });
}

export function renderPeriodBrief(body: HTMLElement, model: PeriodModel, drill: Drill) {
  const { cycle, rows, scope } = model;
  const compared = periodComparison(model);
  const band = add(body, "div", "wide journal-period-brief");
  band.dataset.evidence = cycle.n >= MIN_PERIOD_SAMPLE ? "ready" : "limited";
  const text = add(band, "div", "journal-period-reading");
  const heading = add(text, "strong", "");
  const note = add(text, "div", "muted");
  const links = add(band, "div", "journal-period-links");
  const axis = t(scope.published ? "axisPublished" : "axisReceived");
  if (compared) {
    const { focus, reference, delta, peers } = compared;
    const referenceLabel = peers ? periodText("peers") : periodText("year", { year: reference.year });
    const focusLabel = peers ? t("scopeJournal") : periodText("year", { year: focus.year });
    heading.textContent = periodText("contrast", {
      year: focus.year,
      reference: referenceLabel,
      delta: `${delta > 0 ? "+" : ""}${delta}`,
    });
    note.textContent = `${axis} · ${t("bias")}`;
    for (const [label, group] of [[focusLabel, focus], [referenceLabel, reference]] as const) {
      const key = `${peers ? `${group.year} · ` : ""}${label} · ${t("cycle")}`;
      const trigger = countButton(links, `${label} · ${group.median} ${t("unit")}`, `n=${group.valid.length}/${group.total}`, () => drill(group.valid, key));
      trigger.title = `${key} · ${t("sampleRatio")}`;
    }
    return;
  }
  heading.textContent = periodTitle(model);
  note.textContent = `${axis} · ${cycle.n < MIN_PERIOD_SAMPLE ? periodText("thin-note") : t("bias")}`;
  if (cycle.n)
    countButton(links, t("filterValid"), cycle.n, () => drill(rows.filter(r => r.span !== null), t("cycle")));
  const online = model.stages.find(([key]) => key === "toOnline")?.[1];
  if (!cycle.n && online?.n)
    countButton(links, `${t("toOnline")} · ${online.median} ${t("unit")}`, online.n, () => drill(stageSummary(rows, "toOnline").valid, t("toOnline"), "toOnline"));
  if (model.missing)
    countButton(links, t("missingDates"), model.missing, () => drill(rows.filter(r => r.span === null && !r.invalid && r.reason !== "invalid-date"), t("missingDates")));
  if (model.invalid)
    countButton(links, t("excluded"), model.invalid, () => drill(rows.filter(r => r.invalid || r.reason === "invalid-date"), t("excluded")));
}

export function renderMissingBreakdown(parent: HTMLElement, rows: StageRows, drill: Drill) {
  const groups = missingCycleGroups(rows);
  const links = add(parent, "div", "journal-period-links journal-period-missing");
  for (const key of ["received", "accepted", "both"] as const) {
    const group = groups[key];
    if (group.length) {
      const label = periodText(`missing-${key}`);
      countButton(links, label, group.length, () => drill(group, label));
    }
  }
}

export function renderPeriodStages(parent: HTMLElement, model: PeriodModel, drill: Drill, days: (n: number | null) => string) {
  const stages = [["cycle", model.cycle], ...model.stages] as const;
  const max = Math.max(1, ...stages.map(([, s]) => s.q3 ?? 0));
  add(parent, "p", "journal-period-caption", periodText("interval-note"));
  for (const [stage, stat] of stages) {
    const row = add(parent, "button", `line journal-period-stage${stage === "cycle" ? " is-lead" : ""}`);
    row.type = "button";
    row.dataset.stage = stage;
    const ratio = `${stat.n}/${model.rows.length}`;
    const label = t(stage);
    add(row, "span", "journal-period-stage-label", label);
    const track = add(row, "span", "journal-period-track");
    track.setAttribute("aria-hidden", "true");
    if (stat.median !== null && stat.q1 !== null && stat.q3 !== null) {
      const interval = add(track, "span", "journal-period-iqr");
      interval.style.left = `${100 * stat.q1 / max}%`;
      interval.style.width = `${100 * (stat.q3 - stat.q1) / max}%`;
      add(track, "span", "journal-period-dot").style.left = `${100 * stat.median / max}%`;
      row.title = `${label} · P25–P75 ${stat.q1}–${stat.q3} ${t("unit")} · ${t("sampleRatio")} ${ratio}`;
    }
    else {
      row.dataset.empty = "true";
      row.title = `${label} · ${periodText("inspect-gaps")}`;
    }
    const value = add(row, "strong", "", days(stat.median));
    const count = add(value, "span", "n-meta", `${ratio}${stat.n > 0 && stat.n < MIN_PERIOD_SAMPLE ? "*" : ""}`);
    count.title = t("sampleRatio");
    row.setAttribute("aria-label", `${row.title} · ${days(stat.median)}`);
    row.onclick = () => {
      const group = stageSummary(model.rows, stage);
      drill(group.n ? group.valid : [...group.missing, ...group.excluded], `${label} · ${group.n ? t("filterValid") : periodText("inspect-gaps")}`, stage);
    };
  }
}
