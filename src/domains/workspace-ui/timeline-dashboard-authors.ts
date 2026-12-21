import type { AuthorLookupProvider } from "../../services/authors/author-lookup";
import type { AuthorPaperCreator, AuthorPaperInput, AuthorSortKey, AuthorStatRow, AuthorStatsSummary } from "../../services/publication-timeline/author-stats";
import type { Rows } from "./submission-patterns";
import { summarizeAuthorAudit } from "../../services/authors/author-audit";
import { buildAuthorLookupURL } from "../../services/authors/author-lookup";
import { getPref } from "../../services/preferences/prefs";
import { computeAuthorStats, sortAuthorStats } from "../../services/publication-timeline/author-stats";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { svgEl } from "./timeline-dashboard-charts";

const AUTHOR_STYLE = `
.author-kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:10px}
.author-kpi{position:relative;overflow:hidden;background:var(--paper);border:1px solid var(--rule);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:3px;box-shadow:var(--shadow-xs)}
.author-kpi::before{content:"";position:absolute;top:0;left:0;right:0;height:3px;background:var(--kpi-color,var(--accent))}
.author-kpi-label,.author-kpi-sub{font-size:11.5px;color:var(--muted)}
.author-kpi-value{font-size:23px;font-weight:720;letter-spacing:-.025em;color:var(--text);line-height:1.15}
.author-audit-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 13px;border-radius:10px;background:var(--soft);border:1px solid var(--soft-border)}
.author-audit-left{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.author-audit-pill{border:1px solid var(--soft-border);background:var(--paper);border-radius:999px;padding:3px 10px;font-size:12px;font-weight:600;color:var(--warn)}
.author-audit-pill:hover{background:var(--tint);border-color:var(--tint-border);color:var(--text)}
.author-vis-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px}
@media(max-width:1050px){.author-vis-grid{grid-template-columns:1fr}}
.author-legend{display:flex;gap:10px;flex-wrap:wrap;font-size:11.5px;color:var(--muted)}
.author-legend-item,.author-name-wrap{display:inline-flex;align-items:center;gap:6px;min-width:0}
.author-dot{width:8px;height:8px;border-radius:3px;display:inline-block}
.author-bars{display:flex;flex-direction:column;gap:4px;margin-top:8px}
.author-bar-row{display:grid;grid-template-columns:24px minmax(125px,185px) 1fr 42px;align-items:center;gap:8px;border:0;background:transparent;padding:4px 7px;border-radius:8px;text-align:left;color:inherit}
.author-bar-row:hover{background:var(--tint)}
.author-rank{font-size:11px;font-weight:700;color:var(--subtle);text-align:center}
.author-rank-1{color:#d97706}.author-rank-2{color:#64748b}.author-rank-3{color:#b45309}
.author-avatar{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;font-size:10px;font-weight:700;color:#fff;flex:none}
.author-bar-name{font-size:12.5px;font-weight:540;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.author-stack-track{height:11px;background:var(--surface-2);border-radius:6px;overflow:hidden;display:flex;gap:1px}
.author-seg{height:100%}.author-seg-first{background:var(--accent)}.author-seg-last{background:var(--accent-3)}.author-seg-co{background:var(--accent-2)}
.author-bar-count,.author-num{font-size:12px;font-weight:640;text-align:right!important;white-space:nowrap;font-variant-numeric:tabular-nums}
.author-heat-wrap,.author-table-wrap{overflow:auto;margin-top:8px}
.author-heat-svg{width:100%;height:auto;display:block}
.author-toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:8px}
.author-toolbar-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.author-table{width:100%;border-collapse:collapse;font-size:12.5px}
.author-table th{position:sticky;top:0;z-index:2;background:var(--paper);border-bottom:1px solid var(--rule-strong);padding:8px 9px;text-align:left;font-weight:640;color:var(--muted);white-space:nowrap}
.author-th-sort{cursor:pointer;user-select:none}
.author-th-sort:hover,.author-th-sort[aria-sort]{color:var(--accent)}
.author-table td{padding:7px 9px;border-bottom:1px solid var(--rule);vertical-align:middle}
.author-table tr:hover td{background:var(--surface)}
.author-mini-stack{display:flex;width:64px;height:5px;border-radius:999px;overflow:hidden;background:var(--surface-2);gap:1px;margin-top:3px}
.author-role-pills{display:inline-flex;gap:4px;align-items:center}
.author-rpill{padding:1px 6px;border-radius:6px;font-size:11px;font-weight:650;min-width:20px;text-align:center}
.author-rpill-f{background:var(--tint);color:var(--accent)}.author-rpill-l{background:rgba(139,92,246,.14);color:var(--accent-3)}.author-rpill-c{background:var(--ok-soft);color:var(--accent-2)}
.author-journal{max-width:210px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted)}
.author-trend{display:inline-block;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:620;white-space:nowrap}
.author-trend-rising{background:var(--ok-soft);color:var(--ok)}.author-trend-steady{background:var(--tint);color:var(--accent)}.author-trend-declining{background:var(--soft);color:var(--warn)}.author-trend-new{background:var(--surface-2);color:var(--muted)}
.author-actions{display:inline-flex;align-items:center;gap:4px}
.author-view-btn{padding:3px 7px;font-size:11.5px;border-radius:7px}
.author-view-primary{background:var(--tint);border-color:var(--tint-border);color:var(--accent);font-weight:600}
`;

const AVATAR_COLORS = ["#2f6fed", "#0ea598", "#8b5cf6", "#e11d48", "#d97706", "#0284c7", "#10b981", "#6366f1"];
const avatarColor = (name: string) => AVATAR_COLORS[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % AVATAR_COLORS.length];
function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.length >= 2 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
}

function extractItemCreators(libraryID: number, itemKey: string): AuthorPaperCreator[] {
  try {
    const item = Zotero.Items.getByLibraryAndKey?.(libraryID, itemKey);
    const creators = item && !item.deleted ? item.getCreators?.() : null;
    return Array.isArray(creators) ? creators : [];
  }
  catch { return []; }
}

function renderActivityHeatmap(doc: Document, container: HTMLElement, authors: AuthorStatRow[], onDrill: (author: AuthorStatRow) => void) {
  container.replaceChildren();
  const years = [...new Set(authors.flatMap(a => Object.keys(a.yearCounts)))].sort().slice(-10);
  if (!years.length || !authors.length)
    return;
  const maxCount = Math.max(1, ...authors.flatMap(a => years.map(y => a.yearCounts[y] || 0)));
  const labelW = 110;
  const cellW = 28;
  const cellH = 22;
  const gap = 4;
  const topPad = 22;
  const svg = svgEl(doc, "svg", { viewBox: `0 0 ${labelW + years.length * (cellW + gap) + 8} ${topPad + authors.length * (cellH + gap) + 6}`, class: "author-heat-svg", role: "img" });
  years.forEach((year, ci) => {
    const text = svgEl(doc, "text", { "x": String(labelW + ci * (cellW + gap) + cellW / 2), "y": "13", "text-anchor": "middle", "font-size": "10", "fill": "var(--muted)" });
    text.textContent = year.slice(-2);
    svg.append(text);
  });
  authors.forEach((author, ri) => {
    const y = topPad + ri * (cellH + gap);
    const label = svgEl(doc, "text", { "x": String(labelW - 8), "y": String(y + 14), "text-anchor": "end", "font-size": "11", "fill": "var(--text)", "style": "cursor:pointer" });
    label.textContent = author.displayName.length > 13 ? `${author.displayName.slice(0, 12)}…` : author.displayName;
    label.addEventListener("click", () => onDrill(author));
    svg.append(label);
    years.forEach((year, ci) => {
      const count = author.yearCounts[year] || 0;
      const ratio = count / maxCount;
      const fill = !count ? "var(--surface-2)" : ratio >= 0.75 ? "var(--accent)" : ratio >= 0.4 ? "color-mix(in srgb, var(--accent) 62%, var(--surface-2))" : "color-mix(in srgb, var(--accent) 32%, var(--surface-2))";
      const rect = svgEl(doc, "rect", { x: String(labelW + ci * (cellW + gap)), y: String(y), width: String(cellW), height: String(cellH), rx: "5", fill, style: count ? "cursor:pointer" : "cursor:default" });
      const tip = svgEl(doc, "title", {});
      tip.textContent = `${author.displayName} · ${year}: ${count}`;
      rect.append(tip);
      if (count) {
        rect.addEventListener("click", () => onDrill(author));
        const num = svgEl(doc, "text", { "x": String(labelW + ci * (cellW + gap) + cellW / 2), "y": String(y + 14), "text-anchor": "middle", "font-size": "10", "font-weight": "650", "fill": ratio >= 0.55 ? "#ffffff" : "var(--text)", "style": "pointer-events:none" });
        num.textContent = String(count);
        svg.append(rect, num);
      }
      else { svg.append(rect); }
    });
  });
  container.append(svg);
}

export function renderAuthorsSection(body: HTMLElement, libraryID: number, rows: Rows, days: (v: number | null) => string, onDrill: (items: Rows, label: string) => void, onExportReady?: (data: { summary: AuthorStatsSummary; rows: AuthorStatRow[] } | null) => void) {
  const doc = body.ownerDocument!;
  add(body, "style", "", AUTHOR_STYLE);
  const rowByKey = new Map(rows.map(r => [r.entry.itemKey, r]));
  const inputs: AuthorPaperInput[] = rows.map(row => ({ itemKey: row.entry.itemKey, journal: row.entry.journalTitle || "", year: row.year, span: row.span, creators: extractItemCreators(libraryID, row.entry.itemKey) }));
  const summary = computeAuthorStats(inputs);
  if (!summary.totalAuthors) {
    onExportReady?.(null);
    const emptyCard = add(body, "section", "wide");
    add(add(add(emptyCard, "div", "card-head"), "div", "card-head-left"), "h2", "", t("authorTitle"));
    add(emptyCard, "p", "muted", t("authorEmpty"));
    return;
  }

  const drillKeys = (keys: string[], label: string) => {
    const matched = [...new Set(keys)].map(k => rowByKey.get(k)).filter((x): x is Rows[number] => Boolean(x));
    if (matched.length)
      onDrill(matched, label);
  };
  const drillAuthor = (a: AuthorStatRow) => drillKeys(a.itemKeys, a.displayName);

  if (getPref("authors.stats.showAuditBanner" as any, true) !== false) {
    const audit = summarizeAuthorAudit(inputs.map(input => ({ ...input, itemType: String((Zotero.Items.getByLibraryAndKey?.(libraryID, input.itemKey) || undefined)?.itemType || "") || undefined })));
    const issueDefs: Array<[string, number, string]> = [
      ["missing", audit.missingCount, "authorAuditMissing"],
      ["initials-only", audit.initialsOnlyCount, "authorAuditInitials"],
      ["duplicate-in-item", audit.duplicateInItemCount, "authorAuditDuplicate"],
      ["single-field-person", audit.singleFieldCount, "authorAuditSingle"],
    ];
    const active = issueDefs.filter(([, count]) => count > 0);
    if (active.length) {
      const bar = add(body, "div", "wide author-audit-bar");
      const left = add(bar, "div", "author-audit-left");
      add(left, "strong", "", t("authorAuditTitle"));
      for (const [kind, count, labelKey] of active) {
        const matched = audit.findings.filter(f => f.kind === kind);
        const keys = [...new Set(matched.map(f => f.itemKey))];
        const pill = add(left, "button", "author-audit-pill", `${t(labelKey)} ${count} (${keys.length})`);
        pill.type = "button";
        const sampleNames = [...new Set(matched.map(f => f.detail).filter(Boolean))];
        if (sampleNames.length)
          pill.title = sampleNames.slice(0, 12).join(" · ") + (sampleNames.length > 12 ? ` (+${sampleNames.length - 12})` : "");
        pill.onclick = () => drillKeys(keys, t(labelKey));
      }
    }
  }

  const kpiSection = add(body, "section", "wide");
  const kpiHead = add(kpiSection, "div", "card-head");
  add(add(kpiHead, "div", "card-head-left"), "h2", "", t("authorTitle"));
  add(kpiHead, "span", "muted", t("authorRoleNote"));
  const kpiGrid = add(kpiSection, "div", "author-kpi-grid");
  for (const [labelKey, value, sub, color] of [
    ["authorTotal", String(summary.totalAuthors), summary.topAuthor ? `TOP: ${summary.topAuthor.displayName} (${summary.topAuthor.totalPapers})` : "", "var(--accent)"],
    ["authorPapers", String(summary.totalPapers), `${t("authorTrendRising")}: ${summary.risingAuthors}`, "var(--accent-2)"],
    ["authorMulti", String(summary.multiPaperAuthors), `${Math.round((summary.multiPaperAuthors / Math.max(1, summary.totalAuthors)) * 100)}% · ${t("authorColLead")} ${summary.avgLeadRatio}%`, "var(--accent-3)"],
    ["authorAvg", String(summary.avgAuthorsPerPaper), summary.latestLibraryYear ? `${summary.latestLibraryYear}` : "", "var(--warn)"],
  ] as const) {
    const card = add(kpiGrid, "div", "author-kpi");
    card.style.setProperty("--kpi-color", color);
    add(card, "span", "author-kpi-label", t(labelKey));
    add(card, "strong", "author-kpi-value", value);
    if (sub)
      add(card, "span", "author-kpi-sub", sub);
  }

  const visGrid = add(body, "div", "wide author-vis-grid");
  const chartSection = add(visGrid, "section", "");
  const chartHead = add(chartSection, "div", "card-head");
  add(add(chartHead, "div", "card-head-left"), "h2", "", t("authorTopChart"));
  const legend = add(chartHead, "div", "author-legend");
  for (const [color, key] of [["var(--accent)", "authorColFirst"], ["var(--accent-3)", "authorColLast"], ["var(--accent-2)", "authorColCo"]] as const) {
    const item = add(legend, "span", "author-legend-item");
    add(item, "span", "author-dot").style.background = color;
    item.append(doc.createTextNode(t(key)));
  }
  const bars = add(chartSection, "div", "author-bars");

  const heatSection = add(visGrid, "section", "");
  const heatHead = add(heatSection, "div", "card-head");
  add(add(heatHead, "div", "card-head-left"), "h2", "", t("authorColYears"));
  add(heatHead, "span", "muted", t("authorTopNote"));
  const heatWrap = add(heatSection, "div", "author-heat-wrap");

  const tableSection = add(body, "section", "wide records");
  const tableHead = add(tableSection, "div", "card-head");
  const titleWrap = add(tableHead, "div", "card-head-left");
  add(titleWrap, "h2", "", t("authorTitle"));
  const countPill = add(titleWrap, "span", "pill-count", String(summary.totalAuthors));
  countPill.setAttribute("role", "status");

  const toolbar = add(tableSection, "div", "author-toolbar");
  const search = add(toolbar, "input", "sample-search");
  search.type = "search";
  search.placeholder = t("authorSearch");
  search.setAttribute("aria-label", t("authorSearch"));
  const rightControls = add(toolbar, "div", "author-toolbar-right");
  type RoleFilter = "all" | "first" | "last" | "co";
  let roleFilter: RoleFilter = "all";
  const rerender = (update: () => void) => () => {
    update();
    renderAll();
  };
  const prefMin = Number(getPref("authors.stats.minPapers" as any, 1) || 1);
  let minPapers = prefMin >= 3 ? 3 : prefMin === 2 ? 2 : 1;
  if (minPapers > 1 && !summary.authors.some(a => a.totalPapers >= minPapers))
    minPapers = 1;
  const roleWrap = add(rightControls, "div", "year-presets");
  const roleBtns = new Map<RoleFilter, HTMLButtonElement>();
  for (const [role, labelKey] of [["all", "authorRoleAll"], ["first", "authorRoleFirst"], ["last", "authorRoleLast"], ["co", "authorRoleCo"]] as const) {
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
    btn.onclick = rerender(() => (minPapers = n));
    minBtns.set(n, btn);
  }

  let sortKey: AuthorSortKey = "total";
  let asc = false;
  const table = add(add(tableSection, "div", "author-table-wrap"), "table", "author-table");
  const headerRow = add(add(table, "thead", ""), "tr", "");
  const sortHeaders = new Map<AuthorSortKey, { th: HTMLElement; label: string }>();
  for (const [labelKey, cls, sKey] of [
    ["authorColName", "", null],
    ["authorColTotal", "author-num", "total"],
    ["authorColRoles", "author-num", "first"],
    ["authorColLead", "author-num", "lead"],
    ["authorColTrend", "", null],
    ["authorColJournals", "", null],
    ["authorColCycle", "author-num", "cycle"],
    ["authorColYears", "author-num", "year"],
    ["authorColAction", "author-num", null],
  ] as ReadonlyArray<[string, string, AuthorSortKey | null]>) {
    const label = t(labelKey);
    const th = add(headerRow, "th", sKey ? `${cls} author-th-sort`.trim() : cls, label);
    if (sKey) {
      th.onclick = rerender(() => ([asc, sortKey] = [sortKey === sKey ? !asc : sKey === "cycle", sKey]));
      sortHeaders.set(sKey, { th, label });
    }
  }
  const tbody = add(table, "tbody", "");
  const emptyMsg = add(tableSection, "p", "muted", t("authorNoMatch"));
  emptyMsg.hidden = true;
  const labelMap: Record<AuthorLookupProvider, string> = { scholar: "Scholar", openalex: "OpenAlex", orcid: "ORCID", cnki: "CNKI" };
  const toProv = (raw: unknown): AuthorLookupProvider | null => (raw === "scholar" || raw === "openalex" || raw === "orcid" || raw === "cnki" ? raw : null);
  const primary = toProv(getPref("authors.lookup.provider" as any, "scholar")) ?? "scholar";
  const secondary = toProv(getPref("authors.lookup.secondary" as any, "openalex"));
  const providers = secondary && secondary !== primary ? [primary, secondary] : [primary];
  function renderAll() {
    for (const [role, btn] of roleBtns)
      btn.setAttribute("aria-pressed", String(roleFilter === role));
    for (const [n, btn] of minBtns)
      btn.setAttribute("aria-pressed", String(minPapers === n));
    for (const [k, { th, label }] of sortHeaders) {
      th.textContent = k === sortKey ? `${label} ${asc ? "▲" : "▼"}` : label;
      if (k === sortKey)
        th.setAttribute("aria-sort", asc ? "ascending" : "descending");
      else
        th.removeAttribute("aria-sort");
    }
    const query = search.value.trim().toLowerCase();
    const filtered = summary.authors.filter(a => a.totalPapers >= minPapers && (roleFilter !== "first" || a.firstAuthorCount > 0) && (roleFilter !== "last" || a.lastAuthorCount > 0) && (roleFilter !== "co" || a.coAuthorCount > 0) && (!query || a.displayName.toLowerCase().includes(query) || a.topJournals.some(j => j.name.toLowerCase().includes(query))));
    sortAuthorStats(filtered, sortKey, asc);
    onExportReady?.({ summary, rows: filtered });
    countPill.textContent = String(filtered.length);

    bars.replaceChildren();
    const top12 = filtered.slice(0, 12);
    const maxP = Math.max(1, top12[0]?.totalPapers || 1);
    top12.forEach((author, idx) => {
      const rowBtn = add(bars, "button", "author-bar-row");
      rowBtn.type = "button";
      add(rowBtn, "span", `author-rank${idx < 3 ? ` author-rank-${idx + 1}` : ""}`, `#${idx + 1}`);
      const nw = add(rowBtn, "span", "author-name-wrap");
      add(nw, "span", "author-avatar", initials(author.displayName)).style.background = avatarColor(author.displayName);
      add(nw, "span", "author-bar-name", author.displayName).title = `${author.displayName} (${author.firstAuthorCount}/${author.lastAuthorCount}/${author.coAuthorCount})`;
      const track = add(rowBtn, "span", "author-stack-track");
      const scale = (author.totalPapers / maxP) * 100;
      const tot = Math.max(1, author.totalPapers);
      for (const [cnt, cls] of [[author.firstAuthorCount, "author-seg-first"], [author.lastAuthorCount, "author-seg-last"], [author.coAuthorCount, "author-seg-co"]] as const) {
        if (cnt)
          add(track, "span", `author-seg ${cls}`).style.width = `${Math.max(2, (cnt / tot) * scale)}%`;
      }
      add(rowBtn, "span", "author-bar-count", String(author.totalPapers));
      rowBtn.onclick = () => drillAuthor(author);
    });
    renderActivityHeatmap(doc, heatWrap, filtered.slice(0, 10), drillAuthor);

    tbody.replaceChildren();
    emptyMsg.hidden = filtered.length > 0;
    for (const author of filtered) {
      const tr = add(tbody, "tr", "");
      const nw = add(add(tr, "td", ""), "div", "author-name-wrap");
      add(nw, "span", "author-avatar", initials(author.displayName)).style.background = avatarColor(author.displayName);
      const col = add(nw, "div", "");
      add(col, "div", "", author.displayName);
      const mini = add(col, "div", "author-mini-stack");
      const tot = Math.max(1, author.totalPapers);
      for (const [cnt, cls] of [[author.firstAuthorCount, "author-seg-first"], [author.lastAuthorCount, "author-seg-last"], [author.coAuthorCount, "author-seg-co"]] as const) {
        if (cnt)
          add(mini, "span", `author-seg ${cls}`).style.width = `${(cnt / tot) * 100}%`;
      }
      add(tr, "td", "author-num", String(author.totalPapers));
      const rp = add(add(tr, "td", "author-num"), "span", "author-role-pills");
      add(rp, "span", "author-rpill author-rpill-f", String(author.firstAuthorCount));
      add(rp, "span", "author-rpill author-rpill-l", String(author.lastAuthorCount));
      add(rp, "span", "author-rpill author-rpill-c", String(author.coAuthorCount));
      add(tr, "td", "author-num", `${author.leadRatio}%`);
      const trendKey = author.trend === "rising" ? "authorTrendRising" : author.trend === "steady" ? "authorTrendSteady" : author.trend === "declining" ? "authorTrendDeclining" : "authorTrendNew";
      add(add(tr, "td", ""), "span", `author-trend author-trend-${author.trend}`, t(trendKey));
      const jText = author.topJournals.length ? `${author.journalCount} (${author.topJournalShare}%) · ${author.topJournals[0].name}` : "—";
      add(tr, "td", "author-journal", jText).title = author.topJournals.map(j => `${j.name} (${j.count})`).join(", ");
      const cycleTd = add(tr, "td", "author-num", author.medianCycleDays !== null ? days(author.medianCycleDays) : "—");
      if (author.fastestCycleDays !== null && author.slowestCycleDays !== null)
        cycleTd.title = `${author.fastestCycleDays}–${author.slowestCycleDays}`;
      const yBase = author.firstYear && author.latestYear ? (author.firstYear === author.latestYear ? author.firstYear : `${author.firstYear}–${author.latestYear}`) : "—";
      add(tr, "td", "author-num", author.peakYear && author.peakCount > 1 ? `${yBase} ★${author.peakYear}` : yBase);
      const actions = add(add(tr, "td", "author-num"), "span", "author-actions");
      for (const prov of providers) {
        const btn = add(actions, "button", "author-view-btn", labelMap[prov]);
        btn.type = "button";
        btn.title = `${labelMap[prov]}: ${author.displayName}`;
        btn.onclick = () => {
          const url = buildAuthorLookupURL(prov, author.displayName);
          if (url)
            Zotero.launchURL?.(url);
        };
      }
      const viewBtn = add(actions, "button", "author-view-btn author-view-primary", t("authorViewPapers"));
      viewBtn.type = "button";
      viewBtn.onclick = () => drillAuthor(author);
    }
  }

  search.oninput = renderAll;
  renderAll();
}
