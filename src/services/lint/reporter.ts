import type { TagElementProps } from "zotero-plugin-toolkit";
import type { BatchResult } from "./runner";
import { useDialog } from "../../utils/dialog";
import { getString } from "../../utils/locale";
import { createLogger } from "../../utils/logger";
import { reportPage } from "../../utils/report-view";
import { getPref } from "../preferences/prefs";
import { attentionRank } from "./attention";
import { canUndoLastBatch } from "./batch-undo";
import { createReportActionButtons, createReportSummaryBar, createVisualDiffDetails } from "./report-diff";
import { REPORT_CSS } from "./report-style";
import { Rules } from "./rule-registry";

export interface FieldChange {
  itemID: number;
  ruleID: string;
  field: string;
  before: unknown;
  after: unknown;
  source?: string;
  saved: boolean;
  status?: "saved" | "intermediate" | "failed" | "conflict" | "unsaved" | "reverted";
}

export interface ReportInfo {
  audit?: import("../duplicates/attachment-hygiene-runner").AuditRow[];
  code?: string;
  level?: "info" | "warning" | "error";
  label?: string;
  message: string;
  action?: {
    label: string;
    callback: () => void | Promise<void>;
  };
  itemID: number;
  title: string;
  ruleID: string;
  field?: string;
  source?: string;
}

export function createReporter(infos: ReportInfo[], changes: FieldChange[] = [], summary?: string, batch?: BatchResult) {
  const entries = new Map<number, { itemID: number; title: string; infos: ReportInfo[]; changes: FieldChange[] }>();
  const entryFor = (itemID: number, title?: string) => {
    if (!entries.has(itemID)) {
      const item = itemID && Zotero.Items.get(itemID);
      entries.set(itemID, { itemID, title: title ?? (item ? item.getDisplayTitle() : String(itemID)), infos: [], changes: [] });
    }
    return entries.get(itemID)!;
  };
  infos.forEach(info => entryFor(info.itemID, info.title).infos.push(info));
  changes.forEach(change => entryFor(change.itemID).changes.push(change));

  const indexed = [...entries.values()].map(entry => ({
    ...entry,
    priority: attentionRank({ records: entry.infos, changes: entry.changes }),
    search: [entry.itemID, entry.title, ...entry.infos.flatMap(info => [info.ruleID, info.message, info.source]), ...entry.changes.flatMap(change => [change.field, change.source])].join(" ").normalize("NFKC").toLowerCase(),
  }));
  if (getPref("lint.quiet", false))
    indexed.sort((a, b) => b.priority - a.priority);
  let page = 0;
  const initial = reportPage(indexed);

  const { dialog, openAndWaitClose, close } = useDialog(new ztoolkit.Dialog(1, 1));
  const actions = createReportActionButtons(infos, changes, summary, batch, refresh);
  const exportIDs = new Set(["metaref-report-export-md", "metaref-report-save-md", "metaref-report-export-csv"]);
  const isExport = (action: TagElementProps) => exportIDs.has(String(action.properties?.id));
  const review = actions.filter(action => !isExport(action));
  const exports = actions.filter(isExport);
  dialog.addCell(0, 0, {
    tag: "div",
    styles: {
      display: "flex",
      flexDirection: "column",
      gap: "10px",
      width: "760px",
      maxWidth: "100%",
      color: "var(--fill-primary, CanvasText)",
      fontFamily: "system-ui, \"Microsoft YaHei UI\", sans-serif",
      fontSize: "14px",
    },
    properties: { id: "metaref-report-body" },
    children: [{ tag: "style", properties: { textContent: REPORT_CSS } }, ...(summary ? [{ tag: "p", properties: { textContent: summary } } satisfies TagElementProps] : []), createReportSummaryBar(infos, changes), {
      tag: "div",
      styles: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" },
      properties: { id: "metaref-report-actions" },
      children: [...review, {
        tag: "details",
        properties: { id: "metaref-report-exports" },
        children: [{ tag: "summary", properties: { textContent: getString("report-export") } }, ...exports, {
          tag: "button",
          properties: {
            id: "metaref-report-export",
            textContent: "JSON",
            onclick: async (event: Event) => {
              const button = event.currentTarget as HTMLButtonElement;
              button.disabled = true;
              try {
                const path = await new ztoolkit.FilePicker(getString("report-export"), "save", [["JSON", "*.json"]], "metaflow-report.json").open();
                if (path)
                  await Zotero.File.putContentsAsync(path, JSON.stringify({ reports: infos.map(({ action, ...info }) => info), changes }, null, 2));
              }
              catch (error) {
                button.textContent = getString("report-export-failed");
                createLogger("reporter").error("Report export failed:", error);
              }
              finally {
                button.disabled = false;
              }
            },
          },
        }],
      }],
    }, {
      tag: "div",
      properties: { id: "metaref-report-filter-row" },
      styles: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" },
      children: [{
        tag: "input",
        attributes: { "type": "search", "aria-label": getString("report-search") },
        properties: { id: "metaref-report-search", placeholder: getString("report-search"), oninput: () => refresh(true) },
      }, {
        tag: "select",
        attributes: { "aria-label": getString("report-filter") },
        properties: { id: "metaref-report-filter", onchange: () => refresh(true) },
        children: ["all", "warning", "error", "changed"].map(value => ({
          tag: "option",
          properties: { value, textContent: getString(`report-filter-${value}` as Parameters<typeof getString>[0]) },
        })),
      }, {
        tag: "button",
        properties: { id: "metaref-report-previous", textContent: getString("report-previous"), disabled: true, onclick: () => {
          page--;
          refresh();
        } },
      }, {
        tag: "span",
        attributes: { "aria-live": "polite", "role": "status" },
        properties: { id: "metaref-report-page", textContent: pageText(initial) },
      }, {
        tag: "button",
        properties: { id: "metaref-report-next", textContent: getString("report-next"), disabled: initial.pageCount <= 1, onclick: () => {
          page++;
          refresh();
        } },
      }],
    }, {
      tag: "div",
      properties: { id: "metaref-report-entries" },
      styles: { display: "flex", flexDirection: "column", gap: "12px" },
      children: initial.entries.map(createEntry),
    }],
  });

  function pageText(result: ReturnType<typeof reportPage>) {
    return getString("report-page", { args: { page: result.page + 1, pages: result.pageCount, count: result.total } });
  }

  function refresh(reset = false) {
    const doc = dialog.window.document;
    const undo = doc.getElementById("metaref-report-undo") as HTMLButtonElement | null;
    if (undo && batch)
      undo.disabled = !canUndoLastBatch(batch);
    const query = (doc.getElementById("metaref-report-search") as HTMLInputElement).value;
    const filter = (doc.getElementById("metaref-report-filter") as HTMLSelectElement).value;
    const result = reportPage(indexed, query, filter, reset ? 0 : page);
    page = result.page;
    const host = doc.getElementById("metaref-report-entries")!;
    host.replaceChildren();
    for (const entry of result.entries)
      ztoolkit.UI.appendElement(createEntry(entry), host);
    doc.getElementById("metaref-report-page")!.textContent = pageText(result);
    (doc.getElementById("metaref-report-previous") as HTMLButtonElement).disabled = page === 0;
    (doc.getElementById("metaref-report-next") as HTMLButtonElement).disabled = page + 1 >= result.pageCount;
  }

  function createEntry(entry: (typeof indexed)[number]): TagElementProps {
    return {
      tag: "div",
      attributes: { "data-metaref-report-item": String(entry.itemID) },
      styles: {
        border: "1px solid var(--color-border, color-mix(in srgb, CanvasText 14%, transparent))",
        borderRadius: "8px",
        padding: "12px 14px 9px",
        backgroundColor: "var(--color-background, Canvas)",
      },
      children: [
        {
          tag: "button",
          attributes: { type: "button" },
          properties: {
            textContent: entry.title,
            title: entry.itemID ? `#${entry.itemID}` : entry.title,
          },
          styles: {
            fontWeight: "600",
            marginBottom: "8px",
            display: "block",
            fontSize: "14px",
            color: "var(--fill-primary)",
            textDecoration: "none",
            textAlign: "left",
            border: "none",
            background: "transparent",
            padding: "0",
            cursor: "pointer",
          },
          listeners: [
            {
              type: "click",
              listener: () => {
                if (entry.itemID)
                  Zotero.getActiveZoteroPane()?.selectItem(entry.itemID);
              },
            },
          ],
        },
        ...entry.infos.map(createRuleResultRows),
        ...entry.changes.map(change => createVisualDiffDetails(change, refresh, batch, entry.changes)),
      ],
    };
  }

  function createRuleResultRows(info: ReportInfo): TagElementProps {
    return {
      tag: "div",
      styles: {
        display: "flex",
        alignItems: "baseline",
        flexWrap: "wrap",
        gap: "4px 8px",
        padding: "6px 10px",
        borderRadius: "5px",
        minHeight: "22px",
        backgroundColor:
          info.level === "info"
            ? "transparent"
            : info.level === "error"
              ? "color-mix(in srgb, var(--accent-red, #d43c46) 7%, transparent)"
              : "color-mix(in srgb, var(--accent-gold, #bd8000) 9%, transparent)",
        marginBottom: "6px",
      },
      children: [
        {
          tag: "a",
          properties: {
            textContent: info.label ?? (Rules.getByID(info.ruleID as ID) ? getString((Rules.getByID(info.ruleID as ID)!.nameKey || `rule-${info.ruleID}`) as Parameters<typeof getString>[0]) : info.ruleID),
          // href: `https://github.com/groele/Zotero-MetaFlow/blob/main/docs/rules/${info.ruleID}.md`,
          },
          styles: {
            fontWeight: "600",
            color: info.level === "info" ? "var(--fill-secondary, CanvasText)" : info.level === "error" ? "var(--color-invalid, #b81d29)" : "light-dark(#855600, #ffd585)",
            flex: "0 1 155px",
            fontSize: "13px",
            overflowWrap: "anywhere",
            textDecoration: "none",
          },
        },
        {
          tag: "label",
          properties: {
            textContent: info.message,
          },
          styles: {
            flex: "1 1 210px",
            minWidth: "0",
            color: "var(--fill-primary)",
            fontSize: "13px",
            lineHeight: "1.55",
            overflowWrap: "anywhere",
            whiteSpace: "pre-line",
          },
        },
        {
          tag: "button",
          styles: {
            display: info.action ? "inline-block" : "none",
            padding: "4px 10px",
            border: "none",
            cursor: "pointer",
            fontSize: "12px",
          },
          properties: {
            textContent: info.action?.label,
            onclick: async (event: Event) => {
              const button = event.currentTarget as HTMLButtonElement;
              if (button.disabled)
                return;
              button.disabled = true;
              try {
                await info.action?.callback();
              }
              catch (error) {
                createLogger("reporter").error("Report action failed:", error);
                return;
              }
              finally {
                button.disabled = false;
              }

              // If only one rule reports an issue for an item,
              // close the dialog when clicking the button
              if (infos.length === 1) {
                close();
              }
            },
          },
        },
      ],
    };
  }

  return openAndWaitClose(addon.data.config.addonName);
}

export { ProgressUI } from "./progress-ui";
