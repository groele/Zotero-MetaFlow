import { MIN_PERIOD_SAMPLE } from "../../services/publication-timeline/journal-period";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { periodText } from "./journal-period-view";

export { renderTrendChart } from "./trend-chart";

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

export function renderRevisionAndSources(
  parent: HTMLElement,
  rounds: readonly { rounds: string; count: number; median: number | null; cycleN: number }[],
  sources: readonly { key: string; count: number }[],
  onSelectRound?: (rounds: string) => void,
  onSelectSource?: (source: string) => void,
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
    add(row, "span", "", r.rounds === "unknown" ? t("noRevisionRecord") : `${r.rounds} ${t("roundUnit")}`);
    add(add(row, "div", "track"), "div", "bar").style.width = `${Math.round((r.count / maxCount) * 100)}%`;
    const val = add(row, "strong", "", String(r.count));
    if (r.median !== null)
      add(val, "span", "n-meta", `${r.median} ${t("unit")} · n=${r.cycleN}`);
  }
  if (sources.length) {
    add(parent, "p", "journal-period-caption", periodText("sources"));
    const srcWrap = add(parent, "div", "src-pills");
    for (const s of sources) {
      const pill = add(srcWrap, "button", "src-pill");
      pill.type = "button";
      pill.onclick = () => onSelectSource?.(s.key);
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
    firstN: number;
    totalMedian: number | null;
    totalN: number;
  }[],
  names: ReadonlyMap<string, string>,
  selectedKey: string,
  onPick: (key: string) => void,
) {
  if (!items.length) {
    add(parent, "div", "empty-state", t("emptyPeriod"));
    return;
  }
  parent.classList.add("journal-period-compare");
  add(parent, "p", "journal-period-caption", periodText("compare-note"));
  type CmpSort = "name" | "median" | "firstMedian" | "totalMedian";
  let sortBy: CmpSort = "median";
  let asc = true;
  const scaleMax = items.reduce((max, g) => Math.max(max, g.q3 ?? g.median ?? 0), 1);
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
    const ordered = [...items].sort((a, b) => {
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
    let offset = 0;
    function nextPage() {
      for (const g of ordered.slice(offset, offset + 60)) {
        const title = g.name === "?" ? t("unknown") : names.get(g.name) || g.name;
        const row = add(list, "button", g.name === selectedKey ? "cmp-row is-active" : "cmp-row");
        row.type = "button";
        row.onclick = () => onPick(g.name);
        const nameWrap = add(row, "span", "cmp-name");
        add(nameWrap, "strong", "", title);
        add(nameWrap, "span", "n-meta", `${t("sample")} ${g.total}`);
        const track = add(row, "span", "cmp-track");
        if (g.median !== null) {
          const q1 = ((g.q1 ?? g.median!) / scaleMax) * 100;
          const q3 = ((g.q3 ?? g.median!) / scaleMax) * 100;
          const med = (g.median! / scaleMax) * 100;
          const band = add(track, "span", "cmp-band");
          band.style.left = `${Math.max(0, q1)}%`;
          band.style.width = `${Math.max(0, q3 - q1)}%`;
          const dot = add(track, "span", "cmp-dot");
          dot.style.left = `${Math.max(0, Math.min(100, med))}%`;
          track.title = `P25 ${g.q1 ?? "—"} · P50 ${g.median} · P75 ${g.q3 ?? "—"} ${t("unit")}`;
        }
        else {
          track.dataset.empty = "true";
          track.title = periodText("no-acceptance");
        }
        for (const [stage, median, count] of [["cycle", g.median, g.n], ["first", g.firstMedian, g.firstN], ["total", g.totalMedian, g.totalN]] as const) {
          const val = add(row, "span", stage === "cycle" ? "cmp-num is-accent" : "cmp-num", median === null ? "—" : `${median} ${t("unit")}`);
          const thin = count > 0 && count < MIN_PERIOD_SAMPLE;
          add(val, "small", thin ? "journal-period-thin" : "", `${count}/${g.total}${thin ? "*" : ""}`);
          val.title = `${t(stage)} · ${t("sampleRatio")} ${count}/${g.total}`;
        }
      }
      offset += 60;
      if (offset < ordered.length) {
        const more = add(list, "button", "stage-more", `${t("more")} · ${offset}/${ordered.length}`);
        more.type = "button";
        more.onclick = () => {
          more.remove();
          nextPage();
        };
      }
    }
    nextPage();
  };
  drawRows();
}
