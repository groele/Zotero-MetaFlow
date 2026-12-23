import type { TagElementProps } from "zotero-plugin-toolkit";
import type { FieldChange, ReportInfo } from "./reporter";
import type { BatchResult } from "./runner";
import { ClipboardHelper } from "zotero-plugin-toolkit";
import { resolveAddonHost } from "../../kernel/host-globals";
import { getString } from "../../utils/locale";
import { createLogger } from "../../utils/logger";
import { openReportTabs, reportWindow } from "../host/report-tabs";
import { getPref } from "../preferences/prefs";
import { canUndoLastBatch, revertSingleFieldChange, undoLastBatch } from "./batch-undo";
import { createReportSummaryBar, formatDiffValue, formatReportCSV, formatReportMarkdown } from "./report-export";

export { createReportSummaryBar, formatDiffValue, formatReportCSV, formatReportMarkdown };

export function localizeFieldLabel(field: string): string {
  if (!field || field === "itemType" || field === "creators" || field === "tags" || field === "relations")
    return field;
  try {
    const localized = Zotero?.ItemFields?.getLocalizedString?.(field);
    if (localized && typeof localized === "string")
      return localized;
  }
  catch {
    // Fallback to raw field name outside Zotero runtime
  }
  return field;
}

export function createVisualDiffDetails(change: FieldChange, onReverted?: () => void, batch?: BatchResult, history = batch?.changes ?? []): TagElementProps {
  const fieldLabel = localizeFieldLabel(change.field);
  const statusLabel = getString(change.status ? `report-diff-status-${change.status}` : change.saved ? "report-diff-status-saved" : "report-diff-status-dry");
  const summaryText = `${fieldLabel}${change.source ? ` · ${change.source}` : ""} · ${statusLabel}`;

  const revertBtn: TagElementProps[] = batch && change.saved && change.status !== "reverted"
    && change.field !== "relations" && change.itemID > 0
    && history.findLast(c => c.itemID === change.itemID && c.field === change.field && c.saved) === change
    && !history.some(c => c.itemID === change.itemID && c.field === "itemType" && c.saved)
    ? [{
      tag: "button",
      properties: {
        type: "button",
        className: "metaref-report-revert-btn",
        textContent: getString("report-revert-field"),
        onclick: async (event: Event) => {
          const btn = event.currentTarget as HTMLButtonElement | null;
          if (!btn || btn.disabled)
            return;
          btn.disabled = true;
          const ok = await revertSingleFieldChange(change.itemID, change.field, batch).catch((error) => {
            createLogger("report-diff").error("Failed to revert field", error);
            return undefined;
          });
          if (ok) {
            btn.textContent = getString("report-revert-field-done");
            onReverted?.();
          }
          else {
            btn.disabled = false;
            btn.textContent = getString(ok === undefined ? "report-undo-retry" : "report-revert-field-failed");
          }
        },
      },
      styles: {
        marginTop: "6px",
        fontSize: "11px",
        padding: "2px 8px",
        borderRadius: "6px",
        cursor: "pointer",
      },
    } satisfies TagElementProps]
    : [];

  return {
    tag: "details",
    children: [
      { tag: "summary", properties: { textContent: summaryText } },
      {
        tag: "div",
        styles: { display: "flex", flexDirection: "column", gap: "4px", marginTop: "6px" },
        children: [
          {
            tag: "div",
            children: [
              { tag: "div", properties: { textContent: getString("report-diff-before") }, styles: { fontSize: "11px", opacity: "0.75" } },
              {
                tag: "pre",
                properties: { textContent: formatDiffValue(change.before) },
                styles: {
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  margin: "2px 0",
                  padding: "6px 8px",
                  borderRadius: "6px",
                  background: "rgba(220, 38, 38, 0.08)",
                  borderLeft: "3px solid #dc2626",
                },
              },
            ],
          },
          {
            tag: "div",
            children: [
              { tag: "div", properties: { textContent: getString("report-diff-after") }, styles: { fontSize: "11px", opacity: "0.75" } },
              {
                tag: "pre",
                properties: { textContent: formatDiffValue(change.after) },
                styles: {
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  margin: "2px 0",
                  padding: "6px 8px",
                  borderRadius: "6px",
                  background: "rgba(22, 163, 74, 0.08)",
                  borderLeft: "3px solid #16a34a",
                },
              },
            ],
          },
          ...revertBtn,
        ],
      },
    ],
  };
}

async function copyMarkdownText(targetEl: HTMLElement | null, text: string): Promise<boolean> {
  const clipboard = targetEl?.ownerDocument?.defaultView?.navigator?.clipboard;
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(text);
      return true;
    }
    catch {
      // Fallback to ztoolkit clipboard below
    }
  }
  try {
    new ClipboardHelper().addText(text, "text/unicode").copy();
    return true;
  }
  catch {
    return false;
  }
}

export function createReportActionButtons(infos: ReportInfo[], changes: FieldChange[], summary?: string, batch?: BatchResult, refresh?: () => void): TagElementProps[] {
  const buttons: TagElementProps[] = [{
    tag: "button",
    properties: {
      id: "metaref-report-export-md",
      type: "button",
      textContent: getString("report-export-md"),
      onclick: async (event: Event) => {
        const btn = event.currentTarget as HTMLButtonElement | null;
        const ok = await copyMarkdownText(btn, formatReportMarkdown(infos, changes, summary));
        if (btn && ok)
          btn.textContent = `${getString("report-export-md")} ✓`;
      },
    },
  }, {
    tag: "button",
    properties: {
      id: "metaref-report-save-md",
      type: "button",
      textContent: getString("report-save-md"),
      onclick: async (event: Event) => {
        const btn = event.currentTarget as HTMLButtonElement | null;
        if (!btn || btn.disabled)
          return;
        btn.disabled = true;
        try {
          const path = await new ztoolkit.FilePicker(getString("report-save-md"), "save", [["Markdown", "*.md"]], "metaflow-report.md").open();
          if (path)
            await Zotero.File.putContentsAsync(path, formatReportMarkdown(infos, changes, summary));
        }
        catch (error) {
          btn.textContent = getString("report-export-failed");
          createLogger("report-diff").error("Markdown export failed:", error);
        }
        finally {
          btn.disabled = false;
        }
      },
    },
  }, {
    tag: "button",
    properties: {
      id: "metaref-report-export-csv",
      type: "button",
      textContent: getString("report-export-csv"),
      onclick: async (event: Event) => {
        const btn = event.currentTarget as HTMLButtonElement | null;
        if (!btn || btn.disabled)
          return;
        btn.disabled = true;
        try {
          const path = await new ztoolkit.FilePicker(getString("report-export-csv"), "save", [["CSV", "*.csv"]], "metaflow-report.csv").open();
          if (path)
            await Zotero.File.putContentsAsync(path, formatReportCSV(infos, changes));
        }
        catch (error) {
          btn.textContent = getString("report-export-failed");
          createLogger("report-diff").error("CSV export failed:", error);
        }
        finally {
          btn.disabled = false;
        }
      },
    },
  }];

  if (batch && canUndoLastBatch(batch)) {
    buttons.push({
      tag: "button",
      properties: {
        id: "metaref-report-undo",
        type: "button",
        textContent: getString("report-undo-batch"),
        onclick: async (event: Event) => {
          const btn = event.currentTarget as HTMLButtonElement | null;
          if (!btn || btn.disabled)
            return;
          btn.disabled = true;
          const res = await undoLastBatch(batch).catch((error) => {
            createLogger("report-diff").error("Failed to undo batch", error);
            return undefined;
          });
          if (!res) {
            btn.disabled = false;
            btn.textContent = getString("report-undo-retry");
            return;
          }
          refresh?.();
          btn.textContent = getString("report-undo-done", { args: res });
        },
      },
    });
  }

  const failedIDs = [...new Set(
    infos
      .filter(info => (info.level === "error" || info.level === "warning") && Number.isSafeInteger(info.itemID) && info.itemID > 0)
      .map(info => info.itemID),
  )];
  if (failedIDs.length > 0) {
    const win = reportWindow();
    if (win && getPref("report.libraryTabs", true)) {
      buttons.push({
        tag: "button",
        properties: {
          id: "metaref-report-open-tabs",
          type: "button",
          textContent: getString("report-open-tabs"),
          onclick: async (event: Event) => {
            const btn = event.currentTarget as HTMLButtonElement | null;
            if (!btn || btn.disabled || !getPref("report.libraryTabs", true))
              return;
            btn.disabled = true;
            try {
              const args = await openReportTabs(win, failedIDs);
              btn.textContent = args.selected ? getString("report-tabs-selected", { args }) : getString("report-tabs-failed");
            }
            catch {
              btn.textContent = getString("report-tabs-failed");
            }
            finally {
              btn.disabled = false;
            }
          },
        },
      });
    }
    buttons.push({
      tag: "button",
      properties: {
        id: "metaref-report-select-failed",
        type: "button",
        textContent: getString("report-select-failed-items"),
        onclick: async (event: Event) => {
          const btn = event.currentTarget as HTMLButtonElement | null;
          if (!btn || btn.disabled)
            return;
          btn.disabled = true;
          try {
            await Zotero.getActiveZoteroPane()?.selectItems(failedIDs);
          }
          finally {
            btn.disabled = false;
          }
        },
      },
    }, {
      tag: "button",
      properties: {
        id: "metaref-report-retry-failed",
        type: "button",
        textContent: getString("report-retry-failed-metadata"),
        onclick: async (event: Event) => {
          const btn = event.currentTarget as HTMLButtonElement | null;
          if (!btn || btn.disabled)
            return;
          btn.disabled = true;
          try {
            const failedItems = failedIDs
              .map(id => Zotero.Items.get(id))
              .filter((item): item is Zotero.Item => Boolean(item && !item.deleted));
            if (!failedItems.length)
              return;
            const host = resolveAddonHost();
            const lintPort = host?.kernel?.ports?.get?.("lint-engine");
            if (lintPort?.runBatch)
              await lintPort.runBatch("tool-update-metadata", failedItems, { review: true });
            else
              await host?.hooks?.onLintInBatch?.("tool-update-metadata", failedItems, { review: true });
          }
          finally {
            btn.disabled = false;
          }
        },
      },
    });
  }

  return buttons;
}
