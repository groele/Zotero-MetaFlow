import type { AuditRow } from "../../services/duplicates/attachment-hygiene-runner";
import type { BatchResult } from "../../services/lint/runner";
import type { SubsystemId } from "../../services/preferences/subsystems";
import { resolveAddonHost } from "../../kernel/host-globals";
import { applyAudit, scanAttachments } from "../../services/duplicates/attachment-audit";
import { restoreAttachmentNames } from "../../services/duplicates/attachment-recovery";
import { showSupplementaryManifest } from "../../services/metadata/supplementary-manifest";
import { getPref } from "../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../services/preferences/subsystems";
import { ensureTimelineStyles } from "../../services/publication-timeline/timeline-styles";
import { currentTimelineEntry } from "../../services/publication-timeline/timeline-summary";
import { t, timeline } from "../../services/publication-timeline/timeline-view";
import { isWritableItem } from "../../services/transactions/item-write-policy";
import { getString } from "../../utils/locale";
import { createAbortController } from "../../utils/rule-execution";
import { message } from "./maintenance-results";
import { auditView, icon, supplementView } from "./quick-report-view";

const XHTML_NS = "http://www.w3.org/1999/xhtml";

export const ACTIONS_PANE_OBSERVED_PREFS = [
  "subsystem.tools",
  "subsystem.authors",
  "authors.works.enabled",
  "authors.onlineWorks.enabled",
  "authors.showItemCard",
  "supplementary.download.incremental",
  "duplicates.hygiene.renameHistory",
  "workflow.showActionsPane",
  "workflow.actionsPanePosition",
  "workflow.actionsPane.showBatchReport",
  "workflow.actionsPane.showItemHistory",
  "workflow.actionsPane.showQuickChips",
  "workflow.actionsPane.chip.supplementary",
  "workflow.actionsPane.chip.timeline",
  "workflow.actionsPane.chip.hygiene",
  "subsystem.enrichment",
  "subsystem.timeline",
  "subsystem.duplicates",
] as const;

export interface QuickChipStatusUpdate {
  level: "running" | "success" | "warning" | "error";
  message: string;
  audit?: AuditRow[];
}

interface QuickChipSpec {
  ruleID: ID;
  subsystem: SubsystemId;
  l10nKey: string;
  isEnabled: () => boolean;
}

const QUICK_CHIPS: readonly QuickChipSpec[] = [
  {
    ruleID: "tool-download-supplementary",
    subsystem: "enrichment",
    l10nKey: "actions-pane-chip-si",
    isEnabled: () => getPref("workflow.actionsPane.chip.supplementary", true) !== false,
  },
  {
    ruleID: "tool-extract-publication-timeline",
    subsystem: "timeline",
    l10nKey: "actions-pane-chip-timeline",
    isEnabled: () => getPref("workflow.actionsPane.chip.timeline", true) !== false,
  },
  {
    ruleID: "tool-audit-attachment-hygiene",
    subsystem: "duplicates",
    l10nKey: "actions-pane-chip-hygiene",
    isEnabled: () => getPref("workflow.actionsPane.chip.hygiene", true) !== false,
  },
];

function summarizeQuickChipResult(
  label: string,
  ruleID: string,
  itemID: number,
  result: BatchResult | undefined,
): QuickChipStatusUpdate {
  if (!result)
    return { level: "error", message: getString("actions-pane-chip-unavailable" as any) };
  const records = (result.records ?? []).filter(r =>
    (!r.itemID || r.itemID === itemID) && (!r.ruleID || r.ruleID === ruleID || r.ruleID === "item-save"));
  const messages = [...new Set(records.map(r => r.message).filter(Boolean))];
  if (result.failed || result.preparationFailed || records.some(r => r.level === "error")) {
    const failure = getString("actions-pane-chip-failed" as any, { args: { action: label } });
    return { level: "error", message: [failure, ...messages].join("\n") };
  }
  if (result.cancelled || !result.processed || !messages.length) {
    const key = result.cancelled ? "actions-pane-done-cancelled" : "actions-pane-chip-unavailable";
    return { level: "warning", message: [getString(key as any), ...messages].join("\n") };
  }
  return {
    level: result.warnings || records.some(r => r.level === "warning") ? "warning" : "success",
    audit: records.find(r => r.audit)?.audit,
    message: messages.join("\n"),
  };
}

let session = createAbortController();
const reports = new Map<number, Map<ID, QuickChipStatusUpdate>>();

export function clearQuickReports() {
  session.abort();
  session = createAbortController();
  reports.clear();
}

function renderReports(row: HTMLElement, doc: Document, options: Parameters<typeof createQuickActionChips>[1], visible: readonly QuickChipSpec[]) {
  const signal = session.signal;
  const itemID = options.item.id;
  const history = reports.get(itemID) ?? new Map<ID, QuickChipStatusUpdate>();
  const entries = [...history].reverse();
  const timelineID = "tool-extract-publication-timeline";
  const saved: QuickChipStatusUpdate = { level: "success", message: "" };
  if (!history.has(timelineID) && visible.some(s => s.ruleID === timelineID) && currentTimelineEntry(options.item))
    entries.push([timelineID, saved]);
  let latest = true;
  for (const [id, status] of entries) {
    const spec = visible.find(s => s.ruleID === id);
    if (!spec)
      continue;
    const details = doc.createElementNS(XHTML_NS, "details") as HTMLDetailsElement;
    details.className = "metaref-chip-report mf-history";
    details.setAttribute("data-level", status.level);
    details.setAttribute("data-report-id", id);
    details.open = latest && status !== saved;
    const trigger = row.querySelector?.<HTMLButtonElement>(`[data-rule-id="${id}"]`);
    if (details.open)
      trigger?.setAttribute("data-selected", "true");
    latest = false;
    const heading = doc.createElementNS(XHTML_NS, "summary") as HTMLElement;
    heading.className = "mf-heading";
    heading.append(icon(doc, id));
    const title = doc.createElementNS(XHTML_NS, "span");
    heading.append(title);
    title.textContent = getString(spec.l10nKey as any);
    const content = doc.createElementNS(XHTML_NS, "div") as HTMLElement;
    content.setAttribute("role", "status");
    content.className = "mf-content";
    const done = status.level !== "running" && status.level !== "error";
    let structured = false;
    if (done && id === timelineID) {
      // Manual edits replace the timeline only, preserving the live retry command.
      const body = doc.createElementNS(XHTML_NS, "div") as HTMLElement;
      structured = timeline(body, heading, options.item, options.disabled);
      if (structured)
        content.append(body);
      else if (status === saved)
        continue;
    }
    if (!structured || status.level === "warning") {
      const note = doc.createElementNS(XHTML_NS, "div");
      note.className = "mf-note";
      note.textContent = structured && status.message.includes("\n") ? status.message.split("\n").slice(0, -1).join("\n") : status.message;
      if (note.textContent)
        content.append(note);
    }
    const run = async (action: () => Promise<QuickChipStatusUpdate>) => {
      if (signal.aborted || options.disabled || !content.isConnected || options.tryStart?.() === false)
        return;
      const running: QuickChipStatusUpdate = { level: "running", message: t("running") };
      history.delete(id);
      history.set(id, running);
      try {
        options.onStatus?.(running);
        const update = await action();
        if (!signal.aborted)
          history.set(id, update);
      }
      catch {
        if (!signal.aborted)
          history.set(id, { level: "error", message: message("error") });
      }
      finally {
        if (!signal.aborted)
          options.onFinished();
      }
    };
    const rescan = async (summary: string, warning: boolean): Promise<QuickChipStatusUpdate> => {
      signal.throwIfAborted();
      const result = await scanAttachments(options.item, signal);
      return { audit: result.audit, level: warning || result.level === "warning" ? "warning" : "success", message: [summary, result.message].join("\n") };
    };
    if (status.audit) {
      const rows = status.audit;
      auditView(content, rows, options.disabled, (keys) => {
        void run(async () => {
          const errors = await applyAudit(options.item, rows, keys, signal);
          return rescan(errors.length ? errors.join("\n") : t("applied"), errors.length > 0);
        });
      });
    }
    if (done && id === "tool-download-supplementary")
      void supplementView(content, options.item).catch(() => {});
    const win = doc.defaultView;
    const command = (key: string, onClick: () => void) => {
      const button = doc.createElementNS(XHTML_NS, "button") as HTMLButtonElement;
      button.type = "button";
      button.className = "mf-small";
      button.textContent = message(key);
      button.disabled = options.disabled;
      button.addEventListener("click", onClick, { signal });
      content.append(button);
    };
    if (win && status.level !== "running") {
      if (id === "tool-download-supplementary" && getPref("supplementary.download.incremental", true)) {
        command("manifest", () => void run(async () => {
          await showSupplementaryManifest(options.item, win, signal);
          return status;
        }));
      }
      if (id === "tool-audit-attachment-hygiene" && isWritableItem(options.item) && getPref("duplicates.hygiene.renameHistory", true)) {
        command("restore", () => {
          if (content.isConnected && win.confirm(message("confirm"))) {
            void run(async () => {
              const counts = await restoreAttachmentNames(options.item, signal);
              return rescan(message("restored", counts), counts.skipped > 0);
            });
          }
        });
      }
    }
    if (trigger && status.level !== "running") {
      const retry = doc.createElementNS(XHTML_NS, "button") as HTMLButtonElement;
      retry.type = "button";
      retry.className = "mf-small";
      retry.textContent = t(id.includes("timeline") ? "extract" : "retry");
      retry.disabled = options.disabled;
      retry.addEventListener("click", () => trigger.click());
      content.append(retry);
    }
    details.append(heading, content);
    row.append(details);
  }
}

export function createQuickActionChips(
  doc: Document,
  options: {
    item: Zotero.Item;
    disabled: boolean;
    tryStart?: () => boolean;
    onStatus?: (status: QuickChipStatusUpdate) => void;
    onFinished: () => void;
  },
): HTMLElement | null {
  if (getPref("workflow.actionsPane.showQuickChips", true) === false)
    return null;

  const visible = QUICK_CHIPS.filter(
    spec => isSubsystemEnabled(spec.subsystem) && spec.isEnabled(),
  );
  if (!visible.length)
    return null;

  ensureTimelineStyles(doc);
  const signal = session.signal;
  const row = doc.createElementNS(XHTML_NS, "div") as HTMLElement;
  row.className = "metaref-quick-chips";
  for (const spec of visible) {
    const label = getString(spec.l10nKey as any);
    const btn = doc.createElementNS(XHTML_NS, "button") as HTMLButtonElement;
    btn.type = "button";
    btn.className = "metaref-quick-chip";
    btn.setAttribute("data-rule-id", spec.ruleID);
    const caption = doc.createElementNS(XHTML_NS, "span");
    caption.textContent = label;
    btn.append(icon(doc, spec.ruleID), caption);
    btn.disabled = options.disabled;
    const publish = (status: QuickChipStatusUpdate) => {
      if (signal.aborted)
        return;
      const id = options.item.id;
      const history = reports.get(id) ?? new Map<ID, QuickChipStatusUpdate>();
      history.delete(spec.ruleID);
      history.set(spec.ruleID, status);
      reports.delete(id);
      reports.set(id, history);
      if (reports.size > 64)
        reports.delete(reports.keys().next().value!);
      options.onStatus?.(status);
    };
    btn.addEventListener("click", () => {
      if (signal.aborted || btn.disabled || options.tryStart?.() === false)
        return;
      btn.disabled = true;
      publish({
        level: "running",
        message: getString("actions-pane-chip-running" as any, { args: { action: label } }),
      });
      void Promise.resolve().then(() => {
        const host = resolveAddonHost();
        const port = host?.kernel?.ports?.get?.("lint-engine");
        return port?.runBatch
          ? port.runBatch(spec.ruleID, [options.item])
          : host?.hooks?.onLintInBatch?.(spec.ruleID, [options.item]);
      }).then((res) => {
        publish(
          summarizeQuickChipResult(label, spec.ruleID, options.item.id, res as BatchResult | undefined),
        );
      }).catch(() => {
        publish({
          level: "error",
          message: getString("actions-pane-chip-failed" as any, { args: { action: label } }),
        });
      }).finally(() => {
        btn.disabled = options.disabled;
        if (!signal.aborted)
          options.onFinished();
      });
    });
    row.append(btn);
  }
  renderReports(row, doc, options, visible);
  return row;
}
