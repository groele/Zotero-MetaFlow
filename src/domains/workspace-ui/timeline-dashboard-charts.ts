import { add, t } from "../../services/publication-timeline/timeline-view";

const SVG_NS = "http://www.w3.org/2000/svg";

export function svgEl(
  doc: Document,
  tag: string,
  attrs: Record<string, string | number>,
): Element {
  const el = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs))
    el.setAttribute(k, String(v));
  return el;
}

export function icon(doc: Document, pathData: string, cls = "btn-icon") {
  const svg = svgEl(doc, "svg", {
    "viewBox": "0 0 16 16",
    "fill": "none",
    "stroke": "currentColor",
    "stroke-width": "1.6",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "class": cls,
  });
  svg.append(svgEl(doc, "path", { d: pathData }));
  return svg;
}

export function renderHistogram(
  parent: HTMLElement,
  bins: readonly { label: string; count: number }[],
) {
  const wrap = add(parent, "div", "hist-chart");
  const peak = Math.max(1, ...bins.map(b => b.count));
  const total = bins.reduce((sum, b) => sum + b.count, 0);
  const grid = add(wrap, "div", "hist-grid");
  for (let i = 0; i < 3; i++)
    add(grid, "div", "hist-grid-line");
  const cols = add(wrap, "div", "hist-cols");
  for (const bin of bins) {
    const isPeak = bin.count > 0 && bin.count === peak;
    const col = add(cols, "div", isPeak ? "hist-col is-peak" : "hist-col");
    const share = total ? Math.round((bin.count / total) * 100) : 0;
    col.title = `${bin.label} ${t("unit")} · ${bin.count} (${share}%)`;
    add(col, "span", "hist-val", bin.count > 0 ? String(bin.count) : "0");
    const barWrap = add(col, "div", "hist-bar-wrap");
    const bar = add(barWrap, "div", bin.count > 0 ? "hist-bar" : "hist-bar is-zero");
    const pct = bin.count > 0 ? Math.max(8, Math.round((bin.count / peak) * 100)) : 3;
    bar.style.height = `${pct}%`;
    add(col, "span", "hist-label", bin.label);
  }
}

export function renderBoxPlot(
  parent: HTMLElement,
  stat: { n: number; min: number | null; q1: number | null; median: number | null; q3: number | null; max: number | null },
) {
  if (!stat.n || stat.min === null || stat.max === null || stat.q1 === null || stat.q3 === null || stat.median === null)
    return;
  const box = add(parent, "div", "boxplot");
  const span = Math.max(1, stat.max - stat.min);
  const pos = (v: number) => Math.max(0, Math.min(100, ((v - stat.min!) / span) * 100));
  const track = add(box, "div", "bp-track");
  add(track, "div", "bp-whisker");
  const iqr = add(track, "div", "bp-iqr");
  const q1p = pos(stat.q1);
  const q3p = pos(stat.q3);
  iqr.style.left = `${q1p}%`;
  iqr.style.width = `${Math.max(2, q3p - q1p)}%`;
  const med = add(track, "div", "bp-median");
  med.style.left = `${pos(stat.median)}%`;
  const ticks = add(box, "div", "bp-ticks");
  add(ticks, "span", "", `Min ${stat.min}`);
  add(ticks, "span", "bp-iqr-text", `Q1 ${stat.q1} · Med ${stat.median} · Q3 ${stat.q3}`);
  add(ticks, "span", "", `Max ${stat.max}`);
}

export function renderStageBreakdown(
  parent: HTMLElement,
  first: number | null,
  last: number | null,
  pub: number | null,
) {
  const parts = [
    { key: "first", val: first ?? 0, cls: "seg-a" },
    { key: "last", val: last ?? 0, cls: "seg-b" },
    { key: "print", val: pub ?? 0, cls: "seg-c" },
  ].filter(p => p.val > 0);
  const sum = parts.reduce((acc, p) => acc + p.val, 0);
  if (!sum)
    return;
  const wrap = add(parent, "div", "stage-seg-wrap");
  const bar = add(wrap, "div", "stage-seg-bar");
  const legend = add(wrap, "div", "stage-seg-legend");
  for (const part of parts) {
    const pct = Math.round((part.val / sum) * 100);
    const seg = add(bar, "div", `stage-seg ${part.cls}`);
    seg.style.width = `${(part.val / sum) * 100}%`;
    seg.title = `${t(part.key)}: ${part.val} ${t("unit")} (${pct}%)`;
    const item = add(legend, "span", "seg-legend-item");
    add(item, "span", `seg-dot ${part.cls}`);
    item.append(`${t(part.key)} ${pct}%`);
  }
}

export function renderTrendChart(
  doc: Document,
  parent: HTMLElement,
  trends: readonly { name: string; median: number | null; n: number; total: number }[],
  isActive: (year: string) => boolean,
  onSelect: (year: string) => void,
) {
  const valid = [...trends]
    .filter(g => g.name !== "?" && g.median !== null)
    .sort((a, b) => a.name.localeCompare(b.name));

  if (valid.length >= 2) {
    const chartWrap = add(parent, "div", "trend-svg-wrap");
    const w = 420;
    const h = 112;
    const padX = 28;
    const padTop = 22;
    const padBot = 24;
    const maxVal = Math.max(1, ...valid.map(g => g.median!));
    const minVal = Math.min(...valid.map(g => g.median!));
    const range = Math.max(1, maxVal - Math.min(0, minVal));
    const svg = svgEl(doc, "svg", {
      viewBox: `0 0 ${w} ${h}`,
      class: "trend-svg",
      preserveAspectRatio: "none",
    });
    const pts = valid.map((g, idx) => {
      const x = padX + (idx / (valid.length - 1)) * (w - padX * 2);
      const y = padTop + (1 - (g.median! / range)) * (h - padTop - padBot);
      return { x, y, g };
    });
    const lineD = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(1)},${h - padBot} L${pts[0].x.toFixed(1)},${h - padBot} Z`;
    svg.append(svgEl(doc, "path", { d: areaD, class: "trend-area" }));
    svg.append(svgEl(doc, "path", { d: lineD, class: "trend-line" }));
    for (const p of pts) {
      const isAct = isActive(p.g.name);
      const dot = svgEl(doc, "circle", {
        cx: p.x.toFixed(1),
        cy: p.y.toFixed(1),
        r: isAct ? 5.5 : 4,
        class: isAct ? "trend-dot is-active" : "trend-dot",
      });
      dot.addEventListener("click", () => onSelect(p.g.name));
      svg.append(dot);
      const valText = svgEl(doc, "text", {
        x: p.x.toFixed(1),
        y: (p.y - 8).toFixed(1),
        class: isAct ? "trend-val is-active" : "trend-val",
      });
      valText.textContent = String(p.g.median);
      svg.append(valText);
      const lbl = svgEl(doc, "text", {
        x: p.x.toFixed(1),
        y: h - 6,
        class: isAct ? "trend-year is-active" : "trend-year",
      });
      lbl.textContent = p.g.name;
      svg.append(lbl);
    }
    chartWrap.append(svg);
  }

  const chips = add(parent, "div", "trend-chips");
  for (const group of trends) {
    const active = isActive(group.name);
    const btn = add(chips, "button", active ? "trend-chip is-active" : "trend-chip");
    btn.type = "button";
    add(btn, "span", "chip-year", group.name === "?" ? t("unknown") : group.name);
    add(btn, "strong", "", group.median === null ? "—" : `${group.median}${t("unit")}`);
    add(btn, "span", "chip-n", `${group.n}/${group.total}`);
    btn.onclick = () => onSelect(group.name);
  }
}
