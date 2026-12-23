import type { InterpretedActionStatus } from "./actions-pane-status";
import { resolveAddonHost } from "../../kernel/host-globals";
import { canUndoLastBatch, fieldWasReverted, resolveUndoTargetResult, undoLastBatch } from "../../services/lint/batch-undo";
import { isWritableItem } from "../../services/transactions/item-write-policy";
import { getString } from "../../utils/locale";
import { createLogger } from "../../utils/logger";
import { createItemReport } from "./actions-pane-report";

export type DrawerActionKind = "check" | "update" | "preprint";
const logger = createLogger("actions-pane-drawer");

export interface DrawerDefect {
  code?: string;
  level: "error" | "warning" | "suggestion";
  field?: string;
  message: string;
  fixable?: boolean;
  fixAction?: "update" | "format" | "preprint";
}

const expandedItemIds = new Set<number>();

export function isDefectsExpanded(itemID: number): boolean {
  return expandedItemIds.has(itemID);
}

export function setDefectsExpanded(itemID: number, expanded: boolean): void {
  if (expanded)
    expandedItemIds.add(itemID);
  else
    expandedItemIds.delete(itemID);
}

export function toggleDefectsExpanded(itemID: number): boolean {
  const next = !expandedItemIds.has(itemID);
  setDefectsExpanded(itemID, next);
  return next;
}

export function clearExpandedDefects(validIds?: Set<number>): void {
  if (!validIds) {
    expandedItemIds.clear();
    return;
  }
  for (const id of [...expandedItemIds]) {
    if (!validIds.has(id))
      expandedItemIds.delete(id);
  }
}

export function readLintDefects(item: Zotero.Item): DrawerDefect[] {
  const lintPort = resolveAddonHost()?.kernel?.ports?.get?.("lint-engine") as
    | { inspectDefects?: (target: Zotero.Item) => DrawerDefect[] }
    | undefined;
  return lintPort?.inspectDefects?.(item) ?? [];
}

/**
 * Re-checks live item defects after a sidebar action completes so unresolved missing fields are never masked as clean.
 */
export function resolvePostActionStatus(
  kind: DrawerActionKind,
  outcome: InterpretedActionStatus,
  item: Zotero.Item,
  fallbackMessage: string,
): {
  level: "success" | "warning" | "error";
  message: string;
  recommendedAction: DrawerActionKind;
  defects: DrawerDefect[];
} {
  const defects = isWritableItem(item) ? readLintDefects(item) : [];
  const hasBlockingDefect = defects.some(d => d.level === "error" || d.level === "warning");
  if (outcome.level === "success" && defects.length > 0) {
    if (hasBlockingDefect)
      setDefectsExpanded(item.id, true);
    const hasRetracted = defects.some(d => d.code === "editorial-retracted");
    return {
      level: hasRetracted ? "error" : "warning",
      message: hasRetracted
        ? getString("diag-editorial-retracted")
        : outcome.summaryKey === "saved"
          ? getString("actions-pane-done-partial", { args: { count: defects.length } })
          : getString("actions-pane-status-defects", { args: { count: defects.length } }),
      recommendedAction: defects.some(d => d.fixAction === "preprint")
        ? "preprint"
        : defects.some(d => d.fixAction === "update")
          ? "update"
          : "check",
      defects,
    };
  }
  if (outcome.summaryKey === "clean" && defects.length === 0)
    setDefectsExpanded(item.id, false);
  return {
    level: outcome.level,
    message: fallbackMessage,
    recommendedAction: kind,
    defects,
  };
}

export interface ActionsDrawerOptions {
  item: Zotero.Item;
  defects: DrawerDefect[];
  disabled: boolean;
  onFixAction: (kind: DrawerActionKind) => void;
  onToggleDrawer: () => Promise<void>;
  onUndoStart?: () => boolean;
  onUndoDone: () => Promise<void>;
  onUndoEnd?: () => void;
}

/**
 * Builds the defect toggle pill, expandable defect list drawer, and inline undo pill for the Actions Pane.
 */
export function createActionsDrawerElements(doc: Document, options: ActionsDrawerOptions): HTMLElement[] {
  const elements: HTMLElement[] = [];
  const { item, defects, disabled, onFixAction, onToggleDrawer, onUndoDone } = options;
  const makeEl = <K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K] =>
    (typeof doc.createElementNS === "function"
      ? doc.createElementNS("http://www.w3.org/1999/xhtml", tag)
      : doc.createElement(tag)) as HTMLElementTagNameMap[K];

  if (defects.length > 0) {
    const expanded = isDefectsExpanded(item.id);
    const toggle = makeEl("button");
    toggle.type = "button";
    toggle.className = "metaref-defects-toggle";
    toggle.setAttribute("data-expanded", expanded ? "true" : "false");
    toggle.disabled = disabled;
    toggle.textContent = getString("actions-pane-view-defects", { args: { count: defects.length } });
    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      if (disabled)
        return;
      toggleDefectsExpanded(item.id);
      void onToggleDrawer();
    });
    elements.push(toggle);

    if (expanded) {
      const drawer = makeEl("div");
      drawer.className = "metaref-defects-drawer";
      drawer.setAttribute("data-item-id", String(item.id));

      for (const defect of defects) {
        const row = makeEl("div");
        row.className = "metaref-defect-row";
        row.setAttribute("data-level", defect.level);
        if (defect.code)
          row.setAttribute("data-defect-code", defect.code);

        const dot = makeEl("span");
        dot.className = "metaref-defect-dot";
        dot.setAttribute("aria-hidden", "true");

        const msg = makeEl("span");
        msg.className = "metaref-defect-msg";
        msg.textContent = defect.message;

        row.append(dot, msg);

        if (defect.fixable !== false) {
          const actionKind: DrawerActionKind = defect.fixAction === "preprint"
            ? "preprint"
            : defect.fixAction === "update"
              ? "update"
              : "check";
          const btn = makeEl("button");
          btn.type = "button";
          btn.className = "metaref-defect-fix-btn";
          btn.disabled = disabled;
          btn.textContent = getString(
            actionKind === "preprint"
              ? "actions-pane-preprint-short"
              : actionKind === "update"
                ? "actions-pane-update-short"
                : "actions-pane-check-short",
          );
          btn.addEventListener("click", (event) => {
            event.stopPropagation();
            if (!disabled)
              onFixAction(actionKind);
          });
          row.append(btn);
        }

        drawer.append(row);
      }

      elements.push(drawer);
    }
  }

  const report = createItemReport(doc, item);
  if (report)
    elements.push(report);

  if (canUndoLastBatch()) {
    const undoTarget = resolveUndoTargetResult();
    const itemSavedChanges = undoTarget?.changes.filter(
      change => change.itemID === item.id && !fieldWasReverted(undoTarget, change) && change.saved && change.field !== "relations",
    ) ?? [];
    if (undoTarget && itemSavedChanges.length > 0) {
      const bar = makeEl("div");
      bar.className = "metaref-undo-bar";

      const undoBtn = makeEl("button");
      undoBtn.type = "button";
      undoBtn.className = "metaref-undo-pill";
      undoBtn.disabled = disabled;
      undoBtn.textContent = `${getString("actions-pane-undo-last")} (${new Set(itemSavedChanges.map(c => c.field)).size})`;
      undoBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        if (disabled || undoBtn.disabled)
          return;
        if (options.onUndoStart && !options.onUndoStart())
          return;
        undoBtn.disabled = true;
        void (async () => {
          try {
            await undoLastBatch(undoTarget, item.id);
            await onUndoDone();
          }
          catch (error) {
            undoBtn.disabled = false;
            logger.error("Undo last batch failed:", error);
          }
          finally {
            options.onUndoEnd?.();
          }
        })();
      });

      bar.append(undoBtn);
      elements.push(bar);
    }
  }

  return elements;
}
