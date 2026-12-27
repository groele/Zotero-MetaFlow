import type { AttachmentAuditCandidate } from "./attachment-hygiene";
import type { AttachmentHygieneRoleConfig } from "./attachment-hygiene-roles";
import { extractParentItemMetadata } from "../metadata/attachment-role-policy";
import {
  classifyHygieneAttachment,
  detectAttachmentFormatTag,
  formatHygieneAttachmentTitle,
  formatHygieneFilename,
  isPdfAttachment,
  loadAttachmentHygieneRoleConfig,
  resolveHygieneTags,
} from "./attachment-hygiene-roles";

async function readPdfHeadText(att: Zotero.Item, signal?: AbortSignal): Promise<string> {
  try {
    if (typeof (Zotero as any).PDFWorker?.getFullText === "function") {
      const res = await (Zotero as any).PDFWorker.getFullText(att.id, 2);
      signal?.throwIfAborted();
      if (res?.text)
        return String(res.text).slice(0, 12000);
    }
  }
  catch {
    signal?.throwIfAborted();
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
    signal?.throwIfAborted();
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
  renameEligible?: boolean;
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
  identifyOnly = false,
): Promise<void> {
  const parentMeta = extractParentItemMetadata(item);
  const liveCandidates = candidates.filter(c => c.linkMode !== 3 && c.exists && !rows.get(c.id)?.duplicateOf);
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
    if (!att || (!identifyOnly && !isWritable(att)))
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
  const ranked = preliminary.map((entry) => {
    // Citations in the bibliography are not evidence that this is the parent article.
    const header = entry.headText.split(/(?:^|[\r\n])\s*(?:references|bibliography|参考文献)\s*(?:[:：\n]|$)/i, 1)[0];
    const classification = classifyHygieneAttachment({
      filename: entry.filename,
      title: entry.cand.title,
      contentType: entry.cand.contentType,
      headText: header,
      parentMeta,
      customSupplementKeywords: config.customSupplementKeywords,
      isSoleNonSupplementPdf: entry.isPdf && pdfCount === 1,
    });
    const evidence = classification.evidence;
    const rank = (evidence.includes("filename-main") ? 1 : 0) + (evidence.includes("parent-doi") ? 8 : 0)
      + (evidence.includes("parent-title") ? 4 : 0)
      + (evidence.includes("filename-matches-parent-title") ? 2 : 0);
    const doi = parentMeta.doi?.trim().toLowerCase().replace(/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)/, "");
    const first = header.slice(0, 900).match(/\b10\.\d{4,9}\/[^\s<>"]+/)?.[0]?.toLowerCase().replace(/[.,;]+$/, "");
    const conflict = Boolean(first && doi && first !== doi);
    const version = /^(?:accepted\s*(?:version|manuscript)|submitted\s*version|published\s*version|已提交版本|已接受版本|正式版|正文)$/i.test(entry.cand.title.trim());
    const renameEligible = classification.role !== "main_pdf" || rank >= 2 || (version && rank === 1);
    const uncertain = !renameEligible && !version && !/^full\s*text\s*pdf$/i.test(entry.cand.title.trim());
    return { entry, classification, rank, conflict, uncertain, renameEligible };
  });
  const mains = ranked.filter(r => r.classification.role === "main_pdf" && !r.conflict && !r.uncertain);
  const copySuffix = (name: string) => Number(/(?:_\d+| \(\d+\)|[ _-]copy)\.pdf$/i.test(name));
  mains.sort((a, b) => b.rank - a.rank
    || b.entry.cand.annotationCount - a.entry.cand.annotationCount
    || copySuffix(a.entry.filename) - copySuffix(b.entry.filename)
    || Number(a.entry.cand.linkMode === 2) - Number(b.entry.cand.linkMode === 2)
    || a.entry.cand.id - b.entry.cand.id);
  for (const candidate of ranked) {
    const { entry, classification, conflict, uncertain } = candidate;
    signal?.throwIfAborted();
    if (!identifyOnly && (!isWritable(item) || !isWritable(entry.att)))
      continue;
    if (conflict || uncertain || (classification.role === "main_pdf" && candidate !== mains[0])) {
      rows.get(entry.cand.id)!.role = conflict ? "foreign" : uncertain ? "uncertain" : "alternate";
      continue;
    }
    if (classification.role === "other")
      continue;

    const row = rows.get(entry.cand.id)!;
    row.role = classification.role;
    row.renameEligible = candidate.renameEligible;
    if (identifyOnly)
      continue;
    let roleIndex = 1;
    if (classification.role === "main_pdf")
      roleIndex = ++mainIndex;
    else if (classification.role === "supplement")
      roleIndex = ++supplementIndex;
    else if (classification.role === "snapshot")
      roleIndex = ++snapshotIndex;

    if (config.renameFiles && row.renameEligible && !row.linked && typeof entry.att.renameAttachmentFile === "function") {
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

// Shared read-only part of the audit. No file hashing, tags or rename proposals.
export async function identifyPdfRoles(item: Zotero.Item, files: Zotero.Item[], signal?: AbortSignal) {
  const rows = new Map<number, AuditRow>();
  const items = new Map<number, Zotero.Item>();
  const candidates: AttachmentAuditCandidate[] = [];
  for (const att of files) {
    const filename = att.attachmentFilename || "";
    const contentType = String(att.attachmentContentType || "");
    const linkMode = Number(att.attachmentLinkMode || 0);
    if (linkMode === 3 || att.deleted || (att as any).inTrash || !isPdfAttachment(filename, contentType))
      continue;
    const title = String(att.getField?.("title") || "");
    items.set(att.id, att);
    rows.set(att.id, { id: att.id, title, filename, linked: linkMode === 2, changes: [], role: "other" });
    candidates.push({ id: att.id, title, contentType, linkMode, exists: true, annotationCount: att.getAnnotations?.()?.length || 0, dateModifiedMs: 0 });
  }
  if (candidates.length)
    await planAttachmentRoles(item, candidates, items, rows, loadAttachmentHygieneRoleConfig(), signal, true);
  return rows;
}
