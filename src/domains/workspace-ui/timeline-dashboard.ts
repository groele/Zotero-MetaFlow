import type { StoredTimelineEntry } from "../../services/publication-timeline/store";
import type { Rows } from "./submission-patterns";
import type { AuditFilter } from "./timeline-dashboard-records";
import type { StageOptions } from "./timeline-stage-panel";
import { getPref } from "../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../services/preferences/subsystems";
import { dashboardData, journalKey, matchesYearFilter } from "../../services/publication-timeline/dashboard-data";
import { publishers, withLocalIssn } from "../../services/publication-timeline/publishers";
import { getAllTimelineEntriesSync, loadTimelineStore, timelineReadOnly } from "../../services/publication-timeline/store";
import { add, button, t } from "../../services/publication-timeline/timeline-view";
import { copySummaryImage } from "./analysis-export";
import { analysisStyle } from "./analysis-style";
import { dashboardTools, ICONS } from "./dashboard-tools";
import { comparison, exportReport, insight } from "./journal-analysis";
import { journalBrowser } from "./journal-browser";
import { renderAuthorsSection } from "./timeline-dashboard-authors";
import { icon, renderJournalCompare, renderTrendChart, svgEl } from "./timeline-dashboard-charts";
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
  add(content, "style", "", dashboardStyle + analysisStyle);
  const root = add(content, "main", "");
  root.id = "metaflow-dashboard";
  let entries: StoredTimelineEntry[] = [];
  let selected = journalKey(journal);
  let model = dashboardData([], libraryID);
  const scopeName = () => selected.startsWith("publisher:") ? publishers[selected.slice(10)]?.[0] || t("unidentified") : selected === "?" ? t("unknown") : model.journals.get(selected) || t("all");
  let viewMode: ViewMode = initialTab ?? "overview";
  let auditFilter: AuditFilter = "all";
  let generation = 0;
  let forecastDate = "";
  const picks = new Set<string>();
  let filtered: Rows = [];
  let authorCollectionID: number | null = initialCollectionID ?? null;
  let authorExport: any = null;
  let coauthorExport: any = null;

  let subset: { keys: Set<string>; label: string; extraRows?: Rows; origin?: "authors" | "coauthors" } | undefined;
  function drill(data: Rows, label: string, origin?: "authors" | "coauthors") {
    if (viewMode === "compare")
      selected = "";
    const existingKeys = new Set(model.rows.map(r => r.entry.itemKey));
    const extraRows = data.filter(r => !existingKeys.has(r.entry.itemKey));
    subset = { keys: new Set(data.map(r => r.entry.itemKey)), label, extraRows, origin };
    auditFilter = "all";
    viewMode = "audit";
    render(false);
    host.scrollTo(0, 0);
  }
  const fmt = (v: number | null) => (v === null ? "—" : String(v));
  const days = (v: number | null) => (v === null ? "—" : `${fmt(v)} ${t("unit")}`);
  const header = add(root, "header", "");
  const identity = add(header, "div", "identity");
  const mark = add(identity, "span", "mark");
  const markSvg = svgEl(doc, "svg", { "viewBox": "0 0 20 20", "width": "20", "height": "20", "class": "mark-svg", "aria-hidden": "true" });
  markSvg.append(svgEl(doc, "rect", { x: "2", y: "10", width: "4", height: "8", rx: "1.5", fill: "#7956ef" }), svgEl(doc, "rect", { x: "8", y: "7", width: "4", height: "11", rx: "1.5", fill: "#3478fa" }), svgEl(doc, "rect", { x: "14", y: "3", width: "4", height: "15", rx: "1.5", fill: "#09b8d2" }), svgEl(doc, "path", { "d": "m2 6 4-4 3 1", "fill": "none", "stroke": "#ed609c", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" }));
  mark.append(markSvg);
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
  const updateList = journalBrowser(split, (key) => {
    selected = key;
    openView(viewMode === "compare" ? "overview" : viewMode);
  }, libraryID, picks, exit => openView(exit ? "overview" : "compare"));
  const side = button(identity, "sidebar", () => {
    side.setAttribute("aria-expanded", String(!split.classList.toggle("folded")));
  });
  side.title = t("sidebar");
  side.setAttribute("aria-label", t("sidebar"));
  side.replaceChildren(icon(doc, "M2 2h12v12H2zM6 2v12"));
  identity.prepend(side);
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
  axis.setAttribute("aria-label", t("axisReceived"));
  years.setAttribute("aria-label", t("years"));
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
  const reportBtn = button(menu, "report", () => exportReport(owner, root, `${currentName.textContent} · ${axis.selectedOptions[0]?.textContent} · ${years.selectedOptions[0]?.textContent}`, viewMode === "compare" ? t("pickHint") : insight(model)));
  reportBtn.prepend(icon(doc, ICONS.doc));
  const imageBtn = button(menu, "imageSummary", async () => {
    if (await copySummaryImage(owner, model, currentName.textContent || t("all"), `${axis.selectedOptions[0]?.textContent || ""} · ${years.selectedOptions[0]?.textContent || ""}`))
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
    if (resetYears)
      years.value = "";
    let year = years.value;
    model = dashboardData(entries, libraryID, selected, year, axis.value === "published");
    if (year && !presetDefs.some(([val]) => val === year) && !model.years.includes(year)) {
      year = "";
      years.value = "";
      model = dashboardData(entries, libraryID, selected, "", axis.value === "published");
    }
    const { rows, cycle, trends, journals } = model;
    currentName.textContent = scopeName();
    currentCount.textContent = `${t("valid")} ${cycle.n} / ${rows.length}`;
    currentCount.hidden = viewMode === "overview";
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
      currentName.textContent = scopeName();
      hintSlot.style.display = "none";
      currentCount.textContent = t("running");
      const authorCtx = { collectionID: authorCollectionID, onCollectionChange: (id: number | null) => (authorCollectionID = id), journalFilter: selected, publisherByJournal: model.publisherByJournal, yearFilter: year };
      const bindExport = (ready: boolean, scopedCount?: number) => {
        download.disabled = !ready;
        copyBtn.disabled = !ready;
        if (scopedCount !== undefined)
          currentCount.textContent = String(scopedCount);
      };
      if (viewMode === "authors") {
        renderAuthorsSection(body, libraryID, rows, days, (items, label) => drill(items, label, "authors"), (data) => {
          authorExport = data;
          bindExport(Boolean(data?.rows.length), data?.summary.coverage.scopedPapers);
        }, undefined, authorCtx);
      }
      else {
        renderCoauthorsSection(body, libraryID, rows, days, (items, label) => drill(items, label, "coauthors"), (data) => {
          coauthorExport = data;
          bindExport(Boolean(data?.pairs.length), data?.summary.scopedPapers);
        }, authorCtx);
      }
      return;
    }
    if (viewMode === "compare") {
      currentName.textContent = t("tabCompare");
      hintSlot.style.display = "none";
      currentCount.textContent = String(picks.size || model.comparison.length);
      const cmp = card("rankTable", true, t("compareHint"));
      renderJournalCompare(
        cmp,
        model.comparison.filter(g => !picks.size || picks.has(g.name)),
        journals,
        selected,
        (key) => {
          selected = key;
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
      const samples = subset ? [...rows.filter(r => subset!.keys.has(r.entry.itemKey)), ...(subset.extraRows ?? [])] : rows;
      const back = (labelKey: string, nextMode?: ViewMode) => {
        button(auditCard, labelKey, () => {
          subset = undefined;
          if (nextMode)
            viewMode = nextMode;
          render(false);
        }).classList.add("reset-samples");
      };
      if (subset?.origin)
        back(subset.origin === "authors" ? "tabAuthors" : "tabCoauthors", subset.origin);
      if (subset)
        back("allSamples");
      currentCount.textContent = `${subset ? `${subset.label} · ` : ""}n = ${samples.length}`;
      const batch = button(auditCard, "extractBatch", async () => {
        const items = filtered.map(r => Zotero.Items.getByLibraryAndKey(libraryID, r.entry.itemKey)).filter((x): x is Zotero.Item => !!x && !x.deleted);
        if (items.length)
          await addon.hooks.onLintInBatch("tool-extract-publication-timeline", items, { automatic: true, force: true } as any);
        await refresh();
      });
      renderAuditSection(auditCard, owner, libraryID, samples, auditFilter, next => (auditFilter = next), (matched) => {
        filtered = matched;
        batch.disabled = !matched.length;
        download.disabled = !matched.length;
      }, refresh);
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
    entries = getAllTimelineEntriesSync().filter(e => e.libraryID === libraryID).map(withLocalIssn);
    if (!selected.startsWith("publisher:") && !dashboardData(entries, libraryID).journals.has(selected))
      selected = "";
    render(false);
  }
  root.addEventListener("keydown", (e: Event) => {
    const ke = e as KeyboardEvent;
    if (ke.key !== "/" || ke.ctrlKey || ke.metaKey || ke.altKey || ["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName))
      return;
    const input = root.querySelector<HTMLInputElement>(viewMode === "audit" || viewMode === "authors" || viewMode === "coauthors" ? ".sample-search" : ".find-journal");
    if (input) {
      ke.preventDefault();
      input.focus();
      input.select();
    }
  });
  axis.onchange = () => {
    subset = undefined;
    render(true);
  };
  years.onchange = () => {
    subset = undefined;
    render(false);
  };
  void refresh().catch(() => {
    status.textContent = t("failed");
  });
  return () => render(false);
}
