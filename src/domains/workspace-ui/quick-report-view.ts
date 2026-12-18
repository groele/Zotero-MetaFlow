import type { AuditRow } from "../../services/duplicates/attachment-hygiene-runner";
import { resolveZoteroHost } from "../../kernel/host-globals";
import { add, button, t } from "../../services/publication-timeline/timeline-view";

export function icon(doc: Document, id: string) {
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", id.includes("timeline")
    ? "M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M10 5v5l3 2"
    : id.includes("hygiene")
      ? "M10 2l7 3v5q0 5-7 8-7-3-7-8V5zM7 10l2 2 4-4"
      : "M10 2v10m-4-4 4 4 4-4M3 12v4q0 1 1 1h12q1 0 1-1v-4");
  svg.append(path);
  return svg;
}

export function auditView(body: HTMLElement, rows: AuditRow[], disabled: boolean, apply: (keys: Set<string>) => void) {
  const selected = new Set<string>();
  const boxes: HTMLInputElement[] = [];
  let submit: HTMLButtonElement | undefined;
  for (const row of rows) {
    const card = add(body, "div", "mf-file");
    add(card, "strong", "", t(row.role) + (row.linked ? ` · ${t("linked")}` : ""));
    add(card, "div", "mf-note", row.filename);
    if (row.duplicateOf)
      add(card, "div", "mf-note", `${t("duplicate")} · ${rows.find(r => r.id === row.duplicateOf)?.filename}`);
    for (const change of row.changes) {
      const line = add(card, "label", "mf-choice");
      const box = add(line, "input", "");
      box.type = "checkbox";
      box.disabled = disabled;
      boxes.push(box);
      const key = `${row.id}:${change.kind}`;
      const before = change.kind === "title" ? row.title : change.kind === "rename" ? row.filename : "";
      add(line, "span", "", [t(change.kind), before, change.values.join(", ")].filter(Boolean).join(" → "));
      box.addEventListener("change", () => {
        if (box.checked)
          selected.add(key);
        else
          selected.delete(key);
        for (const other of card.querySelectorAll("input")) {
          if (other !== box && (change.kind === "trash" || other.dataset.kind === "trash"))
            other.disabled = !!card.querySelector("input:checked");
        }
        if (submit)
          submit.disabled = selected.size === 0;
      });
      box.dataset.kind = change.kind;
    }
  }
  if (!boxes.length)
    return;
  submit = button(body, "apply", () => {
    if (selected.size && body.isConnected)
      apply(new Set(selected));
  });
  submit.classList.add("mf-apply");
  submit.disabled = true;
}

export async function supplementView(body: HTMLElement, item: Zotero.Item) {
  const host = resolveZoteroHost();
  for (const id of item.getAttachments()) {
    const att = await host.Items.getAsync(id);
    if (!att || att.deleted || att.parentItemID !== item.id)
      continue;
    const note = String(att.getNote?.() || "");
    if (!note.includes("MetaFlow Supplementary Provenance") && !att.hasTag?.("supplementary") && !att.hasTag?.("related-dataset"))
      continue;
    const card = add(body, "div", "mf-file");
    const filename = String(att.attachmentFilename || att.getField("title"));
    add(card, "strong", "", filename);
    const source = note.match(/Source: ([a-z0-9-]+)/i)?.[1] || "";
    const path = await att.getFilePathAsync();
    const stat = path && await (globalThis as any).IOUtils.stat(path).catch(() => null);
    add(card, "div", "mf-note", [filename.split(".").pop()?.toUpperCase(), stat ? `${(stat.size / 1024).toFixed(1)} KB` : t("missing"), source].filter(Boolean).join(" · "));
    if (stat) {
      button(card, "open", () => host.getActiveZoteroPane().viewAttachment(id));
      button(card, "locate", () => host.getActiveZoteroPane().showAttachmentInFilesystem(id));
    }
  }
}
