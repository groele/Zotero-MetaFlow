import type { AuthorScopeOption, LoadedAuthorScope, ScopedAuthorPaper } from "../../services/authors/author-scope-loader";
import type { AuthorPaperCreator, AuthorPaperInput, AuthorStatRow, AuthorStatsSummary } from "../../services/publication-timeline/author-stats";
import type { Rows } from "./submission-patterns";
import { classifyTimelineRowCycle } from "../../services/authors/author-attribution";
import { summarizeAuthorAudit } from "../../services/authors/author-audit";
import { buildNoTimelineDrillRow } from "../../services/authors/author-scope-loader";
import { getPref } from "../../services/preferences/prefs";
import { add, t } from "../../services/publication-timeline/timeline-view";

const AVATAR_COLORS = ["#2f6fed", "#0ea598", "#8b5cf6", "#e11d48", "#d97706", "#0284c7", "#10b981", "#6366f1"];

export function avatarColor(name: string) {
  return AVATAR_COLORS[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % AVATAR_COLORS.length];
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.length >= 2 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
}

export function extractAuthorItemMeta(libraryID: number, itemKey: string): { creators: AuthorPaperCreator[]; itemType?: string; doi?: string; title?: string } {
  try {
    const item = Zotero.Items.getByLibraryAndKey?.(libraryID, itemKey);
    if (!item || item.deleted)
      return { creators: [] };
    const creators = item.getCreators?.();
    const doi = typeof item.getField === "function" ? String(item.getField("DOI") || "").trim() : "";
    const title = typeof item.getField === "function" ? String(item.getField("title") || "").trim() : "";
    return {
      creators: Array.isArray(creators) ? creators : [],
      itemType: String(item.itemType || "") || undefined,
      doi: doi || undefined,
      title: title || undefined,
    };
  }
  catch { return { creators: [] }; }
}

export function syncFallbackScope(libraryID: number, rows: Rows): LoadedAuthorScope {
  const lib = Zotero.Libraries?.get?.(libraryID);
  const libName = lib ? String(lib.name || "").trim() : "";
  const papers: ScopedAuthorPaper[] = rows.map((row) => {
    const meta = extractAuthorItemMeta(libraryID, row.entry.itemKey);
    const cycle = classifyTimelineRowCycle(row);
    const year = /^\d{4}$/.test(row.year) ? row.year : "";
    return {
      libraryID,
      itemKey: row.entry.itemKey,
      itemType: meta.itemType || row.entry.itemType,
      title: meta.title || "",
      doi: meta.doi || row.entry.doi,
      journal: row.entry.journalTitle || "",
      year,
      yearSource: year ? "timeline" : "missing",
      hasTimeline: true,
      span: row.span,
      exactCycleDays: cycle.exactCycleDays,
      cycleKind: cycle.cycleKind,
      creators: meta.creators,
    };
  });
  return { libraryID, collectionID: null, scopeLabel: libName || t("all"), scopeKind: "timeline-only", totalRegularBeforeFilter: papers.length, papersWithTimeline: papers.length, papersWithoutTimeline: 0, papers };
}

export function drillScopedKeys(
  keys: readonly string[],
  label: string,
  rowByKey: ReadonlyMap<string, Rows[number]>,
  paperByKey: ReadonlyMap<string, ScopedAuthorPaper>,
  onDrill: (items: Rows, label: string) => void,
) {
  const matched: Rows = [];
  for (const k of new Set(keys)) {
    const existing = rowByKey.get(k);
    if (existing)
      matched.push(existing);
    else if (paperByKey.has(k))
      matched.push(buildNoTimelineDrillRow(paperByKey.get(k)!) as Rows[number]);
  }
  if (matched.length)
    onDrill(matched, label);
}

export function renderScopeBar(
  parent: HTMLElement,
  scope: LoadedAuthorScope,
  collections: readonly AuthorScopeOption[],
  collectionID: number | null,
  onSelectCollection: (id: number | null) => void,
) {
  const bar = add(parent, "div", "wide author-scope-bar");
  const left = add(bar, "div", "author-scope-left");
  const kindKey = scope.scopeKind === "collection" ? "authorScopeCollection" : scope.scopeKind === "library" ? "authorScopeLibrary" : "authorScopeTimelineOnly";
  add(left, "span", "author-badge author-badge-verified", t(kindKey));
  add(left, "strong", "", scope.scopeLabel);
  add(left, "span", "muted", `${t("authorScopeWithTimeline")} ${scope.papersWithTimeline} · ${t("authorScopeNoTimeline")} ${scope.papersWithoutTimeline}`);
  if (collections.length) {
    const sel = add(bar, "select", "author-scope-select");
    sel.setAttribute("aria-label", t("authorScopePicker"));
    add(sel, "option", "", t("authorScopeEntireLibrary")).value = "";
    for (const col of collections)
      add(sel, "option", "", `${"  ".repeat(Math.min(col.depth, 4))}${col.name}`).value = String(col.collectionID);
    sel.value = collectionID === null ? "" : String(collectionID);
    sel.onchange = () => onSelectCollection(sel.value ? Number(sel.value) : null);
  }
}

export function renderAuthorKpiCards(parent: HTMLElement, summary: AuthorStatsSummary, scopeSummary?: string) {
  const kpiGrid = add(parent, "div", "author-kpi-grid");
  const cov = summary.coverage;
  const scopeSub = cov.papersWithoutTimeline > 0
    ? `${t("authorScopeWithTimeline")} ${cov.papersWithTimeline} · ${t("authorScopeNoTimeline")} ${cov.papersWithoutTimeline}`
    : `${t("authorTrendRising")}: ${summary.risingAuthors}`;
  for (const [labelKey, value, sub, color] of [
    ["authorTotal", String(summary.totalAuthors), summary.topAuthor ? `TOP: ${summary.topAuthor.displayName} (${summary.topAuthor.totalPapers})` : "", "var(--accent)"],
    ["authorPapers", `${summary.totalPapers} / ${cov.scopedPapers}`, scopeSummary ? `${scopeSummary} · ${scopeSub}` : scopeSub, "var(--accent-2)"],
    ["authorMulti", String(summary.multiPaperAuthors), `${Math.round((summary.multiPaperAuthors / Math.max(1, summary.totalAuthors)) * 100)}% · ${t("authorColLead")} ${summary.avgLeadRatio}%`, "var(--accent-3)"],
    ["authorAvg", String(summary.avgAuthorsPerPaper), summary.latestLibraryYear ? `${summary.latestLibraryYear}` : t("authorMissingYear"), "var(--warn)"],
  ] as const) {
    const card = add(kpiGrid, "div", "author-kpi");
    card.style.setProperty("--kpi-color", color);
    add(card, "span", "author-kpi-label", t(labelKey));
    add(card, "strong", "author-kpi-value", value);
    if (sub)
      add(card, "span", "author-kpi-sub", sub);
  }
}

export function renderAuditBanner(body: HTMLElement, inputs: readonly AuthorPaperInput[], drillKeys: (keys: string[], label: string) => void) {
  if (getPref("authors.stats.showAuditBanner" as any, true) === false)
    return;
  const audit = summarizeAuthorAudit(inputs.map(input => ({ itemKey: input.itemKey, itemType: input.itemType, creators: input.creators })));
  const active: Array<[string, number, string]> = ([
    ["missing", audit.missingCount, "authorAuditMissing"],
    ["initials-only", audit.initialsOnlyCount, "authorAuditInitials"],
    ["duplicate-in-item", audit.duplicateInItemCount, "authorAuditDuplicate"],
    ["single-field-person", audit.singleFieldCount, "authorAuditSingle"],
  ] as Array<[string, number, string]>).filter(([, count]) => count > 0);
  if (!active.length)
    return;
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

export function renderCoverageStrip(
  parent: HTMLElement,
  summary: AuthorStatsSummary,
  missingAuthorKeys: string[],
  days: (v: number | null) => string,
  onDrillKeys: (keys: string[], label: string) => void,
) {
  const cov = summary.coverage;
  const grid = add(parent, "div", "author-coverage-grid");
  const addCard = (title: string, value: string, pct: number, color: string, metaText: string, action?: { label: string; onClick: () => void }) => {
    const card = add(grid, "div", "author-cov-card");
    const top = add(card, "div", "author-cov-top");
    add(top, "span", "muted", title);
    add(top, "span", "author-cov-val", value);
    const fill = add(add(card, "div", "author-cov-bar"), "div", "author-cov-fill");
    fill.style.setProperty("--cov-color", color);
    fill.style.width = `${Math.max(pct > 0 ? 4 : 0, Math.min(100, pct))}%`;
    const meta = add(card, "div", "author-cov-meta");
    add(meta, "span", "", metaText);
    if (action) {
      const btn = add(meta, "button", "author-cov-link", action.label);
      btn.type = "button";
      btn.onclick = action.onClick;
    }
  };
  addCard(
    t("authorCoverageAuthors"),
    `${cov.papersWithAuthors} / ${cov.scopedPapers} (${cov.authorCoveragePct}%)`,
    cov.authorCoveragePct,
    "var(--accent)",
    `${t("authorCoverageMissing")} ${cov.papersMissingAuthors} · ${t("authorMissingYear")} ${cov.papersMissingYear}`,
    missingAuthorKeys.length ? { label: `${t("authorAuditMissing")} (${missingAuthorKeys.length})`, onClick: () => onDrillKeys(missingAuthorKeys, t("authorAuditMissing")) } : undefined,
  );
  addCard(
    t("authorCoverageCorr"),
    `${cov.papersWithVerifiedCorresponding} / ${cov.papersWithAuthors} (${cov.correspondingCoveragePct}%)`,
    cov.correspondingCoveragePct,
    "var(--ok)",
    `${t("authorCoverageUnverified")} ${cov.papersMissingCorresponding} · ${t("authorInstCoverage")} ${cov.institutionCoveragePct}% · ${t("authorCoverageSource")}`,
  );
  const exactText = cov.exactCyclePapers > 0 && cov.exactCycleMedianDays !== null
    ? `${days(cov.exactCycleMedianDays)} · IQR ${cov.exactCycleQ1Days ?? "—"}–${cov.exactCycleQ3Days ?? "—"}`
    : t("authorDetailCycleEmpty");
  addCard(
    t("authorCoverageCycle"),
    `n = ${cov.exactCyclePapers} / ${cov.papersWithAuthors} (${cov.exactCycleCoveragePct}%)`,
    cov.exactCycleCoveragePct,
    "var(--accent-3)",
    `${exactText} · ${t("authorFallbackExcluded")} ${cov.fallbackCyclePapers} · ${t("authorMissingCycle")} ${cov.missingCyclePapers}`,
  );
}

export function renderAuthorTableRows(
  tbody: HTMLElement,
  moreWrap: HTMLElement,
  authors: readonly AuthorStatRow[],
  options: {
    selectedAuthorKey: string | null;
    limit: number;
    days: (v: number | null) => string;
    onShowMore: () => void;
    onToggleAuthor: (author: AuthorStatRow) => void;
    onDrillKeys: (keys: string[], label: string) => void;
  },
) {
  tbody.replaceChildren();
  moreWrap.replaceChildren();
  for (const author of authors.slice(0, options.limit)) {
    const isSel = author.key === options.selectedAuthorKey;
    const tr = add(tbody, "tr", isSel ? "is-selected" : "");
    const nw = add(add(tr, "td", ""), "div", "author-name-wrap");
    add(nw, "span", "author-avatar", initials(author.displayName)).style.background = avatarColor(author.displayName);
    add(nw, "span", "", author.verifiedOrcid ? `${author.displayName} · ORCID` : author.displayName);
    add(tr, "td", "author-num", String(author.totalPapers));
    add(tr, "td", "author-num", author.fractionalPapers.toFixed(2).replace(/\.?0+$/, ""));
    const rp = add(add(tr, "td", "author-num"), "span", "author-role-pills");
    add(rp, "span", "author-rpill author-rpill-s", String(author.soloPaperCount));
    add(rp, "span", "author-rpill author-rpill-f", String(author.firstMultiAuthorCount));
    add(rp, "span", "author-rpill author-rpill-c", String(author.coAuthorCount));
    add(rp, "span", "author-rpill author-rpill-l", String(author.lastAuthorCount));
    const corrTd = add(tr, "td", "author-num");
    if (author.verifiedCorrespondingCount > 0)
      add(corrTd, "span", "author-rpill author-rpill-v", `✓${author.verifiedCorrespondingCount}`);
    else
      corrTd.textContent = "—";
    const jText = author.topJournals.length ? `${author.journalCount} · ${author.topJournals[0].name}` : "—";
    add(tr, "td", "author-journal", jText).title = author.topJournals.map(j => `${j.name} (${j.count})`).join(", ");
    const cycleTd = add(tr, "td", "author-num");
    if (author.medianCycleDays !== null) {
      add(cycleTd, "span", "", options.days(author.medianCycleDays));
      add(cycleTd, "span", "author-cycle-sub", `n=${author.cycleCount}`);
    }
    else {
      cycleTd.textContent = "—";
    }
    const yBase = author.firstYear && author.latestYear ? (author.firstYear === author.latestYear ? author.firstYear : `${author.firstYear}–${author.latestYear}`) : "—";
    add(tr, "td", "author-num", yBase);
    const actions = add(add(tr, "td", "author-num"), "span", "author-actions");
    const detailBtn = add(actions, "button", isSel ? "author-view-btn author-view-primary" : "author-view-btn", t(isSel ? "authorDetailClose" : "authorDetailInspect"));
    detailBtn.type = "button";
    detailBtn.setAttribute("aria-expanded", String(isSel));
    detailBtn.onclick = () => options.onToggleAuthor(author);
    const viewBtn = add(actions, "button", "author-view-btn author-view-primary", t("authorViewPapers"));
    viewBtn.type = "button";
    viewBtn.onclick = () => options.onDrillKeys(author.itemKeys, author.displayName);
  }
  if (authors.length > options.limit) {
    const moreBtn = add(moreWrap, "button", "author-view-btn", `${t("more")} (${options.limit} / ${authors.length})`);
    moreBtn.type = "button";
    moreBtn.onclick = options.onShowMore;
  }
}

export function addToggleGroup<T extends string | number>(parent: HTMLElement, cls: string, defs: ReadonlyArray<readonly [T, string]>, onPick: (v: T) => void) {
  const wrap = add(parent, "div", cls);
  const map = new Map<T, HTMLButtonElement>();
  for (const [val, key] of defs) {
    const btn = add(wrap, "button", "year-preset", t(key));
    btn.type = "button";
    btn.onclick = () => onPick(val);
    map.set(val, btn);
  }
  return map;
}
