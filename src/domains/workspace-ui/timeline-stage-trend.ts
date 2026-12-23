import type { Stage, StageRows, StageTrendPoint } from "../../services/publication-timeline/stage-analysis";
import { stageAnnualTrend, stageJournalTrends } from "../../services/publication-timeline/stage-analysis";
import { add, button, t } from "../../services/publication-timeline/timeline-view";
import { svgEl } from "./timeline-dashboard-charts";
import { buildTrendLayout, computeNiceScale } from "./trend-layout";

const SERIES_COLORS = ["#2f6fed", "#0ea598", "#8b5cf6", "#f59e0b", "#ec4899", "#06b6d4", "#10b981", "#f97316"];

function bindPoint(dot: Element, onOpen: () => void) {
  dot.addEventListener("click", onOpen);
  dot.addEventListener("keydown", (e: Event) => {
    if ((e as KeyboardEvent).key === "Enter" || (e as KeyboardEvent).key === " ") {
      e.preventDefault();
      onOpen();
    }
  });
}

function formatPointTip(prefix: string, p: StageTrendPoint) {
  const s = p.summary;
  const base = `${prefix} · ${p.year} · P25 ${s.p25 ?? "—"} / P50 ${s.p50 ?? "—"} / P75 ${s.p75 ?? "—"} ${t("unit")} · n=${s.n}/${s.count}${s.smallSample ? "*" : ""}`;
  if (p.yoyDelta === null)
    return base;
  return `${base} · ${t("annualChange")} ${p.yoyDelta > 0 ? "+" : ""}${p.yoyDelta} ${t("unit")}`;
}

interface StageSeries {
  label: string;
  points: StageTrendPoint[];
  color: string;
}

function renderPlot(
  parent: HTMLElement,
  stage: Stage,
  series: StageSeries[],
  compare: boolean,
  drill: (rows: StageRows, label: string) => void,
) {
  const points = series.flatMap(s => s.points);
  const byYear = new Map(points.map(p => [p.year, p]));
  const layout = buildTrendLayout([...byYear.values()].map(({ year, summary }) => ({
    name: year,
    median: summary.median,
    n: summary.n,
    total: summary.count,
  })));
  if (layout.yearSlots.length < 2)
    return;

  const doc = parent.ownerDocument!;
  const box = add(parent, "div", "stage-trend-box");
  const head = add(box, "div", "stage-trend-head");
  const first = layout.yearSlots[0].year;
  const last = layout.yearSlots.at(-1)!.year;
  const title = add(head, "strong", "", `${t(stage)} · ${t("trend")}`);
  add(title, "span", "stage-range", `${first}–${last}`);
  const key = add(head, "div", "stage-key");
  add(key, "span", "stage-key-dot", `P50 (${t("unit")})`);
  if (!compare)
    add(key, "span", "stage-key-bar", "P25–P75");
  const gaps = layout.slots.filter(s => s.kind === "gap");
  let compact = true;
  const toggle = gaps.length
    ? button(key, "stageCompact", () => {
        compact = !compact;
        draw();
      })
    : null;
  toggle?.classList.add("stage-compact");
  const frame = add(box, "div", "stage-frame");
  const axis = add(frame, "div", "stage-axis");
  const viewport = add(frame, "div", "stage-viewport");
  const plot = add(viewport, "div", "stage-plot");
  const top = Math.max(...points.map(p => (compare ? p.summary.p50 : p.summary.p75) ?? 0));
  const scale = [4, 5, 6].map(n => computeNiceScale(top, n)).sort((a, b) => a.max - b.max)[0];
  const y = (value: number) => 172 - (142 * value) / scale.max;
  for (const v of scale.ticks)
    add(axis, "span", "", String(v)).style.top = `${y(v)}px`;
  const foot = add(box, "div", "stage-foot");
  if (!compare)
    add(foot, "span", "", t("stageSampleHint"));
  const gapNote = gaps.length ? add(foot, "span", "stage-gap-note") : null;
  if (compare) {
    const legend = add(box, "div", "legend-row");
    for (const s of series)
      add(legend, "span", "legend-key", `● ${s.label}`).style.color = s.color;
  }

  function draw() {
    plot.replaceChildren();
    toggle?.setAttribute("aria-pressed", String(compact));
    if (gapNote)
      gapNote.textContent = `${compact ? t("gapCollapsed") : t("yearGap")} · ${layout.collapsedYears} ${t("yearUnit")}`;
    const yearWidth = compare ? 52 : Math.max(58, ...points.map(p => sampleText(p).length * 7 + 12));
    const widths = layout.slots.map(slot => slot.kind === "year" ? yearWidth : compact ? (slot.count > 1 ? 84 : 54) : slot.count * yearWidth);
    const width = widths.reduce((sum, n) => sum + n, 0);
    plot.style.minWidth = `${width}px`;
    const pct = (n: number) => `${100 * n / width}%`;
    const positions = new Map<string, string>();
    const svg = svgEl(doc, "svg", {
      "width": "100%",
      "height": 182,
      "class": "stage-trend-svg",
      "role": "group",
      "aria-label": `${t(stage)} ${t("trend")}`,
    });
    plot.append(svg);
    for (const v of scale.ticks) {
      svg.append(svgEl(doc, "line", {
        "x1": 0,
        "x2": "100%",
        "y1": y(v),
        "y2": y(v),
        "stroke": "var(--rule-strong)",
        "stroke-dasharray": v ? "3 4" : "",
      }));
    }
    let cursor = 0;
    layout.slots.forEach((slot, index) => {
      const span = widths[index];
      const center = pct(cursor + span / 2);
      if (slot.kind === "gap") {
        const gap = add(plot, "div", "stage-break");
        gap.style.left = pct(cursor);
        gap.style.width = pct(span);
        const range = slot.count === 1 ? String(slot.startYear) : `${slot.startYear}–${slot.endYear}`;
        gap.title = `${range} · ${t("yearGap")}`;
        add(gap, "span", "", compact && slot.count > 1 ? "//" : "–");
        const tick = add(plot, "div", "stage-tick stage-gap", range);
        tick.style.left = center;
        add(tick, "small", "", `${slot.count} ${t("yearUnit")}`);
      }
      else {
        const year = slot.datum.name;
        positions.set(year, center);
        const tick = add(plot, "div", "stage-tick", year);
        tick.style.left = center;
        if (!compare) {
          const p = byYear.get(year)!;
          add(tick, "small", "", sampleText(p));
          add(plot, "div", "stage-value", String(p.summary.p50)).style.cssText = `left:${center};top:${y(p.summary.p75!) - 24}px`;
        }
      }
      cursor += span;
    });

    for (const { points, color } of series) {
      points.forEach((p, i) => {
        const prev = points[i - 1];
        const px = positions.get(p.year)!;
        if (prev && Number(p.year) === Number(prev.year) + 1) {
          svg.append(svgEl(doc, "line", {
            "x1": positions.get(prev.year)!,
            "y1": y(prev.summary.p50!),
            "x2": px,
            "y2": y(p.summary.p50!),
            "stroke": color,
            "stroke-width": 2,
          }));
        }
        if (!compare && p.summary.q1 !== null && p.summary.q3 !== null) {
          svg.append(svgEl(doc, "line", {
            "x1": px,
            "x2": px,
            "y1": y(p.summary.q3),
            "y2": y(p.summary.q1),
            "stroke": color,
            "stroke-width": 8,
            "stroke-linecap": "round",
            "opacity": 0.26,
          }));
        }
      });
    }
    for (const { points, color, label } of series) {
      for (const p of points) {
        const tip = formatPointTip(label, p);
        const dot = svgEl(doc, "circle", {
          "cx": positions.get(p.year)!,
          "cy": y(p.summary.p50!),
          "r": 5.5,
          "fill": color,
          "stroke": "var(--paper)",
          "stroke-width": 2,
          "tabindex": 0,
          "role": "button",
          "aria-label": tip,
        });
        const title = svgEl(doc, "title", {});
        title.textContent = tip;
        dot.append(title);
        svg.append(dot);
        bindPoint(dot, () => drill(p.summary.valid, `${label} · ${p.year} · ${t(stage)} · ${t("stageValid")}`));
      }
    }
    viewport.scrollLeft = 0;
  }
  draw();
}

function sampleText(p: StageTrendPoint) {
  return `${p.summary.n}/${p.summary.count}${p.summary.smallSample ? "*" : ""}`;
}

export function renderStageAnnualChart(
  parent: HTMLElement,
  rows: StageRows,
  stage: Stage,
  scope: string,
  drill: (rows: StageRows, label: string) => void,
) {
  const points = stageAnnualTrend(rows, stage).points.filter(p => p.summary.n > 0 && p.summary.median !== null);
  renderPlot(parent, stage, [{ label: scope, points, color: "var(--accent)" }], false, drill);
}

export function renderMultiJournalStageTrend(
  parent: HTMLElement,
  rows: StageRows,
  picks: ReadonlySet<string>,
  journals: ReadonlyMap<string, string>,
  stage: Stage,
  drill: (rows: StageRows, label: string) => void,
) {
  const { series } = stageJournalTrends(rows, picks, stage, 8);
  renderPlot(parent, stage, series.map((s, i) => ({
    label: s.journal === "?" ? t("unknown") : journals.get(s.journal) || t("unknown"),
    points: s.points,
    color: SERIES_COLORS[i % SERIES_COLORS.length],
  })), true, drill);
}
