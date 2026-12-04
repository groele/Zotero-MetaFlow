import type { TagElementProps } from "zotero-plugin-toolkit";
import type { FieldChange, ReportInfo } from "./reporter";
import { ClipboardHelper } from "zotero-plugin-toolkit";
import { getString } from "../../utils/locale";
import { canUndoLastBatch, revertSingleFieldChange, undoLastBatch } from "./batch-undo";

export function formatDiffValue(value: unknown): string {
  if (value === null || value === undefined || value === "")
    return "(empty)";
  if (Array.isArray(value)) {
    if (value.length === 0)
      return "(empty)";
    const formatted = value.map((entry) => {
      if (entry && typeof entry === "object") {
        const rec = entry as Record<string, unknown>;
        if (typeof rec.tag === "string")
          return rec.tag;
        if (typeof rec.name === "string" && rec.name)
          return rec.name;
        if (typeof rec.lastName === "string" || typeof rec.firstName === "string")
          return [rec.lastName, rec.firstName].filter(Boolean).join(", ");
      }
      return typeof entry === "string" ? entry : JSON.stringify(entry);
    });
    return formatted.join("; ");
  }
  if (typeof value === "string")
    return value;
  return JSON.stringify(value, null, 2);
}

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

export function createVisualDiffDetails(change: FieldChange, onReverted?: () => void): TagElementProps {
  const fieldLabel = localizeFieldLabel(change.field);
  const statusLabel = getString(change.saved ? "report-diff-status-saved" : "report-diff-status-dry");
  const summaryText = `${fieldLabel}${change.source ? ` · ${change.source}` : ""} · ${statusLabel}`;

  const revertBtn: TagElementProps[] = change.saved && change.field !== "relations" && change.itemID > 0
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
          const ok = await revertSingleFieldChange(change.itemID, change.field);
          if (ok) {
            btn.textContent = getString("report-revert-field-done");
            onReverted?.();
          }
          else {
            btn.disabled = false;
            btn.textContent = getString("report-revert-field-failed");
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

export function formatReportMarkdown(infos: ReportInfo[], changes: FieldChange[], summary?: string): string {
  const lines: string[] = ["# Zotero MetaFlow Report"];
  if (summary)
    lines.push("", `> ${summary}`);
  lines.push("", `- Records: ${infos.length}`, `- Field changes: ${changes.length}`);

  const itemTitles = new Map<number, string>();
  for (const info of infos) {
    if (info.itemID && info.title && !itemTitles.has(info.itemID))
      itemTitles.set(info.itemID, info.title);
  }

  if (changes.length > 0) {
    lines.push("", "## Field Changes");
    const byItem = new Map<number, FieldChange[]>();
    for (const c of changes) {
      const list = byItem.get(c.itemID) ?? [];
      list.push(c);
      byItem.set(c.itemID, list);
    }
    for (const [itemID, itemChanges] of byItem) {
      const title = itemTitles.get(itemID) ?? `Item #${itemID}`;
      lines.push("", `### ${title} (ID: ${itemID})`);
      for (const c of itemChanges) {
        const src = c.source ? ` (${c.source})` : "";
        const state = c.saved ? "saved" : "dry-run";
        lines.push(`- **${c.field}**${src} [${state}]: \`${formatDiffValue(c.before)}\` -> \`${formatDiffValue(c.after)}\``);
      }
    }
  }

  if (infos.length > 0) {
    lines.push("", "## Diagnostics & Notes");
    for (const info of infos) {
      const level = (info.level || "info").toUpperCase();
      const title = info.title || (info.itemID ? `Item #${info.itemID}` : "Library");
      const rule = info.ruleID ? ` [${info.ruleID}]` : "";
      lines.push(`- **[${level}]** ${title}${rule}: ${info.message || ""}`);
    }
  }

  return lines.join("\n");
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

export function createReportActionButtons(infos: ReportInfo[], changes: FieldChange[], summary?: string): TagElementProps[] {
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
  }];

  if (canUndoLastBatch()) {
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
          const res = await undoLastBatch();
          btn.textContent = getString("report-undo-done", { args: res });
        },
      },
    });
  }

  return buttons;
}
