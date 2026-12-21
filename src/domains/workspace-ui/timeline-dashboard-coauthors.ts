import type { LoadedAuthorScope } from "../../services/authors/author-scope-loader";
import type { ResearchMetadataExtraction } from "../../services/metadata/research-metadata";
import type { AuthorPaperInput } from "../../services/publication-timeline/author-stats";
import type { CoauthorPairStat, CoauthorSortKey, CoauthorStatsSummary } from "../../services/publication-timeline/coauthor-stats";
import type { Rows } from "./submission-patterns";
import type { AuthorViewContext } from "./timeline-dashboard-authors";
import { hydrateCachedResearchChunked, listLibraryCollections, loadScopedAuthorPapers } from "../../services/authors/author-scope-loader";
import { getPref } from "../../services/preferences/prefs";
import { computeCoauthorStats, sortCoauthorPairs } from "../../services/publication-timeline/coauthor-stats";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { drillScopedKeys, renderScopeBar, syncFallbackScope } from "./timeline-dashboard-author-panels";
import { AUTHOR_STYLE, COAUTHOR_STYLE } from "./timeline-dashboard-author-style";
import { renderCoauthorNetwork, renderInferredTeamsGrid, renderTeamDonut } from "./timeline-dashboard-coauthor-vis";

const speedBadgeClass = (m: number) => (m <= 60 ? "coauthor-speed coauthor-speed-fast" : m <= 120 ? "coauthor-speed coauthor-speed-mid" : "coauthor-speed coauthor-speed-slow");

export function renderCoauthorsSection(
  body: HTMLElement,
  libraryID: number,
  rows: Rows,
  days: (v: number | null) => string,
  onDrill: (items: Rows, label: string) => void,
  onExportReady?: (data: { summary: CoauthorStatsSummary; pairs: CoauthorPairStat[] } | null) => void,
  context?: AuthorViewContext,
) {
  const doc = body.ownerDocument!;
  const rowByKey = new Map(rows.map(r => [r.entry.itemKey, r]));
  const collections = listLibraryCollections(libraryID);
  const creatorOptions = { includeThesisAdvisor: getPref("authors.columns.includeThesisAdvisor" as any, false) === true };
  let collectionID: number | null = context?.collectionID ?? null;
  let searchValue = "";
  type PairRoleFilter = "all" | "firstLast" | "first" | "last";
  let roleFilter: PairRoleFilter = "all";
  let minShared: number | null = null;
  let sortKey: CoauthorSortKey = "shared";
  let asc = false;
  let pairLimit = 80;
  let scopeEpoch = 0;
  let renderMarker: Element | null = null;
  let activeSearch: HTMLInputElement | null = null;
  const ownsBody = () => renderMarker !== null && (renderMarker.parentNode === body || (renderMarker.parentNode === undefined && Array.from(body.children).includes(renderMarker)));
  const isViewActive = (epoch: number) => epoch === scopeEpoch && body.isConnected && ownsBody();

  function renderWithData(scope: LoadedAuthorScope, researchMap: ReadonlyMap<string, ResearchMetadataExtraction>, epoch: number) {
    if (epoch !== scopeEpoch)
      return;
    if (activeSearch)
      searchValue = activeSearch.value;
    activeSearch = null;
    body.replaceChildren();
    renderMarker = add(body, "style", "", AUTHOR_STYLE + COAUTHOR_STYLE);
    renderScopeBar(body, scope, collections, collectionID, (nextID) => {
      collectionID = nextID;
      context?.onCollectionChange?.(collectionID);
      void loadAndRender();
    });

    const paperByKey = new Map(scope.papers.map(p => [p.itemKey, p]));
    const inputs: AuthorPaperInput[] = scope.papers.map(p => ({ ...p, researchMetadata: researchMap.get(p.itemKey) ?? null }));
    const summary = computeCoauthorStats(inputs, { creatorOptions });
    if (!summary.uniquePairs) {
      onExportReady?.(null);
      const emptyCard = add(body, "section", "wide");
      add(add(add(emptyCard, "div", "card-head"), "div", "card-head-left"), "h2", "", t("coauthorTitle"));
      add(emptyCard, "p", "muted", t("coauthorEmpty"));
      return;
    }

    const drillKeys = (keys: string[], label: string) => drillScopedKeys(keys, label, rowByKey, paperByKey, onDrill);
    const drillPair = (pair: CoauthorPairStat) => drillKeys(pair.itemKeys, `${pair.authorA} × ${pair.authorB}`);

    const kpiSection = add(body, "section", "wide");
    const kpiHead = add(kpiSection, "div", "card-head");
    add(add(kpiHead, "div", "card-head-left"), "h2", "", t("coauthorTitle"));
    add(kpiHead, "span", "muted", t("coauthorHint"));
    const kpiGrid = add(kpiSection, "div", "coauthor-kpi-grid");
    for (const [labelKey, value, sub, color] of [
      ["coauthorRate", `${summary.collaborationRate}%`, `${summary.collaborativePapers} / ${summary.totalPapers} (${t("authorCoverageMissing")} ${summary.papersMissingAuthors})`, "var(--accent-2)"],
      ["coauthorRepeat", `${summary.repeatCollabRate}%`, `${summary.repeatCollabPairs} / ${summary.uniquePairs}`, "var(--accent-3)"],
      ["coauthorPairs", String(summary.uniquePairs), `${t("coauthorTagCrossYear")} ${summary.crossYearPairs} · ${t("coauthorTagCrossJournal")} ${summary.crossJournalPairs}`, "var(--accent)"],
      ["coauthorAvgTeam", `${summary.avgTeamSize} / ${summary.maxTeamSize}`, `n=${summary.exactCycleCount} · ${t("authorFallbackExcluded")} ${summary.fallbackCycleExcludedCount}`, "var(--warn)"],
    ] as const) {
      const card = add(kpiGrid, "div", "coauthor-kpi");
      card.style.setProperty("--kpi-color", color);
      add(card, "span", "coauthor-kpi-label", t(labelKey));
      add(card, "strong", "coauthor-kpi-value", value);
      if (sub)
        add(card, "span", "coauthor-kpi-sub", sub);
    }

    const clusterSec = add(body, "section", "wide");
    const cHead = add(clusterSec, "div", "card-head");
    add(add(cHead, "div", "card-head-left"), "h2", "", t("coauthorClusters"));
    add(cHead, "span", "muted", `${t("coauthorTeamThresholdNote")} (≥${summary.clusterThreshold})`);
    renderInferredTeamsGrid(add(clusterSec, "div", ""), summary.clusters, summary.clusterThreshold, c => drillKeys(c.itemKeys, `${t("coauthorTeamInferred")} #${c.id}`));

    const visGrid = add(body, "div", "wide coauthor-vis-grid");
    const netCard = add(visGrid, "section", "");
    const netHead = add(netCard, "div", "card-head");
    add(add(netHead, "div", "card-head-left"), "h2", "", t("coauthorTopChart"));
    add(netHead, "span", "muted", t("coauthorNetHint"));
    const netBody = add(netCard, "div", "");

    const donutCard = add(visGrid, "section", "");
    add(add(add(donutCard, "div", "card-head"), "div", "card-head-left"), "h2", "", t("coauthorTeamDist"));
    renderTeamDonut(doc, donutCard, summary.teamSizeBuckets, summary.collaborationRate);
    const cmp = add(donutCard, "div", "coauthor-compare-strip");
    add(cmp, "strong", "", `${t("coauthorCompareCycle")}:`);
    add(cmp, "span", "", `${t("coauthorCollabCycle")} ${days(summary.collabCycleMedian)} (n=${summary.collabCycleCount})`);
    add(cmp, "span", "muted", "·");
    add(cmp, "span", "", `${t("coauthorSoloCycle")} ${days(summary.soloCycleMedian)} (n=${summary.soloCycleCount})`);
    if (summary.fallbackCycleExcludedCount > 0)
      add(cmp, "span", "muted", `· ${t("authorFallbackExcluded")} ${summary.fallbackCycleExcludedCount}`);

    const tableSection = add(body, "section", "wide records");
    const tableHead = add(tableSection, "div", "card-head");
    const titleWrap = add(tableHead, "div", "card-head-left");
    add(titleWrap, "h2", "", t("coauthorColPair"));
    const countPill = add(titleWrap, "span", "pill-count", String(summary.pairs.length));
    countPill.setAttribute("role", "status");
    add(tableHead, "span", "muted", t("authorRoleNote"));

    const toolbar = add(tableSection, "div", "coauthor-toolbar");
    const search = add(toolbar, "input", "sample-search");
    activeSearch = search;
    search.type = "search";
    search.value = searchValue;
    search.placeholder = t("coauthorSearch");
    search.setAttribute("aria-label", t("coauthorSearch"));
    const rightControls = add(toolbar, "div", "coauthor-toolbar-right");

    minShared = minShared ?? (summary.repeatCollabPairs > 0 ? 2 : 1);
    const rerender = (update: () => void) => () => {
      update();
      renderRows();
    };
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
    const moreWrap = add(tableSection, "div", "author-group-foot");
    const emptyMsg = add(tableSection, "p", "muted", t("coauthorNoMatch"));
    emptyMsg.hidden = true;

    renderCoauthorNetwork(doc, netBody, summary.pairs, drillPair, (authorName) => {
      search.value = search.value === authorName ? "" : authorName;
      renderRows();
      tableSection.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    });

    function renderRows() {
      if (!isViewActive(epoch))
        return;
      searchValue = search.value;
      for (const [role, btn] of roleBtns) btn.setAttribute("aria-pressed", String(roleFilter === role));
      for (const [n, btn] of minBtns) btn.setAttribute("aria-pressed", String(minShared === n));
      for (const [k, { th, label }] of sortHeaders) {
        th.textContent = k === sortKey ? `${label} ${asc ? "▲" : "▼"}` : label;
        if (k === sortKey)
          th.setAttribute("aria-sort", asc ? "ascending" : "descending");
        else
          th.removeAttribute("aria-sort");
      }
      const query = searchValue.trim().toLowerCase();
      const filtered = summary.pairs.filter(p => p.sharedPapers >= (minShared ?? 1) && (roleFilter !== "firstLast" || p.firstLastPapers > 0) && (roleFilter !== "first" || p.hasFirstAuthor) && (roleFilter !== "last" || p.hasLastAuthor) && (!query || p.authorA.toLowerCase().includes(query) || p.authorB.toLowerCase().includes(query) || p.topJournals.some(j => j.name.toLowerCase().includes(query))));
      sortCoauthorPairs(filtered, sortKey, asc);
      onExportReady?.({ summary, pairs: filtered });
      countPill.textContent = String(filtered.length);
      tbody.replaceChildren();
      moreWrap.replaceChildren();
      emptyMsg.hidden = filtered.length > 0;
      for (const pair of filtered.slice(0, pairLimit)) {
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
          const iqrPart = pair.q1CycleDays !== null && pair.q3CycleDays !== null ? ` · IQR ${pair.q1CycleDays}–${pair.q3CycleDays}` : "";
          add(cycleTd, "span", "coauthor-sub", `n=${pair.cycleCount}${iqrPart}`);
        }
        else {
          cycleTd.textContent = "—";
        }
        const ySpan = pair.firstYear && pair.latestYear ? (pair.firstYear === pair.latestYear ? pair.firstYear : `${pair.firstYear}–${pair.latestYear}`) : "—";
        add(tr, "td", "coauthor-num", ySpan);
        const viewBtn = add(add(tr, "td", "coauthor-num"), "button", "coauthor-view-btn", t("coauthorViewPapers"));
        viewBtn.type = "button";
        viewBtn.onclick = () => drillPair(pair);
      }
      if (filtered.length > pairLimit) {
        const moreBtn = add(moreWrap, "button", "author-view-btn", `${t("more")} (${pairLimit} / ${filtered.length})`);
        moreBtn.type = "button";
        moreBtn.onclick = () => {
          pairLimit += 80;
          renderRows();
        };
      }
    }

    search.oninput = renderRows;
    renderRows();
  }

  async function loadAndRender() {
    const epoch = ++scopeEpoch;
    if (collectionID === null && typeof Zotero.Items?.getAll !== "function") {
      const scope = syncFallbackScope(libraryID, rows);
      renderWithData(scope, new Map(), epoch);
      void hydrateCachedResearchChunked(scope.papers, () => !isViewActive(epoch)).then(h => h && h.size > 0 && isViewActive(epoch) && renderWithData(scope, h, epoch)).catch(() => {});
      return;
    }
    onExportReady?.(null);
    body.replaceChildren();
    renderMarker = add(body, "style", "", AUTHOR_STYLE + COAUTHOR_STYLE);
    add(add(body, "section", "wide"), "p", "muted", t("running"));
    const scope = await loadScopedAuthorPapers({ libraryID, collectionID, timelineRows: rows, journalFilter: context?.journalFilter, publisherByJournal: context?.publisherByJournal, yearFilter: context?.yearFilter, isStale: () => !isViewActive(epoch) });
    if (!scope || !isViewActive(epoch))
      return;
    renderWithData(scope, new Map(), epoch);
    void hydrateCachedResearchChunked(scope.papers, () => !isViewActive(epoch)).then(h => h && h.size > 0 && isViewActive(epoch) && renderWithData(scope, h, epoch)).catch(() => {});
  }

  void loadAndRender().catch(() => {});
}
