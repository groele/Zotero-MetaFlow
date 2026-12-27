import { resolveAddonHost } from "../../kernel/host-globals";
import { getString } from "../../utils/locale";

export type ActionSummaryKey = "clean" | "saved" | "cancelled" | "failed" | "warning";
export type SidebarActionKind = "check" | "update" | "preprint";

export interface InterpretedActionStatus {
  level: "success" | "warning" | "error";
  summaryKey: ActionSummaryKey;
}

export interface IdleActionsStatus {
  level: "idle" | "readonly" | "success" | "warning" | "error";
  message: string;
  tooltip?: string;
  recommendedAction?: SidebarActionKind;
}

export function resolveIdleActionsStatus(item: Zotero.Item, editable: boolean, onSkip?: (error: unknown) => void): IdleActionsStatus {
  if (!editable)
    return { level: "readonly", message: getString("actions-pane-status-readonly") };
  const inspect = resolveAddonHost()?.kernel?.ports?.get?.("lint-engine")?.inspectDefects;
  if (typeof inspect === "function") {
    try {
      const defects = inspect(item) as ReadonlyArray<{
        code?: string;
        level: "error" | "warning" | "suggestion";
        message?: string;
        fixAction?: "update" | "format" | "preprint";
      }>;
      if (defects.length > 0) {
        const hasRetracted = defects.some(d => d.code === "editorial-retracted");
        const hasFormat = defects.some(d => d.fixAction === "format");
        const hasPreprint = defects.some(d => d.fixAction === "preprint");
        const hasUpdate = defects.some(d => d.fixAction === "update");
        return {
          level: hasRetracted ? "error" : "warning",
          message: hasRetracted
            ? getString("diag-editorial-retracted")
            : getString("actions-pane-status-defects", { args: { count: defects.length } }),
          tooltip: defects.map(d => d.message).filter(Boolean).join("\n"),
          recommendedAction: !hasFormat && hasPreprint ? "preprint" : !hasFormat && hasUpdate ? "update" : "check",
        };
      }
      return { level: "success", message: getString("actions-pane-status-healthy"), recommendedAction: "check" };
    }
    catch (error) {
      onSkip?.(error);
    }
  }
  return { level: "idle", message: getString("actions-pane-status-idle"), recommendedAction: "check" };
}

interface ActionResultSnapshot {
  cancelled?: boolean;
  failed?: number;
  preparationFailed?: number;
  saved?: number;
  warnings?: number;
  records?: ReadonlyArray<{ level?: string } | null | undefined>;
}

function count(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Missing results are not a clean pass. Warnings stay warnings; saves stay saved. */
export function interpretSidebarActionResult(result: ActionResultSnapshot | null | undefined): InterpretedActionStatus {
  if (result == null)
    return { level: "error", summaryKey: "failed" };
  if (result.cancelled)
    return { level: "warning", summaryKey: "cancelled" };

  const records = result.records ?? [];
  const hasError = count(result.failed) > 0
    || count(result.preparationFailed) > 0
    || records.some(record => record?.level === "error");
  if (hasError)
    return { level: "error", summaryKey: "failed" };
  if (count(result.saved) > 0)
    return { level: "success", summaryKey: "saved" };

  const hasWarning = count(result.warnings) > 0 || records.some(record => record?.level === "warning");
  if (hasWarning)
    return { level: "warning", summaryKey: "warning" };
  return { level: "success", summaryKey: "clean" };
}

function formatClockTime(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function formatDoneStatus(kind: SidebarActionKind, summaryKey: ActionSummaryKey): string {
  const key = kind === "check" ? "actions-pane-status-last-check" : "actions-pane-status-last-update";
  const summary = getString(`actions-pane-summary-${summaryKey}`);
  const time = formatClockTime();
  return getString(key, { args: { time, summary } });
}
