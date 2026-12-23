import type { FieldChange, ReportInfo } from "../../services/lint/reporter";
import type { BatchResult } from "../../services/lint/runner";
import { resolveAddonHost } from "../../kernel/host-globals";
import { attentionRank } from "../../services/lint/attention";
import { localizeFieldLabel } from "../../services/lint/report-diff";
import { formatDiffValue } from "../../services/lint/report-export";
import { createReporter } from "../../services/lint/reporter";
import { getPref } from "../../services/preferences/prefs";
import { getString } from "../../utils/locale";
import { createLogger } from "../../utils/logger";
import { renderItemHistory } from "./actions-pane-history";

interface ItemReport { notes: ReportInfo[]; changes: FieldChange[] }
const reports = new WeakMap<BatchResult, Map<number, ItemReport>>();
const logger = createLogger("item-report");

// Results are replaced between batches. Keep references to changes so undo remains visible.
export function getItemReport(batch: BatchResult, itemID: number) {
  if (!Number.isSafeInteger(itemID) || itemID <= 0)
    return;
  let index = reports.get(batch);
  if (!index) {
    const byItem = new Map<number, ItemReport>();
    const entry = (id: number) => {
      if (!byItem.has(id))
        byItem.set(id, { notes: [], changes: [] });
      return byItem.get(id)!;
    };
    for (const note of batch.records || []) {
      if (note.itemID > 0 && note.message)
        entry(note.itemID).notes.push(note);
    }
    for (const change of batch.changes || []) {
      if (change.itemID > 0)
        entry(change.itemID).changes.push(change);
    }
    reports.set(batch, byItem);
    index = byItem;
  }
  return index.get(itemID);
}

function preview(value: unknown) {
  const text = formatDiffValue(value);
  if (!text || text === "(empty)")
    return getString("sidebar-batch-empty");
  return text.length > 140 ? `${text.slice(0, 139)}…` : text;
}

function state(change: FieldChange) {
  switch (change.status) {
    case "reverted": return getString("report-revert-field-done");
    case "failed": return getString("sidebar-batch-failed");
    case "conflict": return getString("sidebar-batch-conflict");
    case "intermediate": return getString("sidebar-batch-intermediate");
    default: return getString(change.saved ? "report-diff-status-saved" : "report-diff-status-dry");
  }
}

export function createItemReport(doc: Document, item: Zotero.Item) {
  const host = resolveAddonHost();
  const batch: BatchResult | undefined = host?.runner?.lastResult;
  if (getPref("workflow.actionsPane.showBatchReport", true) === false)
    return;
  const row = batch && getItemReport(batch, item.id);
  if (!batch || !row)
    return renderItemHistory(doc, item);

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) => {
    const el = doc.createElementNS("http://www.w3.org/1999/xhtml", tag) as HTMLElementTagNameMap[K];
    if (text)
      el.textContent = text;
    return el;
  };
  const details = make("details");
  details.className = "metaref-item-report";
  details.setAttribute("data-item-id", String(item.id));
  const summary = make("summary", getString("sidebar-batch-heading"));
  summary.append(make("span", getString("sidebar-batch-counts", { args: { notes: row.notes.length, fields: row.changes.length } })));
  details.append(summary);
  // Only build previews on demand. No full report cloning or library access on selection.
  details.addEventListener("toggle", () => {
    if (!details.open || details.childElementCount > 1 || host.runner.lastResult !== batch)
      return;
    const body = make("div");
    body.className = "mf-batch-details";
    if (batch.cancelled)
      body.append(make("div", getString("sidebar-batch-cancelled")));
    const entries = [
      ...row.notes.map(note => ({ note, rank: attentionRank({ records: [note] }) })),
      ...row.changes.map(change => ({ change, rank: attentionRank({ changes: [change] }) })),
    ].sort((a, b) => b.rank - a.rank);
    for (const entry of entries.slice(0, 4)) {
      const line = make("div");
      line.className = "mf-batch-line";
      if ("note" in entry) {
        const { note } = entry;
        const level = note.level || "info";
        line.setAttribute("data-level", level);
        line.append(make("strong", getString(`sidebar-batch-${level}`)), doc.createTextNode(preview(note.message)));
      }
      else {
        const change = entry.change;
        const field = localizeFieldLabel(change.field);
        line.setAttribute("data-level", entry.rank === 2 ? "error" : "info");
        const before = make("span", `${getString("report-diff-before")}\u3000${preview(change.before)}`);
        before.className = "mf-batch-before";
        line.append(make("strong", field), doc.createTextNode(state(change)), before, make("span", `${getString("report-diff-after")}\u3000${preview(change.after)}`));
      }
      body.append(line);
    }
    const footer = make("div");
    footer.className = "mf-batch-footer";
    if (entries.length > 4)
      footer.append(make("span", getString("sidebar-batch-more", { args: { count: entries.length - 4 } })));
    const open = make("button", getString("sidebar-batch-open"));
    open.type = "button";
    open.addEventListener("click", (event) => {
      event.stopPropagation();
      if (open.disabled || !host.data.alive || host.runner.lastResult !== batch || !details.isConnected)
        return;
      open.disabled = true;
      void createReporter(batch.records, batch.changes, undefined, batch)
        .catch(error => logger.error("Could not open batch report", error))
        .finally(() => { open.disabled = false; });
    });
    footer.append(open);
    body.append(footer);
    details.append(body);
    renderItemHistory(doc, item, body);
  });
  return details;
}
