import type { Stage, StageRows, StageTrendPoint } from "../../services/publication-timeline/stage-analysis";
import { stageAnnualTrend, stageJournalTrends } from "../../services/publication-timeline/stage-analysis";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { svgEl } from "./timeline-dashboard-charts";

const SERIES_COLORS = ["#2f6fed", "#0ea598", "#8b5cf6", "#f59e0b", "#ec4899", "#06b6d4", "#10b981", "#f97316"];

function addSvgText(svg: Element, doc: Document, x: number, y: number, text: string, anchor = "middle", size = 11) {
  const el = svgEl(doc, "text", { "x": x, "y": y, "fill": "var(--muted)", "text-anchor": anchor, "font-size": size });
  el.textContent = text;
  svg.append(el);
}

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

export function renderStageAnnualChart(
  parent: HTMLElement,
  rows: StageRows,
  stage: Stage,
  scope: string,
  drill: (rows: StageRows, label: string) => void,
) {
  const { points } = stageAnnualTrend(rows, stage);
  const valid = points.filter(p => p.summary.n > 0 && p.summary.median !== null);
  if (valid.length < 2)
    return;
  const doc = parent.ownerDocument!;
  const box = add(parent, "div", "stage-trend-box");
  const head = add(box, "div", "stage-trend-head");
  add(head, "strong", "", `${t(stage)} · ${t("trend")}`);
  add(head, "span", "muted", `P25–P75 · P50 (${t("unit")})`);
  const maxVal = Math.max(1, ...valid.map(p => p.summary.q3 ?? p.summary.median ?? 0));
  const minY = Number(valid[0].year);
  const maxY = Number(valid.at(-1)!.year);
  const x = (yr: number) => 52 + (570 * (yr - minY)) / Math.max(1, maxY - minY);
  const y = (val: number) => 152 - (124 * val) / maxVal;
  const svg = svgEl(doc, "svg", { "viewBox": "0 0 660 192", "width": "100%", "class": "stage-trend-svg", "role": "img", "aria-label": `${t(stage)} ${t("trend")}` });
  box.append(svg);

  for (let i = 0; i <= 3; i++) {
    const v = (i * maxVal) / 3;
    const py = y(v);
    svg.append(svgEl(doc, "line", { "x1": 46, "x2": 632, "y1": py, "y2": py, "stroke": "currentColor", "opacity": 0.14, "stroke-dasharray": i ? "3 4" : "" }));
    addSvgText(svg, doc, 40, py + 3.5, String(Math.round(v)), "end", 10.5);
  }

  for (let i = 1; i < valid.length; i++) {
    const prev = valid[i - 1];
    const curr = valid[i];
    const consecutive = Number(curr.year) === Number(prev.year) + 1;
    svg.append(svgEl(doc, "line", {
      "x1": x(Number(prev.year)),
      "y1": y(prev.summary.median!),
      "x2": x(Number(curr.year)),
      "y2": y(curr.summary.median!),
      "stroke": "var(--accent)",
      "stroke-width": consecutive ? 2.2 : 1.5,
      "stroke-dasharray": consecutive ? "" : "4 4",
      "opacity": consecutive ? 0.95 : 0.45,
      "stroke-linecap": "round",
    }));
  }

  const step = Math.max(1, Math.ceil(valid.length / 9));
  valid.forEach((p, idx) => {
    const px = x(Number(p.year));
    const py = y(p.summary.median!);
    if (p.summary.q1 !== null && p.summary.q3 !== null) {
      svg.append(svgEl(doc, "line", {
        "x1": px,
        "x2": px,
        "y1": y(p.summary.q3),
        "y2": y(p.summary.q1),
        "stroke": "var(--accent)",
        "stroke-width": 6,
        "stroke-linecap": "round",
        "opacity": 0.26,
      }));
    }
    const dot = svgEl(doc, "circle", {
      "cx": px,
      "cy": py,
      "r": 5,
      "fill": "var(--accent)",
      "stroke": "var(--paper)",
      "stroke-width": 1.8,
      "tabindex": 0,
      "role": "button",
    });
    const tip = formatPointTip(scope, p);
    const title = svgEl(doc, "title", {});
    title.textContent = tip;
    dot.append(title);
    dot.setAttribute("aria-label", tip);
    svg.append(dot);
    bindPoint(dot, () => drill(p.summary.valid, `${scope} · ${p.year} · ${t(stage)} · ${t("stageValid")}`));
    if (idx % step === 0 || idx === valid.length - 1) {
      addSvgText(svg, doc, px, 171, p.year, "middle", 10.5);
      addSvgText(svg, doc, px, 184, `${p.summary.n}/${p.summary.count}${p.summary.smallSample ? "*" : ""}`, "middle", 9.5);
    }
  });
}

export function renderMultiJournalStageTrend(
  parent: HTMLElement,
  rows: StageRows,
  picks: ReadonlySet<string>,
  journals: ReadonlyMap<string, string>,
  stage: Stage,
  drill: (rows: StageRows, label: string) => void,
) {
  const { years, series } = stageJournalTrends(rows, picks, stage, 8);
  if (years.length < 2 || !series.length)
    return;
  const doc = parent.ownerDocument!;
  const box = add(parent, "div", "stage-trend-box");
  const head = add(box, "div", "stage-trend-head");
  add(head, "strong", "", `${t(stage)} · ${t("trend")}`);
  add(head, "span", "muted", `P50 (${t("unit")})`);
  const allPts = series.flatMap(s => s.points);
  const maxVal = Math.max(1, ...allPts.map(p => p.summary.median ?? 0));
  const minY = Number(years[0]);
  const maxY = Number(years.at(-1)!);
  const x = (yr: number) => 52 + (570 * (yr - minY)) / Math.max(1, maxY - minY);
  const y = (val: number) => 152 - (124 * val) / maxVal;
  const svg = svgEl(doc, "svg", { "viewBox": "0 0 660 184", "width": "100%", "class": "stage-trend-svg", "role": "img", "aria-label": `${t(stage)} ${t("trend")}` });
  box.append(svg);

  for (let i = 0; i <= 3; i++) {
    const v = (i * maxVal) / 3;
    const py = y(v);
    svg.append(svgEl(doc, "line", { "x1": 46, "x2": 632, "y1": py, "y2": py, "stroke": "currentColor", "opacity": 0.14, "stroke-dasharray": i ? "3 4" : "" }));
    addSvgText(svg, doc, 40, py + 3.5, String(Math.round(v)), "end", 10.5);
  }
  const step = Math.max(1, Math.ceil(years.length / 9));
  years.forEach((yr, idx) => {
    if (idx % step === 0 || idx === years.length - 1)
      addSvgText(svg, doc, x(Number(yr)), 173, yr, "middle", 10.5);
  });

  const legend = add(box, "div", "legend-row");
  series.forEach((s, idx) => {
    const color = SERIES_COLORS[idx % SERIES_COLORS.length];
    const label = s.journal === "?" ? t("unknown") : journals.get(s.journal) || t("unknown");
    s.points.forEach((p, j) => {
      const prev = s.points[j - 1];
      if (prev && Number(p.year) === Number(prev.year) + 1) {
        svg.append(svgEl(doc, "line", {
          "x1": x(Number(prev.year)),
          "y1": y(prev.summary.median!),
          "x2": x(Number(p.year)),
          "y2": y(p.summary.median!),
          "stroke": color,
          "stroke-width": 2,
          "stroke-linecap": "round",
        }));
      }
      const dot = svgEl(doc, "circle", {
        "cx": x(Number(p.year)),
        "cy": y(p.summary.median!),
        "r": 4.8,
        "fill": color,
        "stroke": "var(--paper)",
        "stroke-width": 1.6,
        "tabindex": 0,
        "role": "button",
      });
      const tip = formatPointTip(label, p);
      const title = svgEl(doc, "title", {});
      title.textContent = tip;
      dot.append(title);
      dot.setAttribute("aria-label", tip);
      svg.append(dot);
      bindPoint(dot, () => drill(p.summary.valid, `${label} · ${p.year} · ${t(stage)} · ${t("stageValid")}`));
    });
    add(legend, "span", "legend-key", `● ${label}`).style.color = color;
  });
}
