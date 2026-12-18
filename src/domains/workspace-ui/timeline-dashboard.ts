import { saveSummaryImage } from "./analysis-export";
import { comparison, insight, exportReport } from "./journal-analysis";
import { submissionBars, type Rows } from "./submission-patterns";
import { analysisStyle } from "./analysis-style";
import type { StoredTimelineEntry } from "../../services/publication-timeline/store";
import type { AuditFilter } from "./timeline-dashboard-records";
import { addDaysISO, computeForecast, dashboardData, journalKey, matchesYearFilter } from "../../services/publication-timeline/dashboard-data";
import { buildTimelineAuditCSV } from "../../services/publication-timeline/stats";
import { getAllTimelineEntriesSync, loadTimelineStore, timelineReadOnly } from "../../services/publication-timeline/store";
import { add, button, t } from "../../services/publication-timeline/timeline-view";
import { journalBrowser } from "./journal-browser";
import { icon, renderBoxPlot, renderHistogram, renderJournalCompare, renderRevisionAndSources, renderStageBreakdown, renderTrendChart } from "./timeline-dashboard-charts";
import { renderAuditSection } from "./timeline-dashboard-records";
import { dashboardStyle } from "./timeline-dashboard-style";
type ViewMode = "overview" | "compare" | "audit";
const ICONS = {
  refresh: "M13.5 8a5.5 5.5 0 1 1-1.3-3.55M13.5 2.5v2.7h-2.7",
  download: "M8 2.5v7.5m0 0-3-3m3 3 3-3M2.5 12.5h11",
  copy: "M5.5 5.5h7v8h-7zM3.5 10.5v-7h7",
  warn: "M8 2.2 14.2 13H1.8L8 2.2ZM8 6.2v3.3M8 11.4h.01",
  calendar: "M3 4.5h10v9H3zM5.5 2.5v3M10.5 2.5v3M3 7.5h10",
  doc: "M4 2h5.5L13 5.5V14H4zM9.5 2v3.5H13",
  img: "M2.5 3.5h11v9h-11zM5.5 6.5a.8.8 0 1 0 0 .01M3 11l3-3 2.5 2.5 2-2 2.5 2.5",
};
export function mountDashboard(host: HTMLElement, owner: Window, libraryID: number, journal: string) {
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
  let viewMode: ViewMode = "overview";
  let auditFilter: AuditFilter = "all";
  let generation = 0;
  let forecastDate = "";
  const picks = new Set<string>();
  let filtered:Rows=[];

  let subset: {keys:Set<string>;label:string}|undefined;
  function drill(data:Rows,label:string){
    if(viewMode==="compare")selected="";
    subset={keys:new Set(data.map(r=>r.entry.itemKey)),label};
    auditFilter="all";viewMode="audit";render(false);host.scrollTo(0,0);
  }
  const fmt = (v: number | null) => v === null ? "—" : String(v);
  const days = (v: number | null) => v === null ? "—" : `${fmt(v)} ${t("unit")}`;
  const header = add(root, "header", "");
  const identity = add(header, "div", "identity");
  add(identity,"span","mark").append(icon(doc,"M2 13V8m4 5V3m4 10V6m4 7V1"));
  add(identity, "h1", "", t("panel"));
  const status = add(identity, "div", "status-bar", t("running"));
  const tools = add(header, "div", "tools");
  const copyBtn = button(tools, "shortCopy", async () => {
    const title = selected === "?" ? t("unknown") : model.journals.get(selected) || t("all");
    const lines = [
      `### ${title} (${t("panel")})`,
      `- ${t("sample")}: ${model.rows.length} | ${t("valid")}: ${model.cycle.n}`,
      `- ${t("median")}: ${days(model.cycle.median)} (Q1–Q3: ${fmt(model.cycle.q1)}–${fmt(model.cycle.q3)}) | ${t("average")}: ${days(model.cycle.average)}`,
      ...model.stages.map(([k, s]) => `- ${t(k)}: ${days(s.median)} (n=${s.n})`),
    ].join("\n");
    const helper = (owner as any).Cc?.["@mozilla.org/widget/clipboardhelper;1"]?.getService?.((owner as any).Ci.nsIClipboardHelper);
    if (helper?.copyString)
      helper.copyString(lines);
    else if (owner.navigator?.clipboard?.writeText)
      await owner.navigator.clipboard.writeText(lines);
    status.textContent = `${t("copied")} · ${title}`;
    copyBtn.classList.add("is-copied");
    owner.setTimeout(() => copyBtn.classList.remove("is-copied"), 1500);
  });
  copyBtn.prepend(icon(doc, ICONS.copy));
  const refreshBtn = button(tools, "shortRefresh", refresh);
  refreshBtn.prepend(icon(doc, ICONS.refresh));
  const exports = add(tools,"details","exports");
  const summary = add(exports,"summary","");
  summary.append(icon(doc,ICONS.download),doc.createTextNode(t("exportMenu")+" ▾"));
  const menu = add(exports,"div","export-list");
  menu.onclick=()=>{exports.open=false;};
  exports.onkeydown=(e:Event)=>{if((e as KeyboardEvent).key==="Escape")exports.open=false;};
  root.addEventListener("click",(e:Event)=>{if(!exports.contains(e.target as Node))exports.open=false;});
  const download = button(menu, "csv", async () => {
    const snapshot = (viewMode==="audit"?filtered:viewMode==="compare"?model.period.filter(r=>!picks.size||picks.has(r.journal)):model.rows.filter(r=>!subset||subset.keys.has(r.entry.itemKey))).map(r => r.entry);
    const { FilePicker } = (owner as any).ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
    const picker = new FilePicker();
    picker.init(owner, t("csv"), picker.modeSave ?? 1);
    picker.appendFilter("CSV", "*.csv");
    picker.defaultString = `MetaFlow-${new Date().toISOString().slice(0, 10)}.csv`;
    const rv = await picker.show();
    if ((rv === picker.returnOK || rv === picker.returnReplace) && picker.file) {
      await Zotero.File.putContentsAsync(picker.file, `\uFEFF${buildTimelineAuditCSV(snapshot)}`);
      status.textContent = `${t("saved")} · ${snapshot.length}`;
    }
  });
  download.prepend(icon(doc, ICONS.download));
  const reportBtn = button(menu, "report", () => exportReport(owner, root, `${currentName.textContent} · ${axis.selectedOptions[0]?.textContent} · ${years.selectedOptions[0]?.textContent}`, viewMode === "compare" ? t("pickHint") : insight(model)));
  reportBtn.prepend(icon(doc, ICONS.doc));
  const imageBtn = button(menu, "imageSummary", () => saveSummaryImage(owner, model, currentName.textContent || t("all"), `${axis.selectedOptions[0].textContent} · ${years.selectedOptions[0].textContent}`));
  imageBtn.prepend(icon(doc, ICONS.img));
  const split = add(root, "div", "split");
  const updateList = journalBrowser(split, (key) => {
    subset=undefined;selected = key;
    if (viewMode === "compare")
      viewMode = "overview";
    render(false);
    host.scrollTo(0, 0);
  },libraryID,picks,(exit)=>{subset=undefined;viewMode=exit?"overview":"compare";render(false);host.scrollTo(0,0);});
  const side=button(identity,"sidebar",()=>{side.setAttribute("aria-expanded",String(!split.classList.toggle("folded")));});
  side.title=t("sidebar");side.setAttribute("aria-label",t("sidebar"));
  side.replaceChildren(icon(doc,"M2 2h12v12H2zM6 2v12"));identity.prepend(side);
  const right = add(split, "div", "right");
  const contextBar = add(right, "div", "context-bar");
  const ctxTop = add(contextBar, "div", "context-top");
  const currentWrap = add(ctxTop, "div", "current-wrap");
  const currentName = add(currentWrap, "h2", "current");
  const currentCount = add(currentWrap, "span", "pill-count");
  const hintSlot = add(currentWrap, "span", "hint-pill");
  const viewTabs = add(header, "div", "view-tabs");
  header.insertBefore(viewTabs,tools);
  const tabBtns = new Map<ViewMode, HTMLButtonElement>();
  for (const [mode, key] of [["overview", "tabOverview"], ["compare", "tabCompare"], ["audit", "tabAudit"]] as const) {
    const btn = add(viewTabs, "button", "view-tab", t(key));
    btn.type = "button";
    btn.onclick = () => { subset = undefined; viewMode = mode; render(false); };
    tabBtns.set(mode, btn);
  }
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
    btn.onclick = () => { subset = undefined; years.value = val; render(false); };
    presetButtons.set(val, btn);
  }
  const body = add(right, "div", "layout");
  const option = (select: HTMLSelectElement, key: string, text: string) => { add(select, "option", "", text).value = key; };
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
  function stageRow(parent: HTMLElement, name: string, val: string, count: number, fraction: number, barCls = "bar", rowCls = "") {
    const row = add(parent, "div", rowCls ? `line ${rowCls}` : "line");
    add(row, "span", "", name);
    add(add(row, "div", "track"), "div", barCls).style.width = `${Math.max(0, Math.min(100, 100 * fraction))}%`;
    const rightVal = add(row, "strong", "", val);
    add(rightVal, "span", "n-meta", `n=${count}`);
  }
  function render(resetYears: boolean) {
    if (resetYears)
      years.value = "";
    model = dashboardData(entries, libraryID, selected, years.value, axis.value === "published");
    const { rows, cycle, trends, journals } = model;
    currentName.textContent = selected === "?" ? t("unknown") : journals.get(selected) || t("all");
    currentCount.textContent = `${t("valid")} ${cycle.n} / ${rows.length}`;
    currentCount.hidden=viewMode==="overview";
    if (cycle.n < 10 && viewMode === "overview") {
      hintSlot.style.display = "inline-flex";
      hintSlot.replaceChildren(icon(doc, ICONS.warn), doc.createTextNode(t(rows.length ? "limited" : "none")));
    }
    else { hintSlot.style.display = "none"; }
    for (const [m, btn] of tabBtns)
      btn.setAttribute("aria-pressed", String(viewMode === m));
    updateList(model, selected, viewMode==="compare");
    const year = years.value;
    years.replaceChildren();
    option(years, "", t("years"));
    for (const [val, key] of presetDefs.slice(1))
      option(years, val, t(key));
    model.years.forEach(y => option(years, y, y === "?" ? t("unknown") : y));
    years.value = year;
    for (const [val, btn] of presetButtons)
      btn.setAttribute("aria-pressed", String(years.value === val));
    body.replaceChildren();
    const library = Zotero.Libraries.get(libraryID);
    status.title = [library && library.name, `${t("recorded")} ${model.records}`, `${t("unique")} ${model.unique}`, t("scope")].filter(Boolean).join("  ·  ");
    status.textContent = [library && library.name, `${t("unique")} ${model.unique}`].filter(Boolean).join(" · ");
    imageBtn.hidden=viewMode!=="overview";
    copyBtn.hidden=viewMode==="compare"||viewMode==="audit";
    download.disabled = viewMode==="compare"?!model.period.length:!rows.length;
    copyBtn.disabled = !rows.length;
    if (viewMode === "compare") {
      currentName.textContent=t("tabCompare");hintSlot.style.display="none";currentCount.textContent=String(picks.size||model.comparison.length);
      const cmp = card("rankTable", true, t("compareHint"));
      renderJournalCompare(cmp, model.comparison.filter(g => !picks.size || picks.has(g.name)), journals, selected, (key) => {
        selected = key; viewMode = "overview"; render(false); host.scrollTo(0, 0);
      });
      comparison(card("compare",true),model,picks,drill);
      return;
    }
    if (viewMode === "audit") {
      const auditCard = add(body, "section", "wide records");
      const samples=rows.filter(r=>!subset||subset.keys.has(r.entry.itemKey));
      if(subset) button(auditCard,"allSamples",()=>{subset=undefined;render(false);}).classList.add("reset-samples");
      currentCount.textContent=(subset?subset.label+" · ":"")+"n = "+samples.length;
      const batch=button(auditCard,"extractBatch",async()=>{
        const items=filtered.map(r=>Zotero.Items.getByLibraryAndKey(libraryID,r.entry.itemKey)).filter((x):x is Zotero.Item=>!!x&&!x.deleted);
        if(items.length) await addon.hooks.onLintInBatch("tool-extract-publication-timeline",items,{automatic:true});
        await refresh();
      });
      renderAuditSection(auditCard, owner, libraryID, samples, auditFilter, (next) => {
        auditFilter = next;
      }, (matched) => { filtered = matched; batch.disabled = !matched.length; download.disabled = !matched.length; }, refresh);
      return;
    }
    if(!rows.length){
      add(card("none",true),"p","muted",t(model.records?"emptyPeriod":"emptyLibrary"));
      return;
    }
    const kpi = add(body, "div", "wide kpi");
    const covPct = rows.length ? Math.round(1000 * cycle.n / rows.length) / 10 : null;
    const revisedCount = rows.filter(r => r.view.revisions.length > 0).length;
    const metrics: ReadonlyArray<[string, string, string]> = [
      ["cycleMedian", days(cycle.median), cycle.q1 !== null && cycle.q3 !== null ? `Q1–Q3 ${fmt(cycle.q1)}–${fmt(cycle.q3)} ${t("unit")}` : ""],
      ["average", days(cycle.average), cycle.min !== null && cycle.max !== null ? `${t("range")} ${fmt(cycle.min)}–${fmt(cycle.max)} ${t("unit")}` : ""],
      ["sampleRatio", String(cycle.n), revisedCount ? `${t("revisedCount")} ${revisedCount}` : ""],
      ["coverage", covPct !== null ? `${covPct}%` : "—", ""],
    ];
    for (const [key, value, sub] of metrics) {
      const block = add(kpi, "div", "metric");
      add(block, "span", "muted", t(key));
      const val = add(block, "div", "metric-val");
      add(val, "b", "", value);
      if (key === "sampleRatio") {
        add(val, "span", "muted", " / ");
        add(val, "b", "denominator", String(rows.length));
      }
      if (key === "coverage" && covPct !== null) add(add(block, "div", "kpi-bar"), "div", "kpi-bar-fill").style.width = `${Math.min(100, covPct)}%`;
      else if (sub) add(block, "span", "metric-sub", sub);
    }
    const stageMap = new Map(model.stages);
    const baseDate = forecastDate ? new Date(`${forecastDate}T00:00:00Z`) : new Date();
    const forecast = computeForecast(cycle, stageMap.get("first")?.median ?? null, stageMap.get("total")?.median ?? null, Number.isFinite(+baseDate) ? baseDate : new Date());
    if (forecast && cycle.n >= 10) {
      const fc = add(body, "div", "wide forecast-bar");
      const fcTitle = add(fc, "div", "forecast-title");
      fcTitle.append(icon(doc, ICONS.calendar), doc.createTextNode(t("forecast")));
      const fcInput = add(fcTitle, "input", "forecast-date");
      fcInput.type = "date"; fcInput.value = forecastDate || addDaysISO(new Date(), 0);
      fcInput.onchange = () => { forecastDate = fcInput.value; render(false); };
      for (const [k, v] of [["forecastFirst", forecast.firstRevision || "—"], ["forecastAccept", forecast.acceptedFast && forecast.acceptedSlow ? `${forecast.acceptedFast} ~ ${forecast.acceptedSlow}` : forecast.acceptedMedian], ["forecastPub", forecast.published || "—"]] as const) {
        const item = add(fc, "div", "fc-item");
        add(item, "span", "", t(k)); add(item, "strong", "", v);
      }
    }
    const stagesCard = card("stageSummary", false, t("medianN"));
    stagesCard.classList.add("stages");
    renderStageBreakdown(stagesCard, stageMap.get("first")?.median ?? null, stageMap.get("last")?.median ?? null, stageMap.get("print")?.median ?? null);
    const stagePeak = Math.max(1, cycle.median ?? 0, ...model.stages.map(([, s]) => s.median ?? 0));
    stageRow(stagesCard, t("cycle"), days(cycle.median), cycle.n, (cycle.median ?? 0) / stagePeak, "bar", "is-lead");
    for (const [key, stat] of model.stages)
      stageRow(stagesCard, t(key), days(stat.median), stat.n, (stat.median ?? 0) / stagePeak, key === "web" || key === "print" ? "bar bar-post" : "bar");
    const distribution=card("distribution",false,"n = "+cycle.n);
    distribution.classList.add("distribution");
    renderHistogram(distribution,model.distribution);
    if(cycle.n>1)renderBoxPlot(distribution,cycle);
    body.querySelectorAll<HTMLElement>(".hist-col").forEach((el:HTMLElement,i:number)=>{
      const bin=model.distribution[i];
      if(!bin.count)return;
      el.tabIndex=0;el.setAttribute("role","button");
      el.onclick=()=>drill(rows.filter(r=>r.span!==null&&r.span>=bin.low&&r.span<bin.high),bin.label+" "+t("unit"));
      el.onkeydown=(e:Event)=>{if((e as KeyboardEvent).key==="Enter")el.click();};
    });
    const { dated, omitted } = model.calendar;
    const timeCard=card("calendar",true,t("dated")+" "+dated+" · "+t("omitted")+" "+omitted);
    timeCard.classList.add("submission-block");submissionBars(timeCard,rows,drill);
    const qualityCard = card("quality");

    if (rows.length) {
      const comp = add(qualityCard, "div", "comp-bar");
      if (cycle.n)
        add(comp, "div", "comp-ok").style.width = `${(cycle.n / rows.length) * 100}%`;
      if (model.missing)
        add(comp, "div", "comp-warn").style.width = `${(model.missing / rows.length) * 100}%`;
      if (model.invalid)
        add(comp, "div", "comp-bad").style.width = `${(model.invalid / rows.length) * 100}%`;
    }
    const qGrid = add(qualityCard, "div", "quality-grid");
    const qItems: ReadonlyArray<[string, number, string, AuditFilter]> = [
      ["filterValid", cycle.n, "ok", "valid"],
      ["manualCount", model.manual, model.manual ? "accent" : "", "manual"],
      ["missingDates", model.missing, model.missing ? "warn" : "", "missing"],
      ["excluded", model.invalid, model.invalid ? "bad" : "", "invalid"],
    ];
    for (const [labelKey, value, tone, target] of qItems) {
      const tile = add(qGrid, "button", "q-tile");
      tile.type = "button";
      const left = add(tile, "span", "q-label");
      add(left, "span", tone ? `q-dot ${tone}` : "q-dot");
      left.append(t(labelKey));
      const qVal = add(tile, "span", "q-val");
      add(qVal, "strong", "", String(value));
      if (rows.length && value > 0)
        add(qVal, "span", "q-pct", `${Math.round((value / rows.length) * 100)}%`);
      tile.onclick = () => { auditFilter = target; viewMode = "audit"; render(false); host.scrollTo(0, 0); };
    }
    const revCard = card("revisions");
    renderRevisionAndSources(revCard, model.revisionRounds, model.sources, (rounds) => {
      const matched = rows.filter(r => !r.invalid && (rounds === "3+" ? r.view.revisions.length >= 3 : r.view.revisions.length === Number(rounds)));
      if (matched.length) drill(matched, `${rounds} ${t("roundUnit")}`);
    });
    const note=add(body,"details","wide method");
    add(note,"summary","",t("dataNote"));
    add(note,"p","muted",t("scope")+" "+insight(model));
    if(trends.filter(r=>r.n&&r.name!=="?").length<2)return;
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
      status.textContent=t("cacheProtected");
      body.replaceChildren();download.disabled=true;copyBtn.disabled=true;
      return;
    }
    entries = getAllTimelineEntriesSync().filter(e => e.libraryID === libraryID);
    if (!dashboardData(entries, libraryID).journals.has(selected))
      selected = "";
    render(false);
  }
  root.addEventListener("keydown", (e: Event) => {
    const ke = e as KeyboardEvent;
    if (ke.key !== "/" || ke.ctrlKey || ke.metaKey || ke.altKey || ["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName))
      return;
    const input = root.querySelector<HTMLInputElement>(viewMode === "audit" ? ".sample-search" : ".find-journal");
    if (input) { ke.preventDefault(); input.focus(); input.select(); }
  });
  axis.onchange = () => {subset=undefined;render(true);};
  years.onchange = () => {subset=undefined;render(false);};
  void refresh().catch(() => {
    status.textContent = t("failed");
  });
}
