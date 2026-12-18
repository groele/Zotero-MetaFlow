import type { StoredTimelineEntry } from "../../services/publication-timeline/store";
import { dashboardData, journalKey, matchesYearFilter } from "../../services/publication-timeline/dashboard-data";
import { buildTimelineAuditCSV } from "../../services/publication-timeline/stats";
import { getAllTimelineEntriesSync, loadTimelineStore } from "../../services/publication-timeline/store";
import { add, button, t } from "../../services/publication-timeline/timeline-view";
import { journalBrowser } from "./journal-browser";
import {
  icon,
  renderBoxPlot,
  renderHistogram,
  renderStageBreakdown,
  renderTrendChart,
} from "./timeline-dashboard-charts";
import { dashboardStyle } from "./timeline-dashboard-style";

const ICONS = {
  refresh: "M13.5 8a5.5 5.5 0 1 1-1.3-3.55M13.5 2.5v2.7h-2.7",
  download: "M8 2.5v7.5m0 0-3-3m3 3 3-3M2.5 12.5h11",
  warn: "M8 2.2 14.2 13H1.8L8 2.2ZM8 6.2v3.3M8 11.4h.01",
  layers: "M8 2.2 14 5.5 8 8.8 2 5.5 8 2.2ZM2 8.5 8 11.8 14 8.5M2 11.3 8 14.3 14 11.3",
  check: "M3 8.5 6.5 12 13 4.5",
  pie: "M8 2.2a5.8 5.8 0 1 0 5.8 5.8H8V2.2Z",
  clock: "M8 2.2a5.8 5.8 0 1 0 0 11.6 5.8 5.8 0 0 0 0-11.6ZM8 5v3.2l2.2 1.4",
  trend: "M2.2 11.5 6 7.7l2.6 2.6L13.8 5M10.5 5h3.3v3.3",
};

export function mountDashboard(host: HTMLElement, owner: Window, libraryID: number, journal: string) {
  const doc = owner.document;
  const shadow = host.attachShadow({ mode: "open" });
  const content = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  shadow.append(content);
  add(content, "style", "", dashboardStyle);
  const root = add(content, "main", "");
  root.id = "metaflow-dashboard";

  let entries: StoredTimelineEntry[] = [];
  let selected = journalKey(journal);
  let model = dashboardData([], libraryID);
  let generation = 0;

  const header = add(root, "header", "");
  const identity = add(header, "div", "identity");
  const brand = add(identity, "div", "brand");
  add(brand, "span", "brand-dot");
  brand.append("ZOTERO / METAFLOW");
  add(identity, "h1", "", t("panel"));
  const status = add(identity, "div", "status-bar", t("running"));
  const tools = add(header, "div", "tools");
  const refreshBtn = button(tools, "refresh", refresh);
  refreshBtn.prepend(icon(doc, ICONS.refresh));
  const download = button(tools, "csv", async () => {
    const snapshot = model.rows.map(r => r.entry);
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

  const split = add(root, "div", "split");
  const updateList = journalBrowser(split, (key) => {
    selected = key;
    render(false);
    host.scrollTo(0, 0);
  });
  const right = add(split, "div", "right");
  const contextBar = add(right, "div", "context-bar");
  const currentWrap = add(contextBar, "div", "current-wrap");
  const currentName = add(currentWrap, "h2", "current");
  const currentCount = add(currentWrap, "span", "pill-count");
  const hintSlot = add(currentWrap, "span", "hint-pill");
  const filters = add(contextBar, "div", "filters");
  const presets = add(filters, "div", "year-presets");
  const presetDefs = [
    ["", "years"],
    ["recent:1", "recent1"],
    ["recent:2", "recent2"],
    ["recent:3", "recent3"],
    ["recent:5", "recent5"],
  ] as const;
  const presetButtons = new Map<string, HTMLButtonElement>();
  const axis = add(filters, "select", "");
  const years = add(filters, "select", "");
  axis.setAttribute("aria-label", t("axisReceived"));
  years.setAttribute("aria-label", t("years"));
  for (const [val, key] of presetDefs) {
    const btn = add(presets, "button", "year-preset", t(key));
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(val === ""));
    btn.onclick = () => {
      years.value = val;
      render(false);
    };
    presetButtons.set(val, btn);
  }
  const body = add(right, "div", "layout");
  const option = (select: HTMLSelectElement, key: string, text: string) => {
    add(select, "option", "", text).value = key;
  };
  option(axis, "received", t("axisReceived"));
  option(axis, "published", t("axisPublished"));

  function card(key: string, wide = false, note = "") {
    const section = add(body, "section", wide ? "wide" : "");
    const head = add(section, "div", "card-head");
    const left = add(head, "div", "card-head-left");
    add(left, "h2", "", t(key));
    if (note)
      add(head, "span", "muted", note);
    return { section, head, left };
  }

  const fmt = (v: number | null) => v === null ? "—" : String(v);
  const days = (v: number | null) => v === null ? "—" : `${fmt(v)} ${t("unit")}`;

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

    if (cycle.n < 10) {
      hintSlot.style.display = "inline-flex";
      hintSlot.replaceChildren(icon(doc, ICONS.warn), doc.createTextNode(t(rows.length ? "small" : "none")));
    }
    else {
      hintSlot.style.display = "none";
    }

    updateList(model, selected);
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
    status.textContent = [library && library.name, `${t("recorded")} ${model.records}`, `${t("unique")} ${model.unique}`, t("scope")].join("  ·  ");
    download.disabled = !rows.length;

    const coveragePct = rows.length ? Math.round(cycle.n / rows.length * 1000) / 10 : null;
    const skew = cycle.average !== null && cycle.median !== null
      ? Math.round((cycle.average - cycle.median) * 10) / 10
      : null;
    const skewText = skew !== null
      ? `${skew >= 0 ? "+" : ""}${skew} ${t("unit")} vs ${t("median")}`
      : "";

    const kpi = add(body, "div", "wide kpi");
    const kpiDefs = [
      { key: "sample", value: String(rows.length), sub: `${t("unique")} ${model.unique}`, icon: ICONS.layers },
      { key: "valid", value: String(cycle.n), sub: `${t("missingDates")} ${model.missing} · ${t("excluded")} ${model.invalid}`, icon: ICONS.check },
      { key: "coverage", value: coveragePct === null ? "—" : `${coveragePct}%`, sub: "", pct: coveragePct, icon: ICONS.pie },
      { key: "median", value: days(cycle.median), sub: cycle.n ? `${t("quartiles")} ${fmt(cycle.q1)}–${fmt(cycle.q3)} ${t("unit")}` : "", primary: true, icon: ICONS.clock },
      { key: "average", value: days(cycle.average), sub: skewText || (cycle.n ? `${t("range")} ${fmt(cycle.min)}–${fmt(cycle.max)}` : ""), icon: ICONS.trend },
    ];
    for (const item of kpiDefs) {
      const block = add(kpi, "section", item.primary ? "kpi-primary" : "");
      const top = add(block, "div", "kpi-top");
      add(top, "div", "muted", t(item.key));
      top.append(icon(doc, item.icon, "kpi-icon"));
      add(block, "b", "", item.value);
      if (item.pct !== undefined && item.pct !== null)
        add(add(block, "div", "kpi-bar"), "div", "kpi-bar-fill").style.width = `${item.pct}%`;
      else if (item.sub)
        add(block, "div", "kpi-sub", item.sub);
    }

    const stagesCard = card("stages").section;
    const stageMap = new Map(model.stages);
    renderStageBreakdown(
      stagesCard,
      stageMap.get("first")?.median ?? null,
      stageMap.get("last")?.median ?? null,
      stageMap.get("print")?.median ?? stageMap.get("web")?.median ?? null,
    );
    const stagePeak = Math.max(1, cycle.median ?? 0, ...model.stages.map(([, s]) => s.median ?? 0));
    stageRow(stagesCard, t("cycle"), days(cycle.median), cycle.n, (cycle.median ?? 0) / stagePeak, "bar", "is-lead");
    for (const [key, stat] of model.stages) {
      const isPost = key === "web" || key === "print";
      stageRow(stagesCard, t(key), days(stat.median), stat.n, (stat.median ?? 0) / stagePeak, isPost ? "bar bar-post" : "bar");
    }

    const histCard = card("distribution", false, `${t("valid")} ${cycle.n}`).section;
    renderHistogram(histCard, model.distribution);

    const qualityCard = card("quality").section;
    renderBoxPlot(qualityCard, cycle);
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
    const revisedTotal = rows.filter(r => r.view.revisions.length).length;
    const qItems = [
      { label: t("revisedCount"), value: String(revisedTotal), tone: "ok" },
      { label: t("manualCount"), value: String(model.manual), tone: model.manual ? "accent" : "" },
      { label: t("missingDates"), value: String(model.missing), tone: model.missing ? "warn" : "" },
      { label: t("excluded"), value: String(model.invalid), tone: model.invalid ? "bad" : "" },
    ];
    for (const q of qItems) {
      const tile = add(qGrid, "div", "q-tile");
      const left = add(tile, "span", "q-label");
      add(left, "span", q.tone ? `q-dot ${q.tone}` : "q-dot");
      left.append(q.label);
      add(tile, "strong", "", q.value);
    }

    const trendCard = card("trend", false, t("trendNote")).section;
    const activeFilter = years.value;
    renderTrendChart(
      doc,
      trendCard,
      trends,
      y => Boolean(activeFilter) && matchesYearFilter(y, activeFilter, model.latestYear),
      (targetYear) => {
        years.value = years.value === targetYear ? "" : targetYear;
        render(false);
        host.scrollTo(0, 0);
      },
    );

    const details = card("samples", true);
    const matchCount = add(details.left, "span", "pill-count", String(rows.length));
    const search = add(details.head, "input", "sample-search");
    search.type = "search";
    search.placeholder = t("search");
    search.setAttribute("aria-label", t("search"));
    const head = add(details.section, "div", "sample-head");
    add(head, "span", "", "DOI / Key");
    add(head, "span", "", t("sort-name"));
    add(head, "span", "", t("cycle"));
    add(head, "span", "", t("unit"));
    const list = add(details.section, "div", "scroll");
    const show = () => {
      list.replaceChildren();
      const query = search.value.toLowerCase();
      const matched = rows.filter(r => [r.entry.doi, r.journal, r.entry.itemKey].join(" ").toLowerCase().includes(query));
      matchCount.textContent = `${matched.length} / ${rows.length}`;
      if (!matched.length) {
        add(list, "div", "empty-state", t(rows.length ? "noMatch" : "none"));
        return;
      }
      let offset = 0;
      const more = () => {
        for (const row of matched.slice(offset, offset + 50)) {
          const node = add(list, "button", "sample");
          const idWrap = add(node, "span", "sample-id");
          add(idWrap, "span", "", row.entry.doi || row.entry.itemKey);
          if (row.view.hasManualOverride)
            add(idWrap, "span", "tag-mini", t("manual"));
          add(node, "span", "muted", row.entry.journalTitle || t("unknown"));
          add(node, "span", "sample-dates", [row.view.received?.date || "—", row.view.accepted?.date || "—"].join(" → "));
          add(node, "span", row.invalid ? "sample-badge is-pending" : "sample-badge", row.invalid ? t("pending") : days(row.span));
          node.onclick = async () => {
            const item = await Zotero.Items.getByLibraryAndKeyAsync(libraryID, row.entry.itemKey);
            if (item && !item.deleted) {
              owner.Zotero_Tabs.select("zotero-pane");
              owner.focus();
              await owner.ZoteroPane.selectItem(item.id);
            }
            else {
              node.textContent = t("stale");
            }
          };
        }
        offset += 50;
        if (offset < matched.length) {
          const next = button(list, "more", () => {
            next.remove();
            more();
          });
        }
      };
      more();
    };
    search.oninput = show;
    show();
  }

  async function refresh() {
    const version = ++generation;
    await loadTimelineStore();
    if (owner.closed || !root.isConnected || generation !== version)
      return;
    entries = getAllTimelineEntriesSync().filter(e => e.libraryID === libraryID);
    const journals = dashboardData(entries, libraryID).journals;
    if (!journals.has(selected))
      selected = "";
    render(false);
  }
  axis.onchange = () => render(true);
  years.onchange = () => render(false);
  void refresh().catch(() => {
    status.textContent = t("failed");
  });
}
