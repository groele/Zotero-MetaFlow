import type { TrendDatum } from "./trend-layout";
import { MIN_PERIOD_SAMPLE } from "../../services/publication-timeline/dashboard-data";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { svgEl } from "./timeline-dashboard-charts";
import { buildTrendLayout } from "./trend-layout";

export function renderTrendChart(
  doc: Document,
  parent: HTMLElement,
  trends: readonly TrendDatum[],
  isActive: (year: string) => boolean,
  onSelect: (year: string) => void,
) {
  const layout = buildTrendLayout(trends);
  if (layout.yearSlots.length < 2)
    return;
  const { scale, slots, connectors, minWidthPx, collapsedYears, missingItems } = layout;
  const scroll = add(parent, "div", "year-scroll");
  const plot = add(scroll, "div", "year-plot");
  plot.style.minWidth = `${minWidthPx}px`;
  const plane = add(plot, "div", "year-plane");
  for (let i = 0; i < scale.ticks.length; i++) {
    const rule = add(plane, "div", "year-rule");
    rule.style.top = `${(100 * i) / (scale.ticks.length - 1)}%`;
    add(rule, "span", "", String(scale.ticks[i]));
  }
  const svg = svgEl(doc, "svg", { "width": "100%", "height": "100%", "viewBox": "0 0 1000 1000", "preserveAspectRatio": "none", "aria-hidden": "true" });
  const defs = svgEl(doc, "defs", {});
  const grad = svgEl(doc, "linearGradient", { id: "mf-trend-fill", x1: "0", y1: "0", x2: "0", y2: "1" });
  grad.append(
    svgEl(doc, "stop", { "offset": "0%", "stop-color": "var(--accent)", "stop-opacity": "0.18" }),
    svgEl(doc, "stop", { "offset": "100%", "stop-color": "var(--accent)", "stop-opacity": "0.01" }),
  );
  defs.append(grad);
  svg.append(defs);
  plane.append(svg);

  const xNum = (ratio: number) => 1000 * ratio;
  const yNum = (days: number) => 1000 * (1 - days / scale.max);
  const xPct = (ratio: number) => `${100 * ratio}%`;
  const yPct = (days: number) => `${100 * (1 - days / scale.max)}%`;

  for (const conn of connectors) {
    const x1 = xNum(conn.from.centerRatio);
    const y1 = yNum(conn.from.datum.median!);
    const x2 = xNum(conn.to.centerRatio);
    const y2 = yNum(conn.to.datum.median!);
    if (conn.kind === "solid") {
      svg.append(svgEl(doc, "polygon", {
        points: `${x1},${y1} ${x2},${y2} ${x2},1000 ${x1},1000`,
        fill: "url(#mf-trend-fill)",
      }));
      svg.append(svgEl(doc, "line", {
        x1,
        y1,
        x2,
        y2,
        "stroke": "var(--accent)",
        "stroke-width": 2.4,
        "stroke-linecap": "round",
        "vector-effect": "non-scaling-stroke",
      }));
    }
    else {
      svg.append(svgEl(doc, "line", {
        x1,
        y1,
        x2,
        y2,
        "stroke": "var(--accent)",
        "stroke-width": 1.6,
        "stroke-dasharray": "5 5",
        "stroke-linecap": "round",
        "opacity": "0.42",
        "vector-effect": "non-scaling-stroke",
      }));
    }
  }

  const byYear = new Map(layout.yearSlots.map(s => [s.year, s.datum]));
  for (const slot of slots) {
    if (slot.kind === "gap") {
      const rangeLabel = slot.startYear === slot.endYear ? String(slot.startYear) : `${slot.startYear}–${slot.endYear}`;
      const gap = add(plane, "div", "year-gap");
      gap.style.left = xPct(slot.startRatio);
      gap.style.width = `${100 * (slot.endRatio - slot.startRatio)}%`;
      gap.title = `${rangeLabel} · ${slot.count} ${t("yearUnit")} ${t("yearGap")}`;
      add(gap, "span", "year-gap-break", "//");
      const gapTick = add(plane, "div", "year-tick year-gap-tick");
      gapTick.style.left = xPct(slot.centerRatio);
      gapTick.title = gap.title;
      add(gapTick, "span", "", rangeLabel);
      add(gapTick, "small", "", `${slot.count} ${t("yearUnit")}`);
      continue;
    }

    const g = slot.datum;
    const prev = byYear.get(slot.year - 1);
    const tick = add(plane, "div", "year-tick has-year");
    tick.style.left = xPct(slot.centerRatio);
    add(tick, "span", "", String(slot.year));
    const thin = g.n < MIN_PERIOD_SAMPLE;
    add(tick, "small", "", `${g.n} / ${g.total}${thin ? "*" : ""}`);

    const guide = add(plane, "span", "year-guide");
    guide.style.left = xPct(slot.centerRatio);
    guide.style.top = yPct(g.median!);
    const b = add(plane, "button", "year-point");
    b.style.left = xPct(slot.centerRatio);
    b.style.top = yPct(g.median!);
    b.setAttribute("aria-pressed", String(isActive(g.name)));
    b.title = `${g.name} · ${g.median} ${t("unit")} · ${t("sampleMeta")} ${g.n} / ${g.total}`;
    if (thin)
      b.title += ` · ${t("limited")}`;
    if (!thin && prev && prev.n >= MIN_PERIOD_SAMPLE) {
      const diff = Number((g.median! - prev.median!).toFixed(1));
      const change = `${t("annualChange")} ${diff > 0 ? "+" : ""}${diff} ${t("unit")}`;
      b.title += ` · ${change}`;
      const cls = diff < 0 ? "annual-change is-faster" : diff > 0 ? "annual-change is-slower" : "annual-change";
      const delta = add(tick, "span", cls, `${diff > 0 ? "+" : ""}${diff} ${t("unit")}`);
      delta.title = change;
    }
    b.setAttribute("aria-label", b.title);
    add(b, "strong", "", String(g.median));
    b.onclick = () => onSelect(g.name);
    tick.onclick = b.onclick;
    if (isActive(g.name))
      tick.classList.add("chosen");
  }

  if (missingItems.length || collapsedYears > 0) {
    const foot = add(parent, "div", "year-missing");
    if (collapsedYears > 0)
      add(foot, "span", "year-collapsed-note", `${t("gapCollapsed")} · ${collapsedYears} ${t("yearUnit")}`);
    if (missingItems.length) {
      add(foot, "span", "", t("missingYears"));
      for (const g of missingItems) {
        const b = add(foot, "button", "", `${g.name === "?" ? t("unknown") : g.name} · ${g.n}/${g.total}`);
        b.setAttribute("aria-pressed", String(isActive(g.name)));
        b.onclick = () => onSelect(g.name);
      }
    }
  }
}
