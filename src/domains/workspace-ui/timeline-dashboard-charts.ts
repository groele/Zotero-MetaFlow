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
  unit = t("unit"),
) {
  const wrap = add(parent, "div", "hist-chart");
  const peak = Math.max(1, ...bins.map(b => b.count));
  const total = bins.reduce((sum, b) => sum + b.count, 0);
  const grid = add(wrap, "div", "hist-grid");
  for (let i = 0; i < 3; i++)
    add(grid, "div", "hist-grid-line");
  const cols = add(wrap, "div", "hist-cols");
  cols.style.gridTemplateColumns = `repeat(${bins.length},minmax(0,1fr))`;
  for (const bin of bins) {
    const isPeak = bin.count > 0 && bin.count === peak;
    const col = add(cols, "div", isPeak ? "hist-col is-peak" : "hist-col");
    const share = total ? Math.round((bin.count / total) * 100) : 0;
    col.title = `${bin.label} ${unit} · ${bin.count} (${share}%)`;
    add(col, "span", "hist-val", bin.count > 0 ? String(bin.count) : "0");
    const barWrap = add(col, "div", "hist-bar-wrap");
    const bar = add(barWrap, "div", bin.count > 0 ? "hist-bar" : "hist-bar is-zero");
    if (!unit) {
      const ratio = bin.count / peak;
      const baseColor = bins.length === 12 ? "var(--accent)" : "var(--accent-2)";
      const mixPct = Math.round(24 + 76 * ratio);
      bar.style.background = bin.count ? `color-mix(in srgb, ${baseColor} ${mixPct}%, var(--surface-2))` : "var(--rule)";
      bar.style.height = bin.count ? `${Math.max(8, Math.round(100 * ratio))}%` : "3px";
      add(col, "span", "hist-label", bin.label);
      continue;
    }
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
  const unit = t("unit");
  track.title = `Min ${stat.min} · Q1 ${stat.q1} · Med ${stat.median} · Q3 ${stat.q3} · Max ${stat.max} ${unit}`;
  const ticks = add(box, "div", "bp-ticks");
  add(ticks, "span", "", `Min ${stat.min} ${unit}`);
  add(ticks, "span", "bp-iqr-text", `Q1 ${stat.q1} · Med ${stat.median} · Q3 ${stat.q3} ${unit}`);
  add(ticks, "span", "", `Max ${stat.max} ${unit}`);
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
  const valid = trends.filter(g => /^\d{4}$/.test(g.name) && g.median !== null && g.n > 0)
    .sort((a, b) => Number(a.name) - Number(b.name));
  if (valid.length < 2)
    return;
  const first = Number(valid[0].name);
  const last = Number(valid[valid.length - 1].name);
  const count = last - first + 1;
  const top = Math.max(1, ...valid.map(g => g.median!));
  const step = Math.max(1, Math.ceil(top / 4 / (top > 40 ? 10 : 1)) * (top > 40 ? 10 : 1));
  const scale = step * 4;
  const scroll = add(parent, "div", "year-scroll");
  const plot = add(scroll, "div", "year-plot");
  plot.style.minWidth = `${Math.min(120, count) * 76 + 48}px`;
  const plane = add(plot, "div", "year-plane");
  for (let i = 0; i <= 4; i++) {
    const rule = add(plane, "div", "year-rule");
    rule.style.top = `${i * 25}%`;
    add(rule, "span", "", String((4 - i) * step));
  }
  // Percentage endpoints adapt to resizing. Labels and point markers remain in CSS pixels.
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
  const xNum = (year: number) => 1000 * (year - first + 0.5) / count;
  const yNum = (days: number) => 1000 * (1 - days / scale);
  const x = (year: number) => `${100 * (year - first + 0.5) / count}%`;
  const y = (days: number) => `${100 * (1 - days / scale)}%`;
  const byYear = new Map(valid.map(g => [Number(g.name), g]));
  const ticks = count > 120 ? Array.from(byYear.keys()) : Array.from({ length: count }, (_, i) => first + i);
  for (const year of ticks) {
    const g = byYear.get(year);
    const tick = add(plane, "div", "year-tick");
    tick.style.left = x(year);
    add(tick, "span", "", String(year));
    add(tick, "small", "", g ? `${g.n} / ${g.total}` : "—");
    if (!g) {
      if (byYear.has(year - 1)) {
        const next = valid.find(v => Number(v.name) > year);
        const length = Number(next?.name) - year;
        const gap = add(plane, "div", "year-gap");
        gap.style.left = `${100 * (year - first) / count}%`;
        gap.style.width = `${100 * length / count}%`;
        add(gap, "span", "", t("yearGap"));
      }
      continue;
    }
    const prev = byYear.get(year - 1);
    if (prev) {
      const x1 = xNum(year - 1);
      const y1 = yNum(prev.median!);
      const x2 = xNum(year);
      const y2 = yNum(g.median!);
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
    const guide = add(plane, "span", "year-guide");
    guide.style.left = x(year);
    guide.style.top = y(g.median!);
    const b = add(plane, "button", "year-point");
    b.style.left = x(year);
    b.style.top = y(g.median!);
    b.setAttribute("aria-pressed", String(isActive(g.name)));
    b.title = `${g.name} · ${g.median} ${t("unit")} · ${t("sampleMeta")} ${g.n} / ${g.total}`;
    if (prev) {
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
    tick.classList.add("has-year");
    if (isActive(g.name))
      tick.classList.add("chosen");
  }
  const missing = trends.filter(g => !valid.includes(g));
  if (missing.length) {
    const foot = add(parent, "div", "year-missing");
    add(foot, "span", "", t("missingYears"));
    for (const g of missing) {
      const b = add(foot, "button", "", `${g.name === "?" ? t("unknown") : g.name} · ${g.n}/${g.total}`);
      b.setAttribute("aria-pressed", String(isActive(g.name)));
      b.onclick = () => onSelect(g.name);
    }
  }
}

export function renderRevisionAndSources(
  parent: HTMLElement,
  rounds: readonly { rounds: string; count: number; median: number | null }[],
  sources: readonly { key: string; count: number }[],
  onSelectRound?: (rounds: string) => void,
) {
  const maxCount = Math.max(1, ...rounds.map(r => r.count));
  const list = add(parent, "div", "rev-list");
  for (const r of rounds) {
    const clickable = Boolean(onSelectRound && r.count > 0);
    const row = add(list, clickable ? "button" : "div", clickable ? "line rev-btn" : "line");
    if (clickable) {
      (row as HTMLButtonElement).type = "button";
      row.onclick = () => onSelectRound?.(r.rounds);
    }
    add(row, "span", "", `${r.rounds} ${t("roundUnit")}`);
    add(add(row, "div", "track"), "div", "bar").style.width = `${Math.round((r.count / maxCount) * 100)}%`;
    const val = add(row, "strong", "", String(r.count));
    if (r.median !== null)
      add(val, "span", "n-meta", `${r.median}${t("unit")}`);
  }
  if (sources.length) {
    const srcWrap = add(parent, "div", "src-pills");
    for (const s of sources) {
      const pill = add(srcWrap, "span", "src-pill");
      add(pill, "span", `src-dot src-${s.key}`);
      pill.append(`${t(s.key)} · ${s.count}`);
    }
  }
}

export function renderJournalCompare(
  parent: HTMLElement,
  items: readonly {
    name: string;
    total: number;
    n: number;
    median: number | null;
    q1: number | null;
    q3: number | null;
    firstMedian: number | null;
    totalMedian: number | null;
  }[],
  names: ReadonlyMap<string, string>,
  selectedKey: string,
  onPick: (key: string) => void,
) {
  const valid = items.filter(g => g.n > 0 && g.median !== null);
  if (!valid.length) {
    add(parent, "div", "empty-state", t("none"));
    return;
  }
  type CmpSort = "name" | "median" | "firstMedian" | "totalMedian";
  let sortBy: CmpSort = "median";
  let asc = true;
  const scaleMax = Math.max(1, ...valid.map(g => g.q3 ?? g.median ?? 0));
  const head = add(parent, "div", "cmp-head");
  const sortBtns = new Map<CmpSort, HTMLButtonElement>();
  const list = add(parent, "div", "cmp-list");
  let drawRows = () => {};
  const addSortCol = (key: CmpSort, labelKey: string, tipKey?: string) => {
    const b = add(head, "button", "cmp-sort", t(labelKey));
    b.type = "button";
    if (tipKey)
      b.title = t(tipKey);
    b.onclick = () => {
      asc = sortBy === key ? !asc : true;
      sortBy = key;
      drawRows();
    };
    sortBtns.set(key, b);
  };
  addSortCol("name", "sort-name");
  add(head, "span", "", `${t("quartiles")} · ${t("median")}`);
  addSortCol("median", "median");
  addSortCol("firstMedian", "compactFirst", "first");
  addSortCol("totalMedian", "compactTotal", "total");
  drawRows = () => {
    for (const [k, b] of sortBtns)
      b.dataset.direction = sortBy === k ? (asc ? " ↑" : " ↓") : "";
    const ordered = [...valid].sort((a, b) => {
      if (sortBy === "name") {
        const an = a.name === "?" ? t("unknown") : names.get(a.name) || a.name;
        const bn = b.name === "?" ? t("unknown") : names.get(b.name) || b.name;
        return asc ? an.localeCompare(bn) : bn.localeCompare(an);
      }
      const av = a[sortBy];
      const bv = b[sortBy];
      if (av === null && bv === null)
        return 0;
      if (av === null)
        return 1;
      if (bv === null)
        return -1;
      return (asc ? av - bv : bv - av) || b.n - a.n;
    });
    list.replaceChildren();
    for (const g of ordered) {
      const title = g.name === "?" ? t("unknown") : names.get(g.name) || g.name;
      const row = add(list, "button", g.name === selectedKey ? "cmp-row is-active" : "cmp-row");
      row.type = "button";
      row.onclick = () => onPick(g.name);
      const nameWrap = add(row, "span", "cmp-name");
      add(nameWrap, "strong", "", title);
      add(nameWrap, "span", "n-meta", `n=${g.n}/${g.total}`);
      const track = add(row, "span", "cmp-track");
      const q1 = ((g.q1 ?? g.median!) / scaleMax) * 100;
      const q3 = ((g.q3 ?? g.median!) / scaleMax) * 100;
      const med = (g.median! / scaleMax) * 100;
      const band = add(track, "span", "cmp-band");
      band.style.left = `${Math.max(0, q1)}%`;
      band.style.width = `${Math.max(2, q3 - q1)}%`;
      const dot = add(track, "span", "cmp-dot");
      dot.style.left = `${Math.max(0, Math.min(100, med))}%`;
      track.title = `Q1 ${g.q1 ?? "—"} · Med ${g.median} · Q3 ${g.q3 ?? "—"} ${t("unit")}`;
      add(row, "span", "cmp-num is-accent", `${g.median} ${t("unit")}`);
      add(row, "span", "cmp-num", g.firstMedian === null ? "—" : `${g.firstMedian} ${t("unit")}`);
      add(row, "span", "cmp-num", g.totalMedian === null ? "—" : `${g.totalMedian} ${t("unit")}`);
    }
  };
  drawRows();
}
