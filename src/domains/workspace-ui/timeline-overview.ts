import type { dashboardData } from "../../services/publication-timeline/dashboard-data";
import type { Stage } from "../../services/publication-timeline/stage-analysis";
import type { Rows } from "./submission-patterns";
import type { AuditFilter } from "./timeline-dashboard-records";
import { addDaysISO, computeForecast } from "../../services/publication-timeline/dashboard-data";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { periodText, renderMissingBreakdown, renderPeriodBrief, renderPeriodStages } from "./journal-period-view";
import { submissionBars } from "./submission-patterns";
import { icon, renderBoxPlot, renderHistogram, renderRevisionAndSources } from "./timeline-dashboard-charts";

interface OverviewOptions {
  model: ReturnType<typeof dashboardData>;
  body: HTMLElement;
  card: (key: string, wide?: boolean, note?: string) => HTMLElement;
  drill: (rows: Rows, label: string, stage?: Stage) => void;
  days: (n: number | null) => string;
  fmt: (n: number | null) => string;
  forecastDate: string;
  setForecast: (date: string) => void;
  audit: (target: AuditFilter) => void;
}

export function renderOverview({ model, body, card, drill, days, fmt, forecastDate, setForecast, audit }: OverviewOptions) {
  const { rows, cycle } = model;
  const doc = body.ownerDocument!;
  const kpi = add(body, "div", "wide kpi");
  const covPct = rows.length ? Math.round((1000 * cycle.n) / rows.length) / 10 : null;
  const metrics: ReadonlyArray<[string, string, string]> = [
    ["cycleMedian", days(cycle.median), cycle.q1 !== null && cycle.q3 !== null ? `Q1–Q3 ${fmt(cycle.q1)}–${fmt(cycle.q3)} ${t("unit")}` : ""],
    ["average", days(cycle.average), cycle.min !== null && cycle.max !== null ? `${t("range")} ${fmt(cycle.min)}–${fmt(cycle.max)} ${t("unit")}` : ""],
    ["sampleRatio", String(cycle.n), periodText("denominator")],
    ["coverage", covPct !== null ? `${covPct}%` : "—", ""],
  ];
  for (const [key, value, sub] of metrics) {
    const block = add(kpi, "div", "metric");
    add(block, "span", "muted", t(key));
    const val = add(block, "div", "metric-val");
    add(val, "b", "", value);
    if (key === "sampleRatio") {
      add(val, "span", "muted", " / ");
      add(val, "b", "denominator", String(rows.length));
    }
    if (key === "coverage" && covPct !== null)
      add(add(block, "div", "kpi-bar"), "div", "kpi-bar-fill").style.width = `${Math.min(100, covPct)}%`;
    else if (sub)
      add(block, "span", "metric-sub", sub);
  }
  renderPeriodBrief(kpi, model, drill);
  const stageMap = new Map(model.stages);
  const parsedForecast = /^(\d{4})-(\d{2})-(\d{2})$/.exec(forecastDate);
  const candidateDate = parsedForecast
    ? new Date(Number(parsedForecast[1]), Number(parsedForecast[2]) - 1, Number(parsedForecast[3]))
    : null;
  const baseDate = candidateDate
    && Number.isFinite(+candidateDate)
    && candidateDate.getFullYear() === Number(parsedForecast![1])
    && candidateDate.getMonth() === Number(parsedForecast![2]) - 1
    && candidateDate.getDate() === Number(parsedForecast![3])
    ? candidateDate
    : new Date();
  const forecast = computeForecast(cycle, stageMap.get("first") ?? null, stageMap.get("total") ?? null, baseDate);
  if (forecast) {
    const fc = add(body, "div", "wide forecast-bar");
    const fcTitle = add(fc, "div", "forecast-title");
    fcTitle.append(icon(doc, "M3 4.5h10v9H3zM5.5 2.5v3M10.5 2.5v3M3 7.5h10"), doc.createTextNode(periodText("forecast")));
    const fcInput = add(fcTitle, "input", "forecast-date");
    fcInput.type = "date";
    fcInput.setAttribute("aria-label", periodText("forecast-date"));
    fcInput.value = forecastDate || addDaysISO(new Date(), 0);
    fcInput.onchange = () => {
      setForecast(fcInput.value);
    };
    for (const [k, v, n] of [
      ["forecastFirst", forecast.firstRevision, stageMap.get("first")?.n],
      ["forecastAccept", forecast.acceptedFast && forecast.acceptedSlow ? `${forecast.acceptedFast} ~ ${forecast.acceptedSlow}` : forecast.acceptedMedian, cycle.n],
      ["forecastPub", forecast.published, stageMap.get("total")?.n],
    ] as const) {
      if (!v)
        continue;
      const item = add(fc, "div", "fc-item");
      add(item, "span", "", `${t(k)} · n=${n}`);
      add(item, "strong", "", v);
    }
  }
  const stagesCard = card("stageSummary", false, t("medianN"));
  stagesCard.classList.add("stages");
  renderPeriodStages(stagesCard, model, drill, days);
  const distribution = card("distribution", false, `${t("cycle")} · n=${cycle.n}/${rows.length}`);
  distribution.classList.add("distribution");
  if (cycle.n)
    renderHistogram(distribution, model.distribution);
  else
    add(distribution, "p", "journal-period-empty", periodText("no-distribution"));
  if (cycle.n > 1)
    renderBoxPlot(distribution, cycle);
  body.querySelectorAll<HTMLElement>(".hist-col").forEach((el: HTMLElement, i: number) => {
    const bin = model.distribution[i];
    if (!bin.count)
      return;
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", el.title);
    el.onclick = () =>
      drill(
        rows.filter(r => r.span !== null && r.span >= bin.low && r.span < bin.high),
        `${bin.label} ${t("unit")}`,
      );
    el.onkeydown = (e: Event) => {
      if (["Enter", " "].includes((e as KeyboardEvent).key)) {
        e.preventDefault();
        el.click();
      }
    };
  });
  const { dated, omitted } = model.calendar;
  const timeCard = card("calendar", true, `${t("dated")} ${dated} · ${t("omitted")} ${omitted}`);
  timeCard.classList.add("submission-block");
  submissionBars(timeCard, rows, drill);
  const qualityCard = card("quality");

  if (rows.length) {
    const comp = add(qualityCard, "div", "comp-bar");
    if (cycle.n)
      add(comp, "div", "comp-ok").style.width = `${(cycle.n / rows.length) * 100}%`;
    if (model.missing)
      add(comp, "div", "comp-warn").style.width = `${(model.missing / rows.length) * 100}%`;
    if (model.invalid)
      add(comp, "div", "comp-bad").style.width = `${(model.invalid / rows.length) * 100}%`;
  }
  const qGrid = add(qualityCard, "div", "quality-grid");
  const qItems: ReadonlyArray<[string, number, string, AuditFilter]> = [
    ["filterValid", cycle.n, "ok", "valid"],
    ["manualCount", model.manual, model.manual ? "accent" : "", "manual"],
    ["missingDates", model.missing, model.missing ? "warn" : "", "missing"],
    ["excluded", model.invalid, model.invalid ? "bad" : "", "invalid"],
  ];
  for (const [labelKey, value, tone, target] of qItems) {
    const tile = add(qGrid, "button", "q-tile");
    tile.type = "button";
    tile.disabled = !value;
    const left = add(tile, "span", "q-label");
    add(left, "span", tone ? `q-dot ${tone}` : "q-dot");
    left.append(t(labelKey));
    const qVal = add(tile, "span", "q-val");
    add(qVal, "strong", "", String(value));
    if (rows.length && value > 0)
      add(qVal, "span", "q-pct", `${Math.round((value / rows.length) * 100)}%`);
    tile.onclick = () => {
      audit(target);
    };
  }
  if (model.missing)
    renderMissingBreakdown(qualityCard, rows, drill);
  const revCard = card("revisions", false, `n=${model.revisionRounds.reduce((n, group) => n + group.count, 0)}/${rows.length}`);
  add(revCard, "p", "journal-period-caption", periodText("revision-note"));
  renderRevisionAndSources(revCard, model.revisionRounds, model.sources, (rounds) => {
    const matched = rows.filter(r => !r.invalid && (rounds === "3+" ? r.view.revisions.length >= 3 : r.view.revisions.length === (rounds === "unknown" ? 0 : Number(rounds))));
    if (matched.length)
      drill(matched, rounds === "unknown" ? t("noRevisionRecord") : `${rounds} ${t("roundUnit")}`);
  }, source => drill(rows.filter(r => r.source === source), t(source)));
}
