import type { SubsystemId } from "../../services/preferences/subsystems";
import { resolveAddonHost } from "../../kernel/host-globals";
import { isSubsystemEnabled } from "../../services/preferences/subsystems";
import { getString } from "../../utils/locale";

const XHTML_NS = "http://www.w3.org/1999/xhtml";

interface QuickChipSpec {
  ruleID: ID;
  subsystem: SubsystemId;
  l10nKey: string;
}

const QUICK_CHIPS: readonly QuickChipSpec[] = [
  { ruleID: "tool-download-supplementary", subsystem: "enrichment", l10nKey: "actions-pane-chip-si" },
  { ruleID: "tool-extract-publication-timeline", subsystem: "timeline", l10nKey: "actions-pane-chip-timeline" },
  { ruleID: "tool-audit-attachment-hygiene", subsystem: "duplicates", l10nKey: "actions-pane-chip-hygiene" },
];

export function createQuickActionChips(
  doc: Document,
  options: {
    item: Zotero.Item;
    disabled: boolean;
    onFinished: () => void;
  },
): HTMLElement | null {
  const visible = QUICK_CHIPS.filter(spec => isSubsystemEnabled(spec.subsystem));
  if (!visible.length)
    return null;

  const row = doc.createElementNS(XHTML_NS, "div") as HTMLElement;
  row.className = "metaref-quick-chips";
  for (const spec of visible) {
    const btn = doc.createElementNS(XHTML_NS, "button") as HTMLButtonElement;
    btn.type = "button";
    btn.className = "metaref-quick-chip";
    btn.setAttribute("data-rule-id", spec.ruleID);
    btn.textContent = getString(spec.l10nKey as any);
    btn.disabled = options.disabled;
    btn.addEventListener("click", () => {
      if (btn.disabled)
        return;
      btn.disabled = true;
      const host = resolveAddonHost();
      const lintPort = host?.kernel?.ports?.get?.("lint-engine");
      const run = lintPort?.runBatch
        ? lintPort.runBatch(spec.ruleID, [options.item])
        : host?.hooks?.onLintInBatch?.(spec.ruleID, [options.item]);
      void Promise.resolve(run).finally(() => {
        btn.disabled = options.disabled;
        options.onFinished();
      });
    });
    row.append(btn);
  }
  return row;
}
