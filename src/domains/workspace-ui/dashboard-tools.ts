import type { AuthorStatRow, AuthorStatsSummary } from "../../services/publication-timeline/author-stats";
import type { CoauthorPairStat, CoauthorStatsSummary } from "../../services/publication-timeline/coauthor-stats";
import type { dashboardData } from "../../services/publication-timeline/dashboard-data";
import type { Rows } from "./submission-patterns";
import { buildAuthorStatsCSV, buildAuthorSummaryMarkdown, buildCoauthorStatsCSV, buildCoauthorSummaryMarkdown } from "../../services/authors/author-export";
import { buildTimelineAuditCSV } from "../../services/publication-timeline/stats";
import { add, button, t } from "../../services/publication-timeline/timeline-view";
import { icon, svgEl } from "./timeline-dashboard-charts";

export const dashboardUnits = {
  fmt: (v: number | null) => v === null ? "—" : String(v),
  days: (v: number | null) => v === null ? "—" : `${v} ${t("unit")}`,
};

export function addDashboardMark(identity: HTMLElement, doc: Document) {
  const mark = add(identity, "span", "mark");
  const markSvg = svgEl(doc, "svg", { "viewBox": "0 0 20 20", "width": "20", "height": "20", "class": "mark-svg", "aria-hidden": "true" });
  markSvg.append(svgEl(doc, "rect", { x: "2", y: "10", width: "4", height: "8", rx: "1.5", fill: "#7956ef" }), svgEl(doc, "rect", { x: "8", y: "7", width: "4", height: "11", rx: "1.5", fill: "#3478fa" }), svgEl(doc, "rect", { x: "14", y: "3", width: "4", height: "15", rx: "1.5", fill: "#09b8d2" }), svgEl(doc, "path", { "d": "m2 6 4-4 3 1", "fill": "none", "stroke": "#ed609c", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" }));
  mark.append(markSvg);
}

export const ICONS = {
  refresh: "M13.5 8a5.5 5.5 0 1 1-1.3-3.55M13.5 2.5v2.7h-2.7",
  download: "M8 2.5v7.5m0 0-3-3m3 3 3-3M2.5 12.5h11",
  copy: "M5.5 5.5h7v8h-7zM3.5 10.5v-7h7",
  warn: "M8 2.2 14.2 13H1.8L8 2.2ZM8 6.2v3.3M8 11.4h.01",
  doc: "M4 2h5.5L13 5.5V14H4zM9.5 2v3.5H13",
  img: "M2.5 3.5h11v9h-11zM5.5 6.5a.8.8 0 1 0 0 .01M3 11l3-3 2.5 2.5 2-2 2.5 2.5",
};

interface ToolsOptions {
  owner: Window;
  header: HTMLElement;
  root: HTMLElement;
  status: HTMLElement;
  scopeName: () => string;
  days: (n: number | null) => string;
  fmt: (n: number | null) => string;
  refresh: () => Promise<void>;
  picks: Set<string>;
  state: () => {
    model: ReturnType<typeof dashboardData>;
    viewMode: string;
    filtered: Rows;
    subset?: { keys: Set<string> };
    authorExport?: { summary: AuthorStatsSummary; rows: AuthorStatRow[] } | null;
    coauthorExport?: { summary: CoauthorStatsSummary; pairs: CoauthorPairStat[] } | null;
  };
}
export type DashboardToolState = ReturnType<ToolsOptions["state"]>;

export function dashboardTools({ owner, header, root, status, scopeName, days, fmt, refresh, picks, state }: ToolsOptions) {
  const doc = owner.document;
  root.addEventListener("keydown", (e: Event) => {
    const ke = e as KeyboardEvent;
    const { viewMode } = state();
    if (ke.defaultPrevented || ke.isComposing || (e.target as HTMLElement)?.isContentEditable || ke.key !== "/" || ke.ctrlKey || ke.metaKey || ke.altKey || ["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName))
      return;
    const input = root.querySelector<HTMLInputElement>(viewMode === "audit" || viewMode === "authors" || viewMode === "coauthors" ? ".sample-search" : ".find-journal");
    if (input) {
      ke.preventDefault();
      input.focus();
      input.select();
    }
  });
  const tools = add(header, "div", "tools");
  const copyBtn = button(tools, "shortCopy", async () => {
    const { model, viewMode, authorExport, coauthorExport } = state();
    const title = scopeName();
    const lines = viewMode === "authors" && authorExport
      ? buildAuthorSummaryMarkdown(authorExport.summary, title, authorExport.rows)
      : viewMode === "coauthors" && coauthorExport
        ? buildCoauthorSummaryMarkdown(coauthorExport.summary, title, coauthorExport.pairs)
        : [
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
  const exports = add(tools, "details", "exports");
  const summary = add(exports, "summary", "");
  summary.append(icon(doc, ICONS.download), doc.createTextNode(`${t("exportMenu")} ▾`));
  const menu = add(exports, "div", "export-list");
  menu.onclick = () => {
    exports.open = false;
  };
  exports.onkeydown = (e: Event) => {
    if ((e as KeyboardEvent).key === "Escape")
      exports.open = false;
  };
  root.addEventListener("click", (e: Event) => {
    if (!exports.contains(e.target as Node))
      exports.open = false;
  });
  const download = button(menu, "csv", async () => {
    const { model, viewMode, filtered, subset, authorExport, coauthorExport } = state();
    const dateTag = new Date().toISOString().slice(0, 10);
    let csvText = "";
    let count = 0;
    let defaultName = `MetaFlow-${dateTag}.csv`;
    if (viewMode === "authors" && authorExport) {
      csvText = buildAuthorStatsCSV(authorExport.rows);
      count = authorExport.rows.length;
      defaultName = `MetaFlow-Authors-${dateTag}.csv`;
    }
    else if (viewMode === "coauthors" && coauthorExport) {
      csvText = buildCoauthorStatsCSV(coauthorExport.pairs);
      count = coauthorExport.pairs.length;
      defaultName = `MetaFlow-Coauthors-${dateTag}.csv`;
    }
    else {
      const snapshot = (
        viewMode === "audit"
          ? filtered
          : viewMode === "compare"
            ? model.period.filter(r => !picks.size || picks.has(r.journal))
            : model.rows.filter(r => !subset || subset.keys.has(r.entry.itemKey))
      ).map(r => r.entry);
      csvText = buildTimelineAuditCSV(snapshot);
      count = snapshot.length;
    }
    const { FilePicker } = (owner as any).ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
    const picker = new FilePicker();
    picker.init(owner, t("csv"), picker.modeSave ?? 1);
    picker.appendFilter("CSV", "*.csv");
    picker.defaultString = defaultName;
    const rv = await picker.show();
    if ((rv === picker.returnOK || rv === picker.returnReplace) && picker.file) {
      await Zotero.File.putContentsAsync(picker.file, `\uFEFF${csvText}`);
      status.textContent = `${t("saved")} · ${count}`;
    }
  });
  download.prepend(icon(doc, ICONS.download));
  return { tools, copyBtn, menu, download };
}
