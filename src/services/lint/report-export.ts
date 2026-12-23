import type { TagElementProps } from "zotero-plugin-toolkit";
import type { FieldChange, ReportInfo } from "./reporter";
import { getString } from "../../utils/locale";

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
        const state = c.status ?? (c.saved ? "saved" : "unsaved");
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

function csvEscape(value: string): string {
  const safe = String(value ?? "");
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, "\"\"")}"` : safe;
}

export function formatReportCSV(infos: ReportInfo[], changes: FieldChange[]): string {
  const itemTitles = new Map<number, string>();
  for (const info of infos) {
    if (info.itemID && info.title && !itemTitles.has(info.itemID))
      itemTitles.set(info.itemID, info.title);
  }
  const rows: string[] = [
    ["kind", "itemID", "title", "ruleID", "level", "field", "source", "status", "before", "after", "message"].join(","),
  ];
  for (const change of changes) {
    rows.push([
      "change",
      String(change.itemID),
      itemTitles.get(change.itemID) ?? "",
      change.ruleID || "",
      "info",
      change.field,
      change.source || "",
      change.status ?? (change.saved ? "saved" : "unsaved"),
      formatDiffValue(change.before),
      formatDiffValue(change.after),
      "",
    ].map(csvEscape).join(","));
  }
  for (const info of infos) {
    rows.push([
      "diagnostic",
      String(info.itemID),
      info.title || "",
      info.ruleID || "",
      info.level || "info",
      info.field || "",
      info.source || "",
      "",
      "",
      "",
      info.message || "",
    ].map(csvEscape).join(","));
  }
  return rows.join("\n");
}

export function createReportSummaryBar(infos: ReportInfo[], changes: FieldChange[]): TagElementProps {
  const itemIDs = new Set<number>();
  let warnings = 0;
  let errors = 0;
  for (const info of infos) {
    if (info.itemID)
      itemIDs.add(info.itemID);
    if (info.level === "error")
      errors++;
    else if (info.level === "warning")
      warnings++;
  }
  let saved = 0;
  for (const change of changes) {
    if (change.itemID)
      itemIDs.add(change.itemID);
    if (change.saved)
      saved++;
  }
  const chip = (label: string, color: string): TagElementProps => ({
    tag: "span",
    properties: { textContent: label },
    styles: {
      display: "inline-flex",
      alignItems: "center",
      padding: "2px 8px",
      borderRadius: "5px",
      fontSize: "13px",
      fontWeight: "600",
      backgroundColor: `color-mix(in srgb, ${color} 8%, transparent)`,
      color,
    },
  });
  return {
    tag: "div",
    properties: { id: "metaref-report-summary-bar" },
    styles: { display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" },
    children: [
      chip(getString("report-stat-items", { args: { count: itemIDs.size } }), "var(--fill-primary, CanvasText)"),
      chip(getString("report-stat-changes", { args: { count: saved } }), "light-dark(#237545, #83d4a4)"),
      chip(getString("report-stat-warnings", { args: { count: warnings } }), "light-dark(#855600, #ffd585)"),
      chip(getString("report-stat-errors", { args: { count: errors } }), "var(--color-invalid, #b81d29)"),
    ],
  };
}
