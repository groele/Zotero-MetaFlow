import type { AuthorPaperCreator, AuthorPaperInput } from "../../services/publication-timeline/author-stats";
import type { CoauthorPairStat, CoauthorSortKey, CoauthorStatsSummary, TeamSizeBucket } from "../../services/publication-timeline/coauthor-stats";
import type { Rows } from "./submission-patterns";
import { computeCoauthorStats, sortCoauthorPairs } from "../../services/publication-timeline/coauthor-stats";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { svgEl } from "./timeline-dashboard-charts";

const COAUTHOR_STYLE = `
.coauthor-kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:10px}
.coauthor-kpi{position:relative;overflow:hidden;background:var(--paper);border:1px solid var(--rule);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:3px;box-shadow:var(--shadow-xs)}
.coauthor-kpi::before{content:"";position:absolute;top:0;left:0;right:0;height:3px;background:var(--kpi-color,var(--accent-3))}
.coauthor-kpi-label,.coauthor-kpi-sub{font-size:11.5px;color:var(--muted)}
.coauthor-kpi-value{font-size:23px;font-weight:720;letter-spacing:-.025em;color:var(--text);line-height:1.15}
.coauthor-vis-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px}
@media(max-width:1050px){.coauthor-vis-grid{grid-template-columns:1fr}}
.coauthor-net-svg{width:100%;height:auto;max-height:300px;display:block;margin-top:6px}
.coauthor-donut-wrap{display:flex;align-items:center;justify-content:center;gap:18px;flex-wrap:wrap;margin-top:10px}
.coauthor-donut-svg{width:162px;height:162px;flex:none}
.coauthor-donut-legend{display:flex;flex-direction:column;gap:6px;min-width:150px}
.coauthor-legend-row,.coauthor-legend-left{display:flex;align-items:center;gap:6px;font-size:12.5px}
.coauthor-legend-row{justify-content:space-between}
.coauthor-dot{width:10px;height:10px;border-radius:3px;display:inline-block;flex:none}
.coauthor-compare-strip{display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-top:12px;padding:8px 11px;border-radius:9px;background:var(--surface);border:1px solid var(--rule);font-size:12px}
.coauthor-speed{padding:1px 6px;border-radius:999px;font-size:11px;font-weight:600}
.coauthor-speed-fast{background:var(--ok-soft);color:var(--ok)}.coauthor-speed-mid{background:var(--tint);color:var(--accent)}.coauthor-speed-slow{background:var(--soft);color:var(--warn)}
.coauthor-clusters{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;margin-top:8px}
.coauthor-cluster{border:1px solid var(--rule);border-radius:11px;background:var(--surface);padding:11px 13px;text-align:left;display:flex;flex-direction:column;gap:7px;color:inherit}
.coauthor-cluster:hover{background:var(--tint);border-color:var(--tint-border)}
.coauthor-cluster-top{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%}
.coauthor-cluster-badge{padding:2px 8px;border-radius:999px;font-size:11px;font-weight:660;background:rgba(139,92,246,.14);color:var(--accent-3)}
.coauthor-member-chips{display:flex;flex-wrap:wrap;gap:4px}
.coauthor-mchip{padding:2px 7px;border-radius:6px;font-size:11px;background:var(--paper);border:1px solid var(--rule);color:var(--text)}
.coauthor-toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:8px}
.coauthor-toolbar-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.coauthor-tags{display:flex;gap:4px;flex-wrap:wrap;margin-top:3px}
.coauthor-tag{padding:1px 6px;border-radius:999px;font-size:10.5px;background:var(--surface-2);color:var(--muted)}
.coauthor-table-wrap{overflow:auto;margin-top:10px}
.coauthor-table{width:100%;border-collapse:collapse;font-size:12.5px}
.coauthor-table th{position:sticky;top:0;z-index:2;background:var(--paper);border-bottom:1px solid var(--rule-strong);padding:8px 10px;text-align:left;font-weight:640;color:var(--muted);white-space:nowrap}
.coauthor-th-sort{cursor:pointer;user-select:none}
.coauthor-th-sort:hover,.coauthor-th-sort[aria-sort]{color:var(--accent)}
.coauthor-table td{padding:8px 10px;border-bottom:1px solid var(--rule);vertical-align:middle}
.coauthor-table tr:hover td{background:var(--surface)}
.coauthor-num{text-align:right!important;font-variant-numeric:tabular-nums;white-space:nowrap}
.coauthor-journal{max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted)}
.coauthor-view-btn{padding:3px 9px;font-size:12px;border-radius:7px;background:var(--tint);border-color:var(--tint-border);color:var(--accent);font-weight:600}
`;

const DONUT_COLORS = ["#94a3b8", "#38bdf8", "#2f6fed", "#8b5cf6", "#0ea598"];
const speedBadgeClass = (m: number) => (m <= 60 ? "coauthor-speed coauthor-speed-fast" : m <= 120 ? "coauthor-speed coauthor-speed-mid" : "coauthor-speed coauthor-speed-slow");

function extractItemCreators(libraryID: number, itemKey: string): AuthorPaperCreator[] {
  try {
    const item = Zotero.Items.getByLibraryAndKey?.(libraryID, itemKey);
    const creators = item && !item.deleted ? item.getCreators?.() : null;
    return Array.isArray(creators) ? creators : [];
  }
  catch { return []; }
}

function renderTeamDonut(doc: Document, container: HTMLElement, buckets: TeamSizeBucket[], collaborationRate: number) {
  const wrap = add(container, "div", "coauthor-donut-wrap");
  const svg = svgEl(doc, "svg", { viewBox: "0 0 120 120", class: "coauthor-donut-svg", role: "img" });
  const radius = 44;
  const circ = 2 * Math.PI * radius;
  const total = Math.max(1, buckets.reduce((s, b) => s + b.count, 0));
  let offset = 0;
  svg.append(svgEl(doc, "circle", { "cx": "60", "cy": "60", "r": String(radius), "fill": "none", "stroke": "var(--surface-2)", "stroke-width": "14" }));
  buckets.forEach((b, i) => {
    if (!b.count)
      return;
    const dash = (b.count / total) * circ;
    const seg = svgEl(doc, "circle", { "cx": "60", "cy": "60", "r": String(radius), "fill": "none", "stroke": DONUT_COLORS[i % DONUT_COLORS.length], "stroke-width": "14", "stroke-dasharray": `${dash} ${circ - dash}`, "stroke-dashoffset": String(-offset), "transform": "rotate(-90 60 60)" });
    const tip = svgEl(doc, "title", {});
    tip.textContent = `${b.label} ${t("coauthorTeamUnit")}: ${b.count} (${b.share}%)`;
    seg.append(tip);
    svg.append(seg);
    offset += dash;
  });
  const valText = svgEl(doc, "text", { "x": "60", "y": "58", "text-anchor": "middle", "font-size": "18", "font-weight": "720", "fill": "var(--text)" });
  valText.textContent = `${collaborationRate}%`;
  const subText = svgEl(doc, "text", { "x": "60", "y": "73", "text-anchor": "middle", "font-size": "8.5", "fill": "var(--muted)" });
  subText.textContent = t("coauthorRate");
  svg.append(valText, subText);
  wrap.append(svg);

  const legend = add(wrap, "div", "coauthor-donut-legend");
  buckets.forEach((b, i) => {
    const row = add(legend, "div", "coauthor-legend-row");
    const left = add(row, "span", "coauthor-legend-left");
    add(left, "span", "coauthor-dot").style.background = DONUT_COLORS[i % DONUT_COLORS.length];
    left.append(doc.createTextNode(`${b.label} ${t("coauthorTeamUnit")}`));
    add(row, "strong", "", `${b.count} · ${b.share}%`);
  });
}

function renderCoauthorNetwork(doc: Document, container: HTMLElement, pairs: CoauthorPairStat[], onDrillPair: (p: CoauthorPairStat) => void, onFilterAuthor: (name: string) => void) {
  const degree = new Map<string, number>();
  for (const p of pairs.slice(0, 40)) {
    degree.set(p.authorA, (degree.get(p.authorA) ?? 0) + p.sharedPapers);
    degree.set(p.authorB, (degree.get(p.authorB) ?? 0) + p.sharedPapers);
  }
  const nodes = [...degree.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  if (nodes.length < 2)
    return;
  const nodeNames = new Set(nodes.map(n => n[0]));
  const edges = pairs.filter(p => nodeNames.has(p.authorA) && nodeNames.has(p.authorB)).slice(0, 28);
  const maxEdge = Math.max(1, ...edges.map(e => e.sharedPapers));
  const maxDeg = Math.max(1, ...nodes.map(n => n[1]));
  const cx = 210;
  const cy = 148;
  const r = 104;
  const pos = new Map<string, { x: number; y: number }>();
  nodes.forEach(([name], i) => {
    const angle = (Math.PI * 2 * i) / nodes.length - Math.PI / 2;
    pos.set(name, { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
  });
  const svg = svgEl(doc, "svg", { viewBox: "0 0 420 296", class: "coauthor-net-svg", role: "img" });
  for (const edge of edges) {
    const a = pos.get(edge.authorA)!;
    const b = pos.get(edge.authorB)!;
    const weight = edge.sharedPapers / maxEdge;
    const line = svgEl(doc, "line", { "x1": String(a.x), "y1": String(a.y), "x2": String(b.x), "y2": String(b.y), "stroke": "var(--accent-3)", "stroke-width": String(1.2 + weight * 4.2), "stroke-opacity": String(0.28 + weight * 0.62), "stroke-linecap": "round", "style": "cursor:pointer" });
    const tip = svgEl(doc, "title", {});
    tip.textContent = `${edge.authorA} × ${edge.authorB}: ${edge.sharedPapers}`;
    line.append(tip);
    line.addEventListener("click", () => onDrillPair(edge));
    svg.append(line);
  }
  nodes.forEach(([name, deg], i) => {
    const p = pos.get(name)!;
    const nr = 7 + (deg / maxDeg) * 9;
    const circle = svgEl(doc, "circle", { "cx": String(p.x), "cy": String(p.y), "r": String(nr), "fill": DONUT_COLORS[(i + 1) % DONUT_COLORS.length], "stroke": "var(--paper)", "stroke-width": "2", "style": "cursor:pointer" });
    const tip = svgEl(doc, "title", {});
    tip.textContent = `${name} (${deg})`;
    circle.append(tip);
    circle.addEventListener("click", () => onFilterAuthor(name));
    const angle = Math.atan2(p.y - cy, p.x - cx);
    const label = svgEl(doc, "text", { "x": String(p.x + Math.cos(angle) * (nr + 12)), "y": String(p.y + Math.sin(angle) * (nr + 12) + 3), "text-anchor": Math.cos(angle) > 0.25 ? "start" : Math.cos(angle) < -0.25 ? "end" : "middle", "font-size": "9.5", "font-weight": "560", "fill": "var(--text)", "style": "cursor:pointer" });
    label.textContent = name.length > 14 ? `${name.slice(0, 13)}…` : name;
    label.addEventListener("click", () => onFilterAuthor(name));
    svg.append(circle, label);
  });
  container.append(svg);
}

export function renderCoauthorsSection(body: HTMLElement, libraryID: number, rows: Rows, days: (v: number | null) => string, onDrill: (items: Rows, label: string) => void, onExportReady?: (data: { summary: CoauthorStatsSummary; pairs: CoauthorPairStat[] } | null) => void) {
  const doc = body.ownerDocument!;
  add(body, "style", "", COAUTHOR_STYLE);
  const rowByKey = new Map(rows.map(r => [r.entry.itemKey, r]));
  const inputs: AuthorPaperInput[] = rows.map(row => ({ itemKey: row.entry.itemKey, journal: row.entry.journalTitle || "", year: row.year, span: row.span, creators: extractItemCreators(libraryID, row.entry.itemKey) }));
  const summary = computeCoauthorStats(inputs);
  if (!summary.uniquePairs) {
    onExportReady?.(null);
    const emptyCard = add(body, "section", "wide");
    add(add(add(emptyCard, "div", "card-head"), "div", "card-head-left"), "h2", "", t("coauthorTitle"));
    add(emptyCard, "p", "muted", t("coauthorEmpty"));
    return;
  }

  const drillPair = (pair: CoauthorPairStat) => {
    const matched = pair.itemKeys.map(k => rowByKey.get(k)).filter((x): x is Rows[number] => Boolean(x));
    if (matched.length)
      onDrill(matched, `${pair.authorA} × ${pair.authorB}`);
  };

  const kpiSection = add(body, "section", "wide");
  const kpiHead = add(kpiSection, "div", "card-head");
  add(add(kpiHead, "div", "card-head-left"), "h2", "", t("coauthorTitle"));
  add(kpiHead, "span", "muted", t("coauthorHint"));
  const kpiGrid = add(kpiSection, "div", "coauthor-kpi-grid");
  for (const [labelKey, value, sub, color] of [
    ["coauthorRate", `${summary.collaborationRate}%`, `${summary.collaborativePapers} / ${summary.totalPapers}`, "var(--accent-2)"],
    ["coauthorRepeat", `${summary.repeatCollabRate}%`, `${summary.repeatCollabPairs} / ${summary.uniquePairs}`, "var(--accent-3)"],
    ["coauthorPairs", String(summary.uniquePairs), `${t("coauthorTagCrossYear")} ${summary.crossYearPairs} · ${t("coauthorTagCrossJournal")} ${summary.crossJournalPairs}`, "var(--accent)"],
    ["coauthorAvgTeam", `${summary.avgTeamSize} / ${summary.maxTeamSize}`, "", "var(--warn)"],
  ] as const) {
    const card = add(kpiGrid, "div", "coauthor-kpi");
    card.style.setProperty("--kpi-color", color);
    add(card, "span", "coauthor-kpi-label", t(labelKey));
    add(card, "strong", "coauthor-kpi-value", value);
    if (sub)
      add(card, "span", "coauthor-kpi-sub", sub);
  }

  if (summary.clusters.length) {
    const clusterSec = add(body, "section", "wide");
    const cHead = add(clusterSec, "div", "card-head");
    add(add(cHead, "div", "card-head-left"), "h2", "", t("coauthorClusters"));
    add(cHead, "span", "muted", t("coauthorClusterNote"));
    const cGrid = add(clusterSec, "div", "coauthor-clusters");
    for (const c of summary.clusters) {
      const btn = add(cGrid, "button", "coauthor-cluster");
      btn.type = "button";
      const top = add(btn, "div", "coauthor-cluster-top");
      add(top, "span", "coauthor-cluster-badge", `#${c.id} · ${c.memberCount} ${t("coauthorClusterMembers")}`);
      add(top, "strong", "", `${c.paperCount}`);
      const chips = add(btn, "div", "coauthor-member-chips");
      for (const m of c.members.slice(0, 5))
        add(chips, "span", "coauthor-mchip", m);
      if (c.memberCount > 5)
        add(chips, "span", "coauthor-mchip", `+${c.memberCount - 5}`);
      btn.onclick = () => {
        const matched = c.itemKeys.map(k => rowByKey.get(k)).filter((x): x is Rows[number] => Boolean(x));
        if (matched.length)
          onDrill(matched, `${t("coauthorClusters")} #${c.id}`);
      };
    }
  }

  const tableSection = add(body, "section", "wide records");
  const tableHead = add(tableSection, "div", "card-head");
  const titleWrap = add(tableHead, "div", "card-head-left");
  add(titleWrap, "h2", "", t("coauthorColPair"));
  const countPill = add(titleWrap, "span", "pill-count", String(summary.pairs.length));
  countPill.setAttribute("role", "status");
  add(tableHead, "span", "muted", t("authorRoleNote"));

  const toolbar = add(tableSection, "div", "coauthor-toolbar");
  const search = add(toolbar, "input", "sample-search");
  search.type = "search";
  search.placeholder = t("coauthorSearch");
  search.setAttribute("aria-label", t("coauthorSearch"));
  const rightControls = add(toolbar, "div", "coauthor-toolbar-right");

  const visGrid = add(body, "div", "wide coauthor-vis-grid");
  body.insertBefore(visGrid, tableSection);
  const netCard = add(visGrid, "section", "");
  const netHead = add(netCard, "div", "card-head");
  add(add(netHead, "div", "card-head-left"), "h2", "", t("coauthorTopChart"));
  add(netHead, "span", "muted", t("coauthorNetHint"));
  renderCoauthorNetwork(doc, netCard, summary.pairs, drillPair, (authorName) => {
    search.value = search.value === authorName ? "" : authorName;
    renderRows();
    tableSection.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  });

  const donutCard = add(visGrid, "section", "");
  add(add(add(donutCard, "div", "card-head"), "div", "card-head-left"), "h2", "", t("coauthorTeamDist"));
  renderTeamDonut(doc, donutCard, summary.teamSizeBuckets, summary.collaborationRate);
  if (summary.collabCycleMedian !== null || summary.soloCycleMedian !== null) {
    const cmp = add(donutCard, "div", "coauthor-compare-strip");
    add(cmp, "strong", "", `${t("coauthorCompareCycle")}:`);
    add(cmp, "span", "", `${t("coauthorCollabCycle")} ${days(summary.collabCycleMedian)}`);
    add(cmp, "span", "muted", "·");
    add(cmp, "span", "", `${t("coauthorSoloCycle")} ${days(summary.soloCycleMedian)}`);
  }

  type PairRoleFilter = "all" | "firstLast" | "first" | "last";
  let roleFilter: PairRoleFilter = "all";
  const rerender = (update: () => void) => () => {
    update();
    renderRows();
  };
  let minShared = summary.repeatCollabPairs > 0 ? 2 : 1;
  const roleWrap = add(rightControls, "div", "year-presets");
  const roleBtns = new Map<PairRoleFilter, HTMLButtonElement>();
  for (const [role, labelKey] of [["all", "coauthorRoleAll"], ["firstLast", "coauthorRoleFirstLast"], ["first", "coauthorRoleFirst"], ["last", "coauthorRoleLast"]] as const) {
    const btn = add(roleWrap, "button", "year-preset", t(labelKey));
    btn.type = "button";
    btn.onclick = rerender(() => (roleFilter = role));
    roleBtns.set(role, btn);
  }
  const minWrap = add(rightControls, "div", "year-presets");
  const minBtns = new Map<number, HTMLButtonElement>();
  for (const [n, labelKey] of [[1, "authorMin1"], [2, "authorMin2"], [3, "authorMin3"]] as const) {
    const btn = add(minWrap, "button", "year-preset", t(labelKey));
    btn.type = "button";
    btn.onclick = rerender(() => (minShared = n));
    minBtns.set(n, btn);
  }

  let sortKey: CoauthorSortKey = "shared";
  let asc = false;
  const table = add(add(tableSection, "div", "coauthor-table-wrap"), "table", "coauthor-table");
  const headerRow = add(add(table, "thead", ""), "tr", "");
  const sortHeaders = new Map<CoauthorSortKey, { th: HTMLElement; label: string }>();
  for (const [labelKey, cls, sKey] of [
    ["coauthorColPair", "", null],
    ["coauthorColShared", "coauthor-num", "shared"],
    ["coauthorColJournals", "", "journals"],
    ["coauthorColCycle", "coauthor-num", "cycle"],
    ["coauthorColYears", "coauthor-num", "year"],
    ["coauthorColAction", "coauthor-num", null],
  ] as ReadonlyArray<[string, string, CoauthorSortKey | null]>) {
    const label = t(labelKey);
    const th = add(headerRow, "th", sKey ? `${cls} coauthor-th-sort`.trim() : cls, label);
    if (sKey) {
      th.onclick = rerender(() => ([asc, sortKey] = [sortKey === sKey ? !asc : sKey === "cycle", sKey]));
      sortHeaders.set(sKey, { th, label });
    }
  }
  const tbody = add(table, "tbody", "");
  const emptyMsg = add(tableSection, "p", "muted", t("coauthorNoMatch"));
  emptyMsg.hidden = true;

  function renderRows() {
    for (const [role, btn] of roleBtns)
      btn.setAttribute("aria-pressed", String(roleFilter === role));
    for (const [n, btn] of minBtns)
      btn.setAttribute("aria-pressed", String(minShared === n));
    for (const [k, { th, label }] of sortHeaders) {
      th.textContent = k === sortKey ? `${label} ${asc ? "▲" : "▼"}` : label;
      if (k === sortKey)
        th.setAttribute("aria-sort", asc ? "ascending" : "descending");
      else
        th.removeAttribute("aria-sort");
    }
    const query = search.value.trim().toLowerCase();
    const filtered = summary.pairs.filter(p => p.sharedPapers >= minShared && (roleFilter !== "firstLast" || p.firstLastPapers > 0) && (roleFilter !== "first" || p.hasFirstAuthor) && (roleFilter !== "last" || p.hasLastAuthor) && (!query || p.authorA.toLowerCase().includes(query) || p.authorB.toLowerCase().includes(query) || p.topJournals.some(j => j.name.toLowerCase().includes(query))));
    sortCoauthorPairs(filtered, sortKey, asc);
    onExportReady?.({ summary, pairs: filtered });
    countPill.textContent = String(filtered.length);
    tbody.replaceChildren();
    emptyMsg.hidden = filtered.length > 0;
    for (const pair of filtered) {
      const tr = add(tbody, "tr", "");
      const pairTd = add(tr, "td", "");
      add(pairTd, "div", "", `${pair.authorA} × ${pair.authorB}`);
      if (pair.isRepeat || pair.isCrossYear || pair.isCrossJournal) {
        const tags = add(pairTd, "div", "coauthor-tags");
        if (pair.isRepeat)
          add(tags, "span", "coauthor-tag", t("coauthorTagRepeat"));
        if (pair.isCrossYear)
          add(tags, "span", "coauthor-tag", t("coauthorTagCrossYear"));
        if (pair.isCrossJournal)
          add(tags, "span", "coauthor-tag", t("coauthorTagCrossJournal"));
      }
      add(tr, "td", "coauthor-num", String(pair.sharedPapers));
      const jText = pair.topJournals.length ? `${pair.journalCount} · ${pair.topJournals.slice(0, 2).map(j => `${j.name} (${j.count})`).join(", ")}` : "—";
      add(tr, "td", "coauthor-journal", jText).title = pair.topJournals.map(j => `${j.name} (${j.count})`).join(", ");
      const cycleTd = add(tr, "td", "coauthor-num");
      if (pair.medianCycleDays !== null) {
        const delta = pair.deltaVsBaseline !== null ? ` (${pair.deltaVsBaseline > 0 ? "+" : ""}${pair.deltaVsBaseline})` : "";
        add(cycleTd, "span", speedBadgeClass(pair.medianCycleDays), `${days(pair.medianCycleDays)}${delta}`);
      }
      else { cycleTd.textContent = "—"; }
      const ySpan = pair.firstYear && pair.latestYear ? (pair.firstYear === pair.latestYear ? pair.firstYear : `${pair.firstYear}–${pair.latestYear}`) : "—";
      add(tr, "td", "coauthor-num", ySpan);
      const viewBtn = add(add(tr, "td", "coauthor-num"), "button", "coauthor-view-btn", t("coauthorViewPapers"));
      viewBtn.type = "button";
      viewBtn.onclick = () => drillPair(pair);
    }
  }

  search.oninput = renderRows;
  renderRows();
}
