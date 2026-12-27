import type { AuthorAnalysis } from "../../services/authors/author-analysis";
import type { AuthorLookupProvider } from "../../services/authors/author-lookup";
import type { ResearchMetadataExtraction } from "../../services/metadata/research-metadata";
import type { AuthorCreditMode, AuthorSortKey, AuthorStatRow, AuthorStatsSummary } from "../../services/publication-timeline/author-stats";
import type { AuthorViewContext } from "./author-analysis-view";
import type { IdentityFilter, RoleFilter } from "./author-filter";
import type { Rows } from "./submission-patterns";
import { summarizeAuthorProfile } from "../../services/authors/author-profile";
import { listLibraryCollections } from "../../services/authors/author-scope-loader";
import { getPref } from "../../services/preferences/prefs";
import { computeInstitutionComparison, computeJournalComparison } from "../../services/publication-timeline/author-group-stats";
import { sortAuthorStats } from "../../services/publication-timeline/author-stats";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { authorAnalysisView } from "./author-analysis-view";
import { authorSortHeaders, filterAuthors, filterText, renderIdentityFilters } from "./author-filter";
import { authorFilterStyle } from "./author-filter-style";
import { appendAuthorWorks } from "./author-works";
import { renderAuthorDetailCard } from "./timeline-dashboard-author-detail";
import { renderAlignedRoleBars, renderInstitutionComparisonPanel, renderJournalComparisonPanel, renderMultiAuthorHeatmap } from "./timeline-dashboard-author-groups";
import { addToggleGroup, avatarColor, drillScopedKeys, initials, renderAuditBanner, renderAuthorKpiCards, renderAuthorTableRows, renderCoverageStrip, renderScopeBar } from "./timeline-dashboard-author-panels";
import { AUTHOR_STYLE, COAUTHOR_STYLE } from "./timeline-dashboard-author-style";
import { renderResearchTeam } from "./timeline-dashboard-author-team";
import { renderCoauthorNetwork, renderInferredTeamsGrid } from "./timeline-dashboard-coauthor-vis";

type GroupPanel = "authors" | "institutions" | "journals";

const LABEL_MAP: Record<AuthorLookupProvider, string> = { scholar: "Scholar", openalex: "OpenAlex", orcid: "ORCID", cnki: "CNKI" };
const toProv = (raw: unknown): AuthorLookupProvider | null => (raw === "scholar" || raw === "openalex" || raw === "orcid" || raw === "cnki" ? raw : null);

export function renderAuthorsSection(
  body: HTMLElement,
  libraryID: number,
  rows: Rows,
  days: (v: number | null) => string,
  onDrill: (items: Rows, label: string) => void,
  onExportReady?: (data: { summary: AuthorStatsSummary; rows: AuthorStatRow[] } | null) => void,
  cachedResearchMap?: ReadonlyMap<string, ResearchMetadataExtraction>,
  context?: AuthorViewContext,
) {
  const doc = body.ownerDocument!;
  const rowByKey = new Map((context?.allRows ?? rows).map(r => [r.entry.itemKey, r]));
  const collections = listLibraryCollections(libraryID);
  const creatorOptions = { includeThesisAdvisor: getPref("authors.columns.includeThesisAdvisor" as any, false) === true };
  let selectedAuthorKey: string | null = null;
  let activePanel: GroupPanel = "authors";
  let creditMode: AuthorCreditMode = "full";
  let roleFilter: RoleFilter = "all";
  let identity: IdentityFilter = "all";
  let searchValue = "";
  const searches: Record<GroupPanel, string> = { authors: "", institutions: "", journals: "" };
  let sortKey: AuthorSortKey = "total";
  let asc = false;
  const prefMin = Number(getPref("authors.stats.minPapers" as any, 1) || 1);
  let minPapers = prefMin >= 3 ? 3 : prefMin === 2 ? 2 : 1;
  let heatmapLimit = 15;
  let barsLimit = 12;
  let tableLimit = 60;
  let activeSearch: HTMLInputElement | null = null;
  const view = authorAnalysisView({
    body,
    libraryID,
    rows,
    context,
    options: creatorOptions,
    cached: cachedResearchMap,
    resetSelection: () => { selectedAuthorKey = null; },
    releaseExport: () => onExportReady?.(null),
    draw: renderWithData,
  });

  function renderWithData(analysis: AuthorAnalysis, epoch: number, allowMinFallback: boolean) {
    const { scope, paperByKey, inputs, prepared, evidence, authors: summary, coauthors: coSummary } = analysis;
    const prevSearch = activeSearch;
    if (prevSearch)
      searchValue = prevSearch.value;
    const restoreFocus = prevSearch && doc.activeElement === prevSearch ? [prevSearch.selectionStart, prevSearch.selectionEnd] as const : null;
    activeSearch = null;
    view.reset(AUTHOR_STYLE + COAUTHOR_STYLE + authorFilterStyle);
    renderScopeBar(body, scope, collections, scope.collectionID, view.select);
    let instSummary: ReturnType<typeof computeInstitutionComparison> | undefined;
    let journalSummary: ReturnType<typeof computeJournalComparison> | undefined;
    if (!summary.totalAuthors) {
      onExportReady?.(null);
      const emptyCard = add(body, "section", "wide");
      add(add(add(emptyCard, "div", "card-head"), "div", "card-head-left"), "h2", "", t("authorTitle"));
      add(emptyCard, "p", "muted", t("authorEmpty"));
      return;
    }
    if (allowMinFallback && minPapers > 1 && !summary.authors.some(a => a.totalPapers >= minPapers))
      minPapers = 1;
    const drillKeys = (keys: string[], label: string) => drillScopedKeys(keys, label, rowByKey, paperByKey, onDrill);
    const missingAuthorKeys = prepared.filter(i => !i.authors.length).map(i => i.paper.itemKey);
    renderAuditBanner(body, inputs, drillKeys);
    const kpiSection = add(body, "section", "wide");
    const kpiHead = add(kpiSection, "div", "card-head");
    add(add(kpiHead, "div", "card-head-left"), "h2", "", t("authorTitle"));
    add(kpiHead, "span", "muted", t("authorRoleNote"));
    renderAuthorKpiCards(kpiSection, summary);
    renderCoverageStrip(kpiSection, summary, missingAuthorKeys, days, drillKeys);
    const controlsSection = add(body, "section", "wide author-controls-card");
    const controlsTop = add(controlsSection, "div", "author-toolbar");
    const panelBtns = addToggleGroup<GroupPanel>(controlsTop, "year-presets author-panel-tabs", [["authors", "authorPanelAuthors"], ["institutions", "authorPanelInstitutions"], ["journals", "authorPanelJournals"]], selectPanel);
    const search = add(controlsTop, "input", "sample-search");
    function selectPanel(p: GroupPanel) {
      searches[activePanel] = search.value;
      activePanel = p;
      search.value = searches[p];
      renderAll();
    }
    activeSearch = search;
    search.type = "search";
    search.value = searchValue;
    const creditBtns = addToggleGroup<AuthorCreditMode>(controlsTop, "year-presets author-credit-toggle", [["full", "authorCreditFull"], ["fractional", "authorCreditFrac"]], (mode) => {
      creditMode = mode;
      if (mode === "fractional" && sortKey === "total")
        sortKey = "fractional";
      else if (mode === "full" && sortKey === "fractional")
        sortKey = "total";
      renderAll();
    });
    const filterRow = add(controlsSection, "div", "author-toolbar");
    const roleBtns = addToggleGroup<RoleFilter>(filterRow, "year-presets", [["all", "authorRoleAll"], ["solo", "authorRoleSolo"], ["first", "authorRoleFirst"], ["co", "authorRoleCo"], ["last", "authorRoleLast"], ["corresponding", "authorRoleCorr"]], (r) => {
      roleFilter = r;
      renderAll();
    });
    const minBtns = addToggleGroup<number>(filterRow, "year-presets", [[1, "authorMin1"], [2, "authorMin2"], [3, "authorMin3"]], (n) => {
      minPapers = n;
      renderAll();
    });
    const updateIdentity = renderIdentityFilters(controlsSection, (next) => {
      identity = next;
      renderAll();
    });
    const groupPanelWrap = add(body, "section", "wide");
    groupPanelWrap.hidden = true;
    const groupHead = add(groupPanelWrap, "div", "card-head");
    const groupTitle = add(add(groupHead, "div", "card-head-left"), "h2", "");
    const groupNote = add(groupHead, "span", "muted", "");
    const groupBody = add(groupPanelWrap, "div", "");
    const detailSection = add(body, "section", "wide author-detail-drawer");
    detailSection.hidden = true;
    const detailHead = add(detailSection, "div", "card-head");
    add(add(detailHead, "div", "card-head-left"), "h2", "", t("authorDetailTitle"));
    add(detailHead, "span", "muted", t("authorDetailHint"));
    const detailWrap = add(detailSection, "div", "");
    const heatSection = add(body, "section", "wide");
    const heatHead = add(heatSection, "div", "card-head");
    add(add(heatHead, "div", "card-head-left"), "h2", "", t("authorHeatmapTitle"));
    add(heatHead, "span", "muted", t("authorHeatmapHint"));
    const heatWrap = add(heatSection, "div", "");
    const visGrid = add(body, "div", "wide author-vis-grid");
    const barsSection = add(visGrid, "section", "");
    const barsHead = add(barsSection, "div", "card-head");
    add(add(barsHead, "div", "card-head-left"), "h2", "", t("authorTopChart"));
    const legend = add(barsHead, "div", "author-legend");
    for (const [color, key] of [["var(--subtle)", "authorRoleSolo"], ["var(--accent)", "authorColFirst"], ["var(--accent-2)", "authorColCo"], ["var(--accent-3)", "authorColLast"]] as const) {
      const item = add(legend, "span", "author-legend-item");
      add(item, "span", "author-dot").style.background = color;
      item.append(doc.createTextNode(t(key)));
    }
    const barsWrap = add(barsSection, "div", "author-bars");
    const collabSection = add(visGrid, "section", "");
    const collabHead = add(collabSection, "div", "card-head");
    add(add(collabHead, "div", "card-head-left"), "h2", "", t("authorTeamsNetTitle"));
    add(collabHead, "span", "muted", `${t("coauthorTeamThresholdNote")} (≥${coSummary.clusterThreshold})`);
    const teamsWrap = add(collabSection, "div", "");
    const netWrap = add(collabSection, "div", "author-net-wrap");
    const tableSection = add(body, "section", "wide records");
    const tableHead = add(tableSection, "div", "card-head");
    const titleWrap = add(tableHead, "div", "card-head-left");
    add(titleWrap, "h2", "", t("authorTitle"));
    const countPill = add(titleWrap, "span", "pill-count", String(summary.totalAuthors));
    countPill.setAttribute("role", "status");
    const tableWrap = add(tableSection, "div", "author-table-wrap");
    const table = add(tableWrap, "table", "author-table");
    const updateSortHeaders = authorSortHeaders(table, (key) => {
      asc = sortKey === key ? !asc : key === "cycle";
      sortKey = key;
      renderAll();
    });
    const tbody = add(table, "tbody", "");
    const tableMoreWrap = add(tableSection, "div", "author-group-foot");
    const emptyWrap = add(tableSection, "div", "author-empty-box");
    add(emptyWrap, "span", "muted", filterText("empty"));
    const resetBtn = add(emptyWrap, "button", "author-view-btn author-view-primary", t("authorResetFilters"));
    resetBtn.type = "button";
    const resetFilters = () => {
      roleFilter = "all";
      identity = "all";
      minPapers = 1;
      searchValue = "";
      search.value = "";
      renderAll();
      search.focus?.();
    };
    resetBtn.onclick = resetFilters;
    emptyWrap.hidden = true;
    const primary = toProv(getPref("authors.lookup.provider" as any, "scholar")) ?? "scholar";
    const secondary = toProv(getPref("authors.lookup.secondary" as any, "openalex"));
    const providers = secondary && secondary !== primary ? [primary, secondary] : [primary];
    let displayed: AuthorStatRow | null = null;
    function renderAll() {
      if (!view.isActive(epoch))
        return;
      searchValue = search.value;
      for (const [p, btn] of panelBtns) btn.setAttribute("aria-pressed", String(activePanel === p));
      for (const [m, btn] of creditBtns) btn.setAttribute("aria-pressed", String(creditMode === m));
      for (const [r, btn] of roleBtns) btn.setAttribute("aria-pressed", String(roleFilter === r));
      for (const [n, btn] of minBtns) btn.setAttribute("aria-pressed", String(minPapers === n));
      const showAuthors = activePanel === "authors";
      const searchLabel = filterText(showAuthors ? "search" : `search-${activePanel}`);
      search.placeholder = searchLabel;
      search.setAttribute("aria-label", searchLabel);
      const { filtered, counts } = filterAuthors(showAuthors ? summary.authors : [], searchValue, roleFilter, minPapers, identity);
      updateIdentity(identity, counts, showAuthors);
      updateSortHeaders(sortKey, asc);
      countPill.textContent = `${filtered.length} / ${summary.totalAuthors}`;
      groupPanelWrap.hidden = showAuthors;
      heatSection.hidden = !showAuthors || !filtered.length;
      visGrid.hidden = !showAuthors || !filtered.length;
      tableSection.hidden = !showAuthors;
      tableWrap.hidden = !filtered.length;
      filterRow.hidden = !showAuthors;
      creditBtns.get("full")?.parentElement?.toggleAttribute?.("hidden", !showAuthors);
      if (!showAuthors) {
        displayed = null;
        detailSection.hidden = true;
        detailWrap.replaceChildren();
        onExportReady?.(null);
        groupTitle.textContent = t(activePanel === "institutions" ? "authorPanelInstitutions" : "authorPanelJournals");
        groupNote.textContent = t(activePanel === "institutions" ? "authorInstSourceNote" : "authorJournalSourceNote");
        if (activePanel === "institutions") {
          instSummary ??= computeInstitutionComparison(inputs, creatorOptions, prepared);
          renderInstitutionComparisonPanel(groupBody, instSummary, { query: searchValue, days, onDrillKeys: drillKeys });
        }
        else {
          journalSummary ??= computeJournalComparison(inputs, creatorOptions, prepared);
          renderJournalComparisonPanel(groupBody, journalSummary, { query: searchValue, days, onDrillKeys: drillKeys });
        }
        return;
      }
      sortAuthorStats(filtered, sortKey, asc);
      onExportReady?.({ summary, rows: filtered });
      const focused = selectedAuthorKey ? (filtered.find(a => a.key === selectedAuthorKey) ?? null) : null;
      if (!focused)
        selectedAuthorKey = null;
      detailSection.hidden = !focused;
      if (focused && displayed !== focused) {
        displayed = focused;
        renderAuthorDetailCard(detailWrap, { author: focused, profile: summarizeAuthorProfile(focused, evidence), totalAuthors: summary.totalAuthors, providers, labelMap: LABEL_MAP, days, onDrillKeys: drillKeys, onClose: () => {
          selectedAuthorKey = null;
          renderAll();
        }, onResetFilters: resetFilters, avatarColor, initials });
        appendAuthorWorks(detailWrap, focused, evidence, drillKeys, undefined, undefined, view.session);
        if (getPref("authors.team.enabled" as any, true) !== false)
          renderResearchTeam(detailWrap, focused, focused.itemKeys.flatMap(key => evidence.get(key)?.paper ?? []), creatorOptions.includeThesisAdvisor, drillKeys, evidence);
      }
      else if (!focused && displayed) {
        displayed = null;
        detailWrap.replaceChildren();
      }
      const toggleAuthor = (author: AuthorStatRow) => {
        selectedAuthorKey = selectedAuthorKey === author.key ? null : author.key;
        renderAll();
        if (selectedAuthorKey)
          detailSection.scrollIntoView?.({ block: "nearest" });
      };
      renderMultiAuthorHeatmap(heatWrap, filtered, { selectedAuthorKey, creditMode, limit: heatmapLimit, onShowMore: () => {
        heatmapLimit += 20;
        renderAll();
      }, onToggleAuthor: toggleAuthor, onDrillKeys: drillKeys });
      renderAlignedRoleBars(barsWrap, filtered, { selectedAuthorKey, creditMode, limit: barsLimit, onShowMore: () => {
        barsLimit += 15;
        renderAll();
      }, onToggleAuthor: toggleAuthor });
      const visibleNames = filtered.length === summary.totalAuthors ? null : new Set(filtered.map(a => a.displayName));
      const matchingPairs = visibleNames ? coSummary.pairs.filter(p => visibleNames.has(p.authorA) || visibleNames.has(p.authorB)) : coSummary.pairs;
      const matchingClusters = visibleNames ? coSummary.clusters.filter(c => c.members.some(m => visibleNames.has(m))) : coSummary.clusters;
      renderInferredTeamsGrid(teamsWrap, matchingClusters.slice(0, 4), coSummary.clusterThreshold, c => drillKeys(c.itemKeys, `${t("coauthorTeamInferred")} #${c.id}`));
      renderCoauthorNetwork(doc, netWrap, matchingPairs, pair => drillKeys(pair.itemKeys, `${pair.authorA} × ${pair.authorB}`), (authorName) => {
        search.value = search.value === authorName ? "" : authorName;
        renderAll();
      }, { compact: true, maxNodes: 10, maxEdges: 22 });
      emptyWrap.hidden = filtered.length > 0;
      renderAuthorTableRows(tbody, tableMoreWrap, filtered, { selectedAuthorKey, limit: tableLimit, days, onShowMore: () => {
        tableLimit += 60;
        renderAll();
      }, onToggleAuthor: toggleAuthor, onDrillKeys: drillKeys });
    }
    search.oninput = renderAll;
    renderAll();
    if (restoreFocus) {
      search.focus?.();
      if (restoreFocus[0] !== null && restoreFocus[1] !== null)
        search.setSelectionRange?.(restoreFocus[0], restoreFocus[1]);
    }
  }

  view.reload(context?.collectionID ?? null);
}
