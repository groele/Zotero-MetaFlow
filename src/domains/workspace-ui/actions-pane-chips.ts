import type { BatchResult } from "../../services/lint/runner";
import type { SubsystemId } from "../../services/preferences/subsystems";
import { resolveAddonHost } from "../../kernel/host-globals";
import { getPref } from "../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../services/preferences/subsystems";
import { getString } from "../../utils/locale";

const XHTML_NS = "http://www.w3.org/1999/xhtml";

export const ACTIONS_PANE_OBSERVED_PREFS = [
  "workflow.showActionsPane",
  "workflow.actionsPanePosition",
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
  if (!result) {
    return {
      level: "success",
      message: getString("actions-pane-chip-done" as any, { args: { action: label } }),
    };
  }
  const records = Array.isArray(result.records)
    ? result.records.filter(r => (!r.itemID || r.itemID === itemID) && (!r.ruleID || r.ruleID === ruleID))
    : [];
  const lastRecord = records[records.length - 1];
  if (lastRecord?.message) {
    const level = lastRecord.level === "error"
      ? "error"
      : lastRecord.level === "warning"
        ? "warning"
        : "success";
    return { level, message: lastRecord.message };
  }
  if (result.failed > 0 || result.preparationFailed > 0) {
    return {
      level: "error",
      message: getString("actions-pane-chip-failed" as any, { args: { action: label } }),
    };
  }
  return {
    level: "success",
    message: getString("actions-pane-chip-done" as any, { args: { action: label } }),
  };
}

export function createQuickActionChips(
  doc: Document,
  options: {
    item: Zotero.Item;
    disabled: boolean;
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

  const row = doc.createElementNS(XHTML_NS, "div") as HTMLElement;
  row.className = "metaref-quick-chips";
  for (const spec of visible) {
    const label = getString(spec.l10nKey as any);
    const btn = doc.createElementNS(XHTML_NS, "button") as HTMLButtonElement;
    btn.type = "button";
    btn.className = "metaref-quick-chip";
    btn.setAttribute("data-rule-id", spec.ruleID);
    btn.textContent = label;
    btn.disabled = options.disabled;
    btn.addEventListener("click", () => {
      if (btn.disabled)
        return;
      btn.disabled = true;
      options.onStatus?.({
        level: "running",
        message: getString("actions-pane-chip-running" as any, { args: { action: label } }),
      });
      const host = resolveAddonHost();
      const lintPort = host?.kernel?.ports?.get?.("lint-engine");
      const run = lintPort?.runBatch
        ? lintPort.runBatch(spec.ruleID, [options.item])
        : host?.hooks?.onLintInBatch?.(spec.ruleID, [options.item]);
      void Promise.resolve(run)
        .then((res) => {
          options.onStatus?.(
            summarizeQuickChipResult(label, spec.ruleID, options.item.id, res as BatchResult | undefined),
          );
        })
        .catch(() => {
          options.onStatus?.({
            level: "error",
            message: getString("actions-pane-chip-failed" as any, { args: { action: label } }),
          });
        })
        .finally(() => {
          btn.disabled = options.disabled;
          options.onFinished();
        });
    });
    row.append(btn);
  }
  return row;
}
