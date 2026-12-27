import type { dashboardData } from "../../services/publication-timeline/dashboard-data";
import type { Rows } from "./submission-patterns";
import { readJournalRankingIndex } from "../../services/journals/journal-ranking-index";
import { readJournalRankingValues } from "../../services/journals/journal-ranking-rows";
import { summarize } from "../../services/publication-timeline/dashboard-data";
import { MIN_PERIOD_SAMPLE, periodComparison } from "../../services/publication-timeline/journal-period";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { periodText } from "./journal-period-view";
import { boxes } from "./submission-patterns";
import { svgEl } from "./timeline-dashboard-charts";

type Model = ReturnType<typeof dashboardData>;
export function insight(m: Model) {
  const c = m.cycle;
  if (!c.n)
    return periodText("report-no-acceptance", { total: m.rows.length });
  const text = [`${t("cycle")} · n=${c.n}/${m.rows.length} · ${t("median")} ${c.median} ${t("unit")} · P25–P75 ${c.q1}–${c.q3}`];
  if (c.n < MIN_PERIOD_SAMPLE)
    text.push(t("limited"));
  const compared = periodComparison(m);
  if (compared) {
    text.push(periodText("contrast", {
      year: compared.focus.year,
      reference: compared.peers ? periodText("peers") : periodText("year", { year: compared.reference.year }),
      delta: `${compared.delta > 0 ? "+" : ""}${compared.delta}`,
    }));
  }
  return `${text.join("   |   ")} · ${t("bias")}`;
}

export function comparison(parent: HTMLElement, m: Model, picks: Set<string>, drill: (r: Rows, l: string) => void) {
  const groups = new Map<string, Rows>();
  for (const r of m.period) {
    const g = groups.get(r.journal) ?? [];
    g.push(r);
    groups.set(r.journal, g);
  }
  const data = m.comparison.filter(g => !picks.size || picks.has(g.name)).slice(0, 8).map((g) => {
    const rows = groups.get(g.name)!;
    let impact: number | undefined;
    for (const r of rows) {
      try {
        const item = Zotero.Items.getByLibraryAndKey(r.entry.libraryID, r.entry.itemKey);
        if (!item || item.deleted)
          continue;
        const raw = readJournalRankingIndex(item, readJournalRankingValues(String(item.getField("extra") || ""))).get("impactFactor");
        if (raw && Number.isFinite(Number(raw)) && Number(raw) > 0) {
          impact = Number(raw);
          break;
        }
      }
      catch { continue; }
    }
    return { ...g, rows, impact, label: m.journals.get(g.name) || g.name };
  });
  add(parent, "p", "muted", t("pickHint"));
  if (data.some(g => g.n > 1))
    boxes(parent, data.map(g => [g.label, g.rows]), drill);
  const years = [...new Set(data.flatMap(g => g.rows.map(r => r.year)))].filter(y => /^\d{4}$/.test(y)).sort();
  const colors = ["#2f6fed", "#0ea598", "#8b5cf6", "#f59e0b", "#ec4899", "#06b6d4", "#10b981", "#f97316"];
  const doc = parent.ownerDocument!;
  for (const scatter of [false, true]) {
    if (!scatter && years.length < 2)
      continue;
    const subcard = add(parent, "div", "analysis-subcard");
    add(subcard, "h3", "", t(scatter ? "impactPlot" : "trend"));
    if (scatter)
      add(subcard, "p", "muted", t("impactNote"));
    const series = data.map(g => scatter
      ? (g.impact && g.median !== null ? [{ x: g.median, y: g.impact, n: g.n, rows: g.rows.filter(r => r.span !== null) }] : [])
      : years.flatMap((y) => {
          const rows = g.rows.filter(r => r.year === y && r.span !== null);
          return rows.length ? [{ x: +y, y: summarize(rows.map(r => r.span)).median!, n: rows.length, rows }] : [];
        }));
    const pts = series.flat();
    if (!pts.length) {
      add(subcard, "p", "muted", t(scatter ? "missingIF" : "none"));
      continue;
    }
    const maxY = Math.max(1, ...pts.map(p => p.y));
    const maxX = Math.max(1, ...pts.map(p => p.x));
    const minX = scatter ? 0 : Math.min(...pts.map(p => p.x));
    const x = (v: number) => 55 + 560 * (v - minX) / Math.max(1, maxX - minX);
    const y = (v: number) => 204 - 176 * v / maxY;
    const svg = svgEl(doc, "svg", { viewBox: "0 0 660 245", width: "100%", class: "analysis-plot" });
    subcard.append(svg);
    function label(px: number, py: number, v: number) {
      const el = svgEl(doc, "text", { "x": px, "y": py, "fill": "var(--muted)", "text-anchor": "middle", "font-size": 11 });
      el.textContent = String(Math.round(v * 10) / 10);
      svg.append(el);
    }
    for (let i = 0; i <= 4; i++) {
      const v = i * maxY / 4;
      svg.append(svgEl(doc, "line", { "x1": 48, "x2": 630, "y1": y(v), "y2": y(v), "stroke": "currentColor", "opacity": 0.16, "stroke-dasharray": i ? "3 4" : "" }));
      label(24, y(v) + 4, v);
      if (scatter)
        label(x(i * maxX / 4), 232, i * maxX / 4);
    }
    if (!scatter)
      years.filter((_, i) => i % Math.ceil(years.length / 9) === 0).forEach(v => label(x(+v), 232, +v));
    const legend = add(subcard, "div", "legend-row");
    series.forEach((ps, i) => {
      const color = colors[i];
      ps.forEach((p, j) => {
        const prev = ps[j - 1];
        if (!scatter && prev && prev.x + 1 === p.x)
          svg.append(svgEl(doc, "line", { "x1": x(prev.x), "y1": y(prev.y), "x2": x(p.x), "y2": y(p.y), "stroke": color, "stroke-width": 2.2, "stroke-linecap": "round" }));
        const dot = svgEl(doc, "circle", {
          "cx": x(p.x),
          "cy": y(p.y),
          "r": scatter ? Math.max(6, 18 * Math.sqrt(p.n / Math.max(...pts.map(q => q.n)))) : 5.5,
          "fill": color,
          "stroke": "var(--paper)",
          "stroke-width": 1.8,
          "opacity": 0.85,
          "tabindex": 0,
          "role": "button",
        });
        const title = svgEl(doc, "title", {});
        title.textContent = `${data[i].label} · ${p.x} / ${p.y} · n=${p.n}`;
        dot.append(title);
        svg.append(dot);
        const open = () => drill(p.rows, title.textContent!);
        dot.addEventListener("click", open);
        dot.addEventListener("keydown", (e: Event) => {
          if ((e as KeyboardEvent).key === "Enter")
            open();
        });
      });
      if (ps.length)
        add(legend, "span", "legend-key", `● ${data[i].label}`).style.color = color;
    });
  }
}

export async function exportReport(owner: Window, root: HTMLElement, title: string, summary: string) {
  const { FilePicker } = (owner as any).ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
  const picker = new FilePicker();
  picker.init(owner, t("report"), picker.modeSave ?? 1);
  picker.appendFilter("HTML", "*.html");
  picker.defaultString = `MetaFlow-${new Date().toISOString().slice(0, 10)}.html`;
  const copy = root.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("header,.journals,.view-tabs,.year-presets,.filters,.audit-controls,.audit-filters").forEach((n: Element) => n.remove());
  const doc = owner.document;
  const heading = doc.createElementNS("http://www.w3.org/1999/xhtml", "h1");
  heading.textContent = title;
  const note = doc.createElementNS("http://www.w3.org/1999/xhtml", "p");
  note.textContent = summary;
  const css = root.parentElement!.querySelector("style")!.textContent!.replaceAll(":host", "body");
  const html = `<!doctype html><meta charset="utf-8"><title>MetaFlow</title><style>${css}.split{display:block!important}.context-bar{position:static!important}section{break-inside:avoid}</style>${heading.outerHTML}${note.outerHTML}${copy.outerHTML}`;
  const rv = await picker.show();
  if ((rv === picker.returnOK || rv === picker.returnReplace) && picker.file)
    await Zotero.File.putContentsAsync(picker.file, html);
}
