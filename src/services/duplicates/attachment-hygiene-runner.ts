import type { AttachmentAuditCandidate } from "./attachment-hygiene";
import type { AttachmentHygieneRoleConfig } from "./attachment-hygiene-roles";
import { extractParentItemMetadata } from "../metadata/attachment-role-policy";
import {
  classifyHygieneAttachment,
  detectAttachmentFormatTag,
  formatHygieneAttachmentTitle,
  formatHygieneFilename,
  isPdfAttachment,
  resolveHygieneTags,
} from "./attachment-hygiene-roles";

async function readPdfHeadText(att: Zotero.Item, signal?: AbortSignal): Promise<string> {
  try {
    if (typeof (Zotero as any).PDFWorker?.getFullText === "function") {
      const res = await (Zotero as any).PDFWorker.getFullText(att.id, 2);
      signal?.throwIfAborted();
      if (res?.text)
        return String(res.text);
    }
  }
  catch {
    // Fallback to indexed attachment text below
  }
  try {
    if ("attachmentText" in att) {
      const indexed = await (att as any).attachmentText;
      signal?.throwIfAborted();
      if (indexed)
        return String(indexed).slice(0, 4000);
    }
  }
  catch {
    // Ignore fulltext read failures
  }
  return "";
}

function isWritable(item: Zotero.Item): boolean {
  return !item.deleted
    && !(item as any).inTrash
    && (typeof item.isEditable !== "function" || item.isEditable());
}

export interface AuditRow {
  id: number;
  filename: string;
  title: string;
  role: string;
  linked: boolean;
  duplicateOf?: number;
  digest?: string;
  changes: AuditChange[];
}

export interface AuditChange {
  kind: "rename" | "title" | "tags" | "parent" | "trash";
  values: string[];
}

export async function planAttachmentRoles(
  item: Zotero.Item,
  candidates: readonly AttachmentAuditCandidate[],
  attachmentItems: ReadonlyMap<number, Zotero.Item>,
  rows: Map<number, AuditRow>,
  config: AttachmentHygieneRoleConfig,
  signal?: AbortSignal,
): Promise<void> {
  const parentMeta = extractParentItemMetadata(item);
  const liveCandidates = candidates.filter(c => c.linkMode !== 3 && c.exists);
  if (liveCandidates.length === 0)
    return;

  const preliminary: Array<{
    cand: AttachmentAuditCandidate;
    att: Zotero.Item;
    filename: string;
    headText: string;
    isPdf: boolean;
  }> = [];

  for (const cand of liveCandidates) {
    signal?.throwIfAborted();
    const att = attachmentItems.get(cand.id);
    if (!att || !isWritable(att))
      continue;
    const filename = String((att as any).attachmentFilename || cand.filePath?.split(/[/\\]/).pop() || "");
    const pdf = isPdfAttachment(filename, cand.contentType);
    const headText = pdf ? await readPdfHeadText(att, signal) : "";
    preliminary.push({ cand, att, filename, headText, isPdf: pdf });
  }

  const pdfCount = preliminary.filter(p => p.isPdf).length;
  let mainIndex = 0;
  let supplementIndex = 0;
  let snapshotIndex = 0;
  for (const entry of preliminary) {
    signal?.throwIfAborted();
    if (!isWritable(item) || !isWritable(entry.att))
      continue;

    const classification = classifyHygieneAttachment({
      filename: entry.filename,
      title: entry.cand.title,
      contentType: entry.cand.contentType,
      headText: entry.headText,
      parentMeta,
      customSupplementKeywords: config.customSupplementKeywords,
      isSoleNonSupplementPdf: entry.isPdf && pdfCount === 1,
    });
    if (classification.role === "other")
      continue;

    const row = rows.get(entry.cand.id)!;
    row.role = classification.role;
    let roleIndex = 1;
    if (classification.role === "main_pdf")
      roleIndex = ++mainIndex;
    else if (classification.role === "supplement")
      roleIndex = ++supplementIndex;
    else if (classification.role === "snapshot")
      roleIndex = ++snapshotIndex;

    if (config.renameFiles && !row.linked && typeof entry.att.renameAttachmentFile === "function") {
      const name = formatHygieneFilename(parentMeta, classification.role, roleIndex, config.filenameTemplate, entry.filename);
      if (name && name !== entry.filename)
        row.changes.push({ kind: "rename", values: [name] });
    }
    if (config.syncTitlePrefix) {
      const title = formatHygieneAttachmentTitle(row.title, parentMeta.title || "", classification.role, roleIndex, config);
      if (title && title !== row.title)
        row.changes.push({ kind: "title", values: [title] });
    }
    const tags = resolveHygieneTags(classification.role, detectAttachmentFormatTag(entry.filename, entry.cand.contentType), config);
    for (const kind of ["tags", "parent"] as const) {
      if (config.tagTarget !== "both" && config.tagTarget !== (kind === "parent" ? "parent" : "attachment"))
        continue;
      const target = kind === "parent" ? item : entry.att;
      const values = tags.filter(tag => !target.hasTag?.(tag));
      if (values.length)
        row.changes.push({ kind, values });
    }
  }
}
