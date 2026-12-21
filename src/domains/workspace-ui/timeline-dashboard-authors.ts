import type { AuthorLookupProvider } from "../../services/authors/author-lookup";
import type { LoadedAuthorScope } from "../../services/authors/author-scope-loader";
import type { ResearchMetadataExtraction } from "../../services/metadata/research-metadata";
import type { AuthorCreditMode, AuthorPaperInput, AuthorSortKey, AuthorStatRow, AuthorStatsSummary } from "../../services/publication-timeline/author-stats";
import type { Rows } from "./submission-patterns";
import { hydrateCachedResearchChunked, listLibraryCollections, loadScopedAuthorPapers } from "../../services/authors/author-scope-loader";
import { getPref } from "../../services/preferences/prefs";
import { computeInstitutionComparison, computeJournalComparison } from "../../services/publication-timeline/author-group-stats";
import { computeAuthorStats, sortAuthorStats } from "../../services/publication-timeline/author-stats";
import { computeCoauthorStats } from "../../services/publication-timeline/coauthor-stats";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { renderAuthorDetailCard } from "./timeline-dashboard-author-detail";
import { renderAlignedRoleBars, renderInstitutionComparisonPanel, renderJournalComparisonPanel, renderMultiAuthorHeatmap } from "./timeline-dashboard-author-groups";
import { addToggleGroup, avatarColor, drillScopedKeys, initials, renderAuditBanner, renderAuthorKpiCards, renderAuthorTableRows, renderCoverageStrip, renderScopeBar, syncFallbackScope } from "./timeline-dashboard-author-panels";
import { AUTHOR_STYLE, COAUTHOR_STYLE } from "./timeline-dashboard-author-style";
import { renderResearchTeam } from "./timeline-dashboard-author-team";
import { renderCoauthorNetwork, renderInferredTeamsGrid } from "./timeline-dashboard-coauthor-vis";

export interface AuthorViewContext {
  collectionID?: number | null;
  onCollectionChange?: (collectionID: number | null) => void;
  journalFilter?: string;
  publisherByJournal?: ReadonlyMap<string, string>;
  yearFilter?: string;
}

type RoleFilter = "all" | "solo" | "first" | "co" | "last" | "corresponding";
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
  const rowByKey = new Map(rows.map(r => [r.entry.itemKey, r]));
  const collections = listLibraryCollections(libraryID);
  const creatorOptions = { includeThesisAdvisor: getPref("authors.columns.includeThesisAdvisor" as any, false) === true };
  let collectionID: number | null = context?.collectionID ?? null;
  let selectedAuthorKey: string | null = null;
  let activePanel: GroupPanel = "authors";
  let creditMode: AuthorCreditMode = "full";
  let roleFilter: RoleFilter = "all";
  let searchValue = "";
  let sortKey: AuthorSortKey = "total";
  let asc = false;
  const prefMin = Number(getPref("authors.stats.minPapers" as any, 1) || 1);
  let minPapers = prefMin >= 3 ? 3 : prefMin === 2 ? 2 : 1;
  let heatmapLimit = 15;
  let barsLimit = 12;
  let tableLimit = 60;
  let scopeEpoch = 0;
  let renderMarker: Element | null = null;
  let activeSearch: HTMLInputElement | null = null;
  const ownsBody = () => renderMarker !== null && (renderMarker.parentNode === body || (renderMarker.parentNode === undefined && Array.from(body.children).includes(renderMarker)));
  const isViewActive = (epoch: number) => epoch === scopeEpoch && body.isConnected && ownsBody();

  function renderWithData(scope: LoadedAuthorScope, researchMap: ReadonlyMap<string, ResearchMetadataExtraction>, epoch: number, allowMinFallback = false) {
    if (epoch !== scopeEpoch)
      return;
    const prevSearch = activeSearch;
    if (prevSearch)
      searchValue = prevSearch.value;
    const restoreFocus = prevSearch && doc.activeElement === prevSearch ? [prevSearch.selectionStart, prevSearch.selectionEnd] as const : null;
    activeSearch = null;
    body.replaceChildren();
    renderMarker = add(body, "style", "", AUTHOR_STYLE + COAUTHOR_STYLE);
    renderScopeBar(body, scope, collections, collectionID, (nextID) => {
      collectionID = nextID;
      context?.onCollectionChange?.(collectionID);
      selectedAuthorKey = null;
      void loadAndRender();
    });
    const paperByKey = new Map(scope.papers.map(p => [p.itemKey, p]));
    const inputs: AuthorPaperInput[] = scope.papers.map(p => ({ ...p, researchMetadata: researchMap.get(p.itemKey) ?? null }));
    const summary = computeAuthorStats(inputs, creatorOptions);
    const coSummary = computeCoauthorStats(inputs, { creatorOptions });
    const instSummary = computeInstitutionComparison(inputs, creatorOptions);
    const journalSummary = computeJournalComparison(inputs, creatorOptions);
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
    const missingAuthorKeys = inputs.filter(i => !i.creators.length).map(i => i.itemKey);
    renderAuditBanner(body, inputs, drillKeys);
    const kpiSection = add(body, "section", "wide");
    const kpiHead = add(kpiSection, "div", "card-head");
    add(add(kpiHead, "div", "card-head-left"), "h2", "", t("authorTitle"));
    add(kpiHead, "span", "muted", t("authorRoleNote"));
    renderAuthorKpiCards(kpiSection, summary, scope.scopeLabel);
    renderCoverageStrip(kpiSection, summary, missingAuthorKeys, days, drillKeys);
    const controlsSection = add(body, "section", "wide author-controls-card");
    const controlsTop = add(controlsSection, "div", "author-toolbar");
    const panelBtns = addToggleGroup<GroupPanel>(controlsTop, "year-presets author-panel-tabs", [["authors", "authorPanelAuthors"], ["institutions", "authorPanelInstitutions"], ["journals", "authorPanelJournals"]], (p) => {
      activePanel = p;
      renderAll();
    });
    const search = add(controlsTop, "input", "sample-search");
    activeSearch = search;
    search.type = "search";
    search.value = searchValue;
    search.placeholder = t("authorSearch");
    search.setAttribute("aria-label", t("authorSearch"));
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
    const table = add(add(tableSection, "div", "author-table-wrap"), "table", "author-table");
    const headerRow = add(add(table, "thead", ""), "tr", "");
    const sortHeaders = new Map<AuthorSortKey, { th: HTMLElement; label: string }>();
    for (const [labelKey, cls, sKey] of [
      ["authorColName", "", null],
      ["authorColTotal", "author-num", "total"],
      ["authorCreditFracShort", "author-num", "fractional"],
      ["authorColRolesDisjoint", "author-num", "first"],
      ["authorColCorr", "author-num", "corresponding"],
      ["authorColJournals", "", null],
      ["authorColCycle", "author-num", "cycle"],
      ["authorColYears", "author-num", "year"],
      ["authorColAction", "author-num", null],
    ] as ReadonlyArray<[string, string, AuthorSortKey | null]>) {
      const label = t(labelKey);
      const th = add(headerRow, "th", sKey ? `${cls} author-th-sort`.trim() : cls, label);
      if (sKey) {
        th.setAttribute("tabindex", "0");
        const toggleSort = () => {
          asc = sortKey === sKey ? !asc : sKey === "cycle";
          sortKey = sKey;
          renderAll();
        };
        th.onclick = toggleSort;
        th.addEventListener("keydown", (e: Event) => {
          const ke = e as KeyboardEvent;
          if (ke.key === "Enter" || ke.key === " ") {
            ke.preventDefault();
            toggleSort();
          }
        });
        sortHeaders.set(sKey, { th, label });
      }
    }
    const tbody = add(table, "tbody", "");
    const tableMoreWrap = add(tableSection, "div", "author-group-foot");
    const emptyWrap = add(tableSection, "div", "author-empty-box");
    add(emptyWrap, "span", "muted", t("authorNoMatch"));
    const resetBtn = add(emptyWrap, "button", "author-view-btn author-view-primary", t("authorResetFilters"));
    resetBtn.type = "button";
    const resetFilters = () => {
      roleFilter = "all";
      minPapers = 1;
      searchValue = "";
      search.value = "";
      renderAll();
    };
    resetBtn.onclick = resetFilters;
    emptyWrap.hidden = true;
    const primary = toProv(getPref("authors.lookup.provider" as any, "scholar")) ?? "scholar";
    const secondary = toProv(getPref("authors.lookup.secondary" as any, "openalex"));
    const providers = secondary && secondary !== primary ? [primary, secondary] : [primary];
    function renderAll() {
      if (!isViewActive(epoch))
        return;
      searchValue = search.value;
      for (const [p, btn] of panelBtns) btn.setAttribute("aria-pressed", String(activePanel === p));
      for (const [m, btn] of creditBtns) btn.setAttribute("aria-pressed", String(creditMode === m));
      for (const [r, btn] of roleBtns) btn.setAttribute("aria-pressed", String(roleFilter === r));
      for (const [n, btn] of minBtns) btn.setAttribute("aria-pressed", String(minPapers === n));
      for (const [k, { th, label }] of sortHeaders) {
        th.textContent = k === sortKey ? `${label} ${asc ? "▲" : "▼"}` : label;
        if (k === sortKey)
          th.setAttribute("aria-sort", asc ? "ascending" : "descending");
        else
          th.removeAttribute("aria-sort");
      }
      const query = searchValue.trim().toLowerCase();
      const filtered = summary.authors.filter(a =>
        a.totalPapers >= minPapers
        && (roleFilter !== "solo" || a.soloPaperCount > 0)
        && (roleFilter !== "first" || a.firstMultiAuthorCount > 0)
        && (roleFilter !== "co" || a.coAuthorCount > 0)
        && (roleFilter !== "last" || a.lastAuthorCount > 0)
        && (roleFilter !== "corresponding" || a.verifiedCorrespondingCount > 0)
        && (!query || a.displayName.toLowerCase().includes(query) || a.topJournals.some(j => j.name.toLowerCase().includes(query)) || a.affiliations.some(aff => aff.toLowerCase().includes(query)) || (a.verifiedOrcid ? a.verifiedOrcid.toLowerCase().includes(query) : false)),
      );
      sortAuthorStats(filtered, sortKey, asc);
      onExportReady?.({ summary, rows: filtered });
      countPill.textContent = String(filtered.length);
      const showAuthors = activePanel === "authors";
      groupPanelWrap.hidden = showAuthors;
      heatSection.hidden = !showAuthors;
      visGrid.hidden = !showAuthors;
      tableSection.hidden = !showAuthors;
      filterRow.hidden = !showAuthors;
      if (!showAuthors) {
        detailSection.hidden = true;
        detailWrap.replaceChildren();
        groupTitle.textContent = t(activePanel === "institutions" ? "authorPanelInstitutions" : "authorPanelJournals");
        groupNote.textContent = t(activePanel === "institutions" ? "authorInstSourceNote" : "authorJournalSourceNote");
        if (activePanel === "institutions")
          renderInstitutionComparisonPanel(groupBody, instSummary, { query: searchValue, days, onDrillKeys: drillKeys });
        else
          renderJournalComparisonPanel(groupBody, journalSummary, { query: searchValue, days, onDrillKeys: drillKeys });
        return;
      }
      const focused = selectedAuthorKey ? (filtered.find(a => a.key === selectedAuthorKey) ?? null) : null;
      if (!focused)
        selectedAuthorKey = null;
      detailSection.hidden = !focused;
      if (focused) {
        renderAuthorDetailCard(detailWrap, { author: focused, totalAuthors: summary.totalAuthors, providers, labelMap: LABEL_MAP, days, onDrillKeys: drillKeys, onClose: () => {
          selectedAuthorKey = null;
          renderAll();
        }, onResetFilters: resetFilters, avatarColor, initials });
        if (getPref("authors.team.enabled" as any, true) !== false)
          renderResearchTeam(detailWrap, focused, inputs, creatorOptions.includeThesisAdvisor, drillKeys);
      }
      else {
        detailWrap.replaceChildren();
      }
      const toggleAuthor = (author: AuthorStatRow) => {
        selectedAuthorKey = selectedAuthorKey === author.key ? null : author.key;
        renderAll();
      };
      renderMultiAuthorHeatmap(heatWrap, filtered, { selectedAuthorKey, creditMode, limit: heatmapLimit, onShowMore: () => {
        heatmapLimit += 20;
        renderAll();
      }, onToggleAuthor: toggleAuthor, onDrillKeys: drillKeys });
      renderAlignedRoleBars(barsWrap, filtered, { selectedAuthorKey, creditMode, limit: barsLimit, onShowMore: () => {
        barsLimit += 15;
        renderAll();
      }, onToggleAuthor: toggleAuthor });
      const visibleNames = new Set(filtered.map(a => a.displayName));
      const matchingPairs = query ? coSummary.pairs.filter(p => visibleNames.has(p.authorA) || visibleNames.has(p.authorB)) : coSummary.pairs;
      const matchingClusters = query ? coSummary.clusters.filter(c => c.members.some(m => visibleNames.has(m))) : coSummary.clusters;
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

  async function hydrateThenRender(scope: LoadedAuthorScope, epoch: number) {
    if (cachedResearchMap)
      return;
    const hydrated = await hydrateCachedResearchChunked(scope.papers, () => !isViewActive(epoch));
    if (hydrated && hydrated.size > 0 && isViewActive(epoch))
      renderWithData(scope, hydrated, epoch, false);
  }

  async function loadAndRender() {
    const epoch = ++scopeEpoch;
    if (collectionID === null && typeof Zotero.Items?.getAll !== "function") {
      const scope = syncFallbackScope(libraryID, rows);
      renderWithData(scope, cachedResearchMap ?? new Map(), epoch, true);
      void hydrateThenRender(scope, epoch).catch(() => {});
      return;
    }
    onExportReady?.(null);
    body.replaceChildren();
    renderMarker = add(body, "style", "", AUTHOR_STYLE + COAUTHOR_STYLE);
    add(add(body, "section", "wide"), "p", "muted", t("running"));
    const scope = await loadScopedAuthorPapers({ libraryID, collectionID, timelineRows: rows, journalFilter: context?.journalFilter, publisherByJournal: context?.publisherByJournal, yearFilter: context?.yearFilter, isStale: () => !isViewActive(epoch) });
    if (!scope || !isViewActive(epoch))
      return;
    renderWithData(scope, cachedResearchMap ?? new Map(), epoch, true);
    void hydrateThenRender(scope, epoch).catch(() => {});
  }

  void loadAndRender().catch(() => {});
}
