import type { Stage } from "../../services/publication-timeline/stage-analysis";
import type { StoredTimelineEntry } from "../../services/publication-timeline/store";
import type { DashboardToolState } from "./dashboard-tools";
import type { Rows } from "./submission-patterns";
import type { AuditFilter } from "./timeline-dashboard-records";
import type { StageOptions } from "./timeline-stage-panel";
import { AuthorSession } from "../../services/authors/author-session";
import { getPref } from "../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../services/preferences/subsystems";
import { createDashboardQuery, journalKey, matchesYearFilter } from "../../services/publication-timeline/dashboard-data";
import { publishers, withLocalIssn } from "../../services/publication-timeline/publishers";
import { getAllTimelineEntriesSync, loadTimelineStore, timelineReadOnly } from "../../services/publication-timeline/store";
import { add, button, t } from "../../services/publication-timeline/timeline-view";
import { copySummaryImage } from "./analysis-export";
import { analysisStyle } from "./analysis-style";
import { addDashboardMark, dashboardTools, dashboardUnits, ICONS } from "./dashboard-tools";
import { comparison, exportReport, insight } from "./journal-analysis";
import { journalBrowser } from "./journal-browser";
import { periodStyle } from "./journal-period-style";
import { bindJournalRail } from "./journal-rail";
import { renderAuthorsSection } from "./timeline-dashboard-authors";
import { icon, renderJournalCompare, renderTrendChart } from "./timeline-dashboard-charts";
import { renderCoauthorsSection } from "./timeline-dashboard-coauthors";
import { renderAuditSection } from "./timeline-dashboard-records";
import { dashboardStyle } from "./timeline-dashboard-style";
import { renderOverview } from "./timeline-overview";
import { renderStagePanel } from "./timeline-stage-panel";

type ViewMode = "overview" | "compare" | "audit" | "authors" | "coauthors";
export function mountDashboard(host: HTMLElement, owner: Window, libraryID: number, journal: string, initialTab?: ViewMode, initialCollectionID?: number | null) {
  const doc = owner.document;
  const shadow = host.attachShadow({ mode: "open" });
  const content = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  shadow.append(content);
  add(content, "style", "", dashboardStyle + analysisStyle + periodStyle);
  const root = add(content, "main", "");
  root.id = "metaflow-dashboard";
  let query = createDashboardQuery([], libraryID);
  let selected = journalKey(journal);
  let model = query();
  const scopeName = () => selected.startsWith("publisher:") ? publishers[selected.slice(10)]?.[0] || t("unidentified") : selected === "?" ? t("unknown") : model.journals.get(selected) || t("all");
  let viewMode: ViewMode = initialTab ?? "overview";
  let auditFilter: AuditFilter = "all";
  const session = new AuthorSession();
  let disposed = false;
  let generation = 0;
  let forecastDate = "";
  const picks = new Set<string>();
  let filtered: Rows = [];
  let authorCollectionID: number | null = initialCollectionID ?? null;
  let authorExport: DashboardToolState["authorExport"] = null;
  let coauthorExport: DashboardToolState["coauthorExport"] = null;

  let subset: { keys: Set<string>; label: string; extraRows: Rows; origin: ViewMode; journal: string; stage: Stage } | undefined;
  function drill(data: Rows, label: string, stage: Stage = "cycle") {
    const existingKeys = new Set(model.rows.map(r => r.entry.itemKey));
    const outside = data.some(r => !existingKeys.has(r.entry.itemKey));
    const extraRows = viewMode === "authors" || viewMode === "coauthors" ? data : [];
    subset = { keys: new Set(data.map(r => r.entry.itemKey)), label, extraRows, origin: viewMode, journal: selected, stage };
    if (viewMode === "compare" || (!extraRows.length && outside))
      selected = "";
    auditFilter = "all";
    viewMode = "audit";
    render(false);
    host.scrollTo(0, 0);
  }
  const { fmt, days } = dashboardUnits;
  const header = add(root, "header", "");
  const identity = add(header, "div", "identity");
  addDashboardMark(identity, doc);
  add(identity, "h1", "", t("panel"));
  const status = add(identity, "div", "status-bar", t("running"));
  const { tools, copyBtn, menu, download } = dashboardTools({ owner, header, root, status, scopeName, days, fmt, refresh, picks, state: () => ({ model, viewMode, filtered, subset, authorExport, coauthorExport }) });
  const split = add(root, "div", "split");
  const openView = (mode: ViewMode) => {
    subset = undefined;
    viewMode = mode;
    render(false);
    host.scrollTo(0, 0);
  };
  const rail = bindJournalRail(host, identity, split);
  const updateList = journalBrowser(split, (key) => {
    selected = key;
    rail.selected();
    openView(viewMode === "compare" ? "overview" : viewMode);
  }, libraryID, picks, exit => openView(exit ? "overview" : "compare"));
  const right = add(split, "div", "right");
  const contextBar = add(right, "div", "context-bar");
  const ctxTop = add(contextBar, "div", "context-top");
  const currentWrap = add(ctxTop, "div", "current-wrap");
  const currentName = add(currentWrap, "h2", "current");
  const currentCount = add(currentWrap, "span", "pill-count");
  const hintSlot = add(currentWrap, "span", "hint-pill");
  const viewTabs = add(header, "div", "view-tabs");
  header.insertBefore(viewTabs, tools);
  const tabBtns = new Map<ViewMode, HTMLButtonElement>();
  const addTab = (mode: ViewMode, key: string) => {
    const btn = add(viewTabs, "button", "view-tab", t(key));
    btn.type = "button";
    btn.onclick = () => {
      subset = undefined;
      viewMode = mode;
      render(false);
      btn.focus?.({ preventScroll: true });
    };
    tabBtns.set(mode, btn);
  };
  addTab("overview", "tabOverview");
  addTab("compare", "tabCompare");
  addTab("audit", "tabAudit");
  const authorSep = add(viewTabs, "span", "view-tab-sep");
  authorSep.setAttribute("aria-hidden", "true");
  addTab("authors", "tabAuthors");
  addTab("coauthors", "tabCoauthors");
  const ctxBottom = add(contextBar, "div", "context-bottom");
  const presets = add(ctxBottom, "div", "year-presets");
  const presetDefs = [["", "years"], ["recent:1", "recent1"], ["recent:2", "recent2"], ["recent:3", "recent3"], ["recent:5", "recent5"]] as const;
  const presetButtons = new Map<string, HTMLButtonElement>();
  ctxBottom.append(status);
  const filters = add(ctxTop, "div", "filters");
  const axis = add(filters, "select", "");
  const years = add(filters, "select", "");
  axis.setAttribute("aria-label", t("axisLabel"));
  years.setAttribute("aria-label", t("yearLabel"));
  for (const [val, key] of presetDefs) {
    const btn = add(presets, "button", "year-preset", t(key));
    btn.type = "button";
    btn.onclick = () => {
      subset = undefined;
      years.value = val;
      render(false);
    };
    presetButtons.set(val, btn);
  }
  const reportBtn = button(menu, "report", () => exportReport(owner, root, `${currentName.textContent} · ${axis.selectedOptions[0]?.textContent} · ${years.selectedOptions[0]?.textContent}`, viewMode === "overview" ? insight(model) : viewMode === "compare" ? t("pickHint") : currentCount.textContent || ""));
  reportBtn.prepend(icon(doc, ICONS.doc));
  const imageBtn = button(menu, "imageSummary", async () => {
    const snapshot = model;
    if (await copySummaryImage(owner, model, currentName.textContent || t("all"), `${axis.selectedOptions[0]?.textContent || ""} · ${years.selectedOptions[0]?.textContent || ""}`) && !disposed && snapshot === model)
      status.textContent = `${t("copied")} · ${t("imageSummary")}`;
  });
  imageBtn.prepend(icon(doc, ICONS.img));
  const body = add(right, "div", "layout");
  const option = (select: HTMLSelectElement, key: string, text: string) => (add(select, "option", "", text).value = key);
  option(axis, "received", t("axisReceived"));
  option(axis, "published", t("axisPublished"));
  function card(key: string, wide = false, note = "") {
    const section = add(body, "section", wide ? "wide" : "");
    const head = add(section, "div", "card-head");
    add(add(head, "div", "card-head-left"), "h2", "", t(key));
    if (note)
      add(head, "span", "muted", note);
    return section;
  }
  const stageOptions: StageOptions = { stage: "cycle", annual: true };
  const compareOptions: StageOptions = { stage: "cycle", annual: false };
  function intervals(compare: boolean) {
    if (getPref("timeline.stageAnalysis", true) !== false)
      renderStagePanel(card("stagePanel", true), owner, model, compare ? picks : null, scopeName(), axis.selectedOptions?.[0]?.textContent || "", years.selectedOptions?.[0]?.textContent || "", compare ? compareOptions : stageOptions, drill);
  }
  function render(resetYears: boolean) {
    if (disposed)
      return;
    if (resetYears)
      years.value = "";
    let year = years.value;
    model = query(selected, year, axis.value === "published");
    if (year && !presetDefs.some(([val]) => val === year) && !model.years.includes(year)) {
      year = "";
      years.value = "";
      model = query(selected, "", axis.value === "published");
    }
    const { rows, cycle, trends, journals } = model;
    currentName.textContent = scopeName();
    hintSlot.style.display = "none";
    if (cycle.n < 10 && viewMode === "overview") {
      hintSlot.style.display = "inline-flex";
      hintSlot.replaceChildren(icon(doc, ICONS.warn), doc.createTextNode(t(rows.length ? "limited" : "none")));
    }
    const authorsEnabled = isSubsystemEnabled("authors");
    authorSep.hidden = !authorsEnabled;
    for (const m of ["authors", "coauthors"] as const)
      tabBtns.get(m)!.hidden = !authorsEnabled;
    if ((viewMode === "authors" || viewMode === "coauthors") && !authorsEnabled)
      viewMode = "overview";
    root.dataset.view = viewMode;
    currentCount.hidden = viewMode !== "compare" && viewMode !== "audit";
    for (const [m, btn] of tabBtns) btn.setAttribute("aria-pressed", String(viewMode === m));
    updateList(model, selected, viewMode === "compare");
    years.replaceChildren();
    option(years, "", t("years"));
    for (const [val, key] of presetDefs.slice(1)) option(years, val, t(key));
    model.years.forEach(y => option(years, y, y === "?" ? t("unknown") : y));
    years.value = year;
    for (const [val, btn] of presetButtons) btn.setAttribute("aria-pressed", String(years.value === val));
    body.replaceChildren();
    const library = Zotero.Libraries.get(libraryID);
    status.title = [library && library.name, `${t("recorded")} ${model.records}`, `${t("unique")} ${model.unique}`, t("scope")].filter(Boolean).join("  ·  ");
    status.textContent = [library && library.name, `${t("unique")} ${model.unique}`].filter(Boolean).join(" · ");
    imageBtn.hidden = viewMode !== "overview";
    copyBtn.hidden = viewMode === "compare" || viewMode === "audit";
    download.disabled = viewMode === "compare" ? !model.period.length : !rows.length;
    copyBtn.disabled = !rows.length;
    authorExport = null;
    coauthorExport = null;
    if (viewMode === "authors" || viewMode === "coauthors") {
      status.title = status.textContent = (library && library.name) || "";
      download.disabled = copyBtn.disabled = true;
      const authorCtx = { session, allRows: model.allRows, collectionID: authorCollectionID, onCollectionChange: (id: number | null) => (authorCollectionID = id), journalFilter: selected, publisherByJournal: model.publisherByJournal, yearFilter: year };
      const bindExport = (ready: boolean, scopedCount?: number) => {
        download.disabled = !ready;
        copyBtn.disabled = !ready;
        if (scopedCount !== undefined)
          currentCount.textContent = String(scopedCount);
      };
      if (viewMode === "authors") {
        renderAuthorsSection(body, libraryID, rows, days, drill, (data) => {
          authorExport = data;
          bindExport(Boolean(data?.rows.length), data?.summary.coverage.scopedPapers);
        }, undefined, authorCtx);
      }
      else {
        renderCoauthorsSection(body, libraryID, rows, days, drill, (data) => {
          coauthorExport = data;
          bindExport(Boolean(data?.pairs.length), data?.summary.scopedPapers);
        }, authorCtx);
      }
      return;
    }
    if (viewMode === "compare") {
      currentName.textContent = t("tabCompare");
      hintSlot.style.display = "none";
      const compared = model.comparison.filter(g => !picks.size || picks.has(g.name));
      currentCount.textContent = picks.size ? `${compared.length}/${picks.size}` : String(compared.length);
      download.disabled = !compared.length;
      const cmp = card("rankTable", true, t("compareHint"));
      renderJournalCompare(
        cmp,
        compared,
        journals,
        selected,
        (key) => {
          selected = key;
          rail.selected();
          viewMode = "overview";
          render(false);
          host.scrollTo(0, 0);
        },
      );
      intervals(true);
      comparison(card("compare", true), model, picks, drill);
      return;
    }
    if (viewMode === "audit") {
      const auditCard = add(body, "section", "wide records");
      const samples = subset?.extraRows.length ? subset.extraRows : subset ? rows.filter(r => subset!.keys.has(r.entry.itemKey)) : rows;
      const back = (labelKey: string, nextMode?: ViewMode) => {
        button(auditCard, labelKey, () => {
          if (nextMode && subset)
            selected = subset.journal;
          subset = undefined;
          if (nextMode)
            viewMode = nextMode;
          render(false);
        }).classList.add("reset-samples");
      };
      if (subset) {
        back(`tab${subset.origin[0].toUpperCase()}${subset.origin.slice(1)}`, subset.origin);
        back("allSamples");
      }
      const batch = button(auditCard, "extractBatch", async () => {
        const items = filtered.map(r => Zotero.Items.getByLibraryAndKey(libraryID, r.entry.itemKey)).filter((x): x is Zotero.Item => !!x && !x.deleted);
        if (items.length)
          await addon.hooks.onLintInBatch("tool-extract-publication-timeline", items, { automatic: true, force: true } as any);
        await refresh();
      });
      renderAuditSection(auditCard, owner, libraryID, samples, auditFilter, next => (auditFilter = next), (matched) => {
        filtered = matched;
        currentCount.textContent = `${subset ? `${subset.label} · ` : ""}n = ${matched.length}/${samples.length}`;
        batch.disabled = !matched.length;
        download.disabled = !matched.length;
      }, refresh, subset?.stage);
      return;
    }
    if (!rows.length) {
      add(card("none", true), "p", "muted", t(model.records ? "emptyPeriod" : "emptyLibrary"));
      return;
    }
    const setForecast = (value: string) => {
      forecastDate = value;
      render(false);
    };
    const audit = (target: AuditFilter) => {
      auditFilter = target;
      viewMode = "audit";
      render(false);
      host.scrollTo(0, 0);
    };
    renderOverview({ model, body, card, drill, days, fmt, forecastDate, setForecast, audit });
    intervals(false);
    const note = add(body, "details", "wide method");
    add(note, "summary", "", t("dataNote"));
    add(note, "p", "muted", `${t("scope")} ${insight(model)}`);
    if (trends.filter(r => r.n && r.name !== "?").length < 2)
      return;
    const trendCard = card("trend", true, t("trendNote"));
    trendCard.classList.add("annual");
    const activeFilter = years.value;
    renderTrendChart(doc, trendCard, trends, y => Boolean(activeFilter) && matchesYearFilter(y, activeFilter, model.latestYear), (targetYear) => {
      years.value = years.value === targetYear ? "" : targetYear;
      render(false);
      host.scrollTo(0, 0);
    });
  }
  async function refresh() {
    if (disposed)
      return;
    session.invalidate();
    const version = ++generation;
    await loadTimelineStore();
    if (owner.closed || !root.isConnected || generation !== version)
      return;
    if (timelineReadOnly()) {
      status.textContent = t("cacheProtected");
      body.replaceChildren();
      download.disabled = true;
      copyBtn.disabled = true;
      return;
    }
    const entries: StoredTimelineEntry[] = getAllTimelineEntriesSync().filter(e => e.libraryID === libraryID).map(withLocalIssn);
    query = createDashboardQuery(entries, libraryID);
    if (selected && !selected.startsWith("publisher:") && !query(selected, years.value, axis.value === "published").journals.has(selected))
      selected = "";
    render(false);
  }
  axis.onchange = () => {
    subset = undefined;
    render(true);
  };
  years.onchange = () => {
    subset = undefined;
    render(false);
  };
  void refresh().catch(() => {
    if (!disposed)
      status.textContent = t("failed");
  });
  return Object.assign(() => {
    session.invalidate();
    render(false);
  }, { dispose() {
    disposed = true;
    generation++;
    session.dispose();
    rail.dispose();
    content.remove?.();
  } });
}
