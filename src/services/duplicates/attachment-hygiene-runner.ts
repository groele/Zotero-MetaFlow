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

export async function runAttachmentRoleGovernance(
  item: Zotero.Item,
  candidates: readonly AttachmentAuditCandidate[],
  attachmentItems: ReadonlyMap<number, Zotero.Item>,
  trashedIds: ReadonlySet<number>,
  config: AttachmentHygieneRoleConfig,
  signal?: AbortSignal,
): Promise<{ processed: number; renamed: number; titled: number; tagged: number; parentDirty: boolean }> {
  const parentMeta = extractParentItemMetadata(item);
  const liveCandidates = candidates.filter(c => c.linkMode !== 2 && c.exists && !trashedIds.has(c.id));
  if (liveCandidates.length === 0)
    return { processed: 0, renamed: 0, titled: 0, tagged: 0, parentDirty: false };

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
  let processed = 0;
  let renamed = 0;
  let titled = 0;
  let tagged = 0;
  let parentDirty = false;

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

    processed++;
    let roleIndex = 1;
    if (classification.role === "main_pdf")
      roleIndex = ++mainIndex;
    else if (classification.role === "supplement")
      roleIndex = ++supplementIndex;
    else if (classification.role === "snapshot")
      roleIndex = ++snapshotIndex;

    let attDirty = false;

    if (config.renameFiles && typeof (entry.att as any).renameAttachmentFile === "function") {
      const nextFilename = formatHygieneFilename(
        parentMeta,
        classification.role,
        roleIndex,
        config.filenameTemplate,
        entry.filename,
      );
      if (nextFilename && nextFilename !== entry.filename) {
        try {
          const ok = await (entry.att as any).renameAttachmentFile(nextFilename);
          signal?.throwIfAborted();
          if (ok) {
            renamed++;
            attDirty = true;
          }
        }
        catch {
          // Ignore file-system rename errors for individual attachments
        }
      }
    }

    if (config.syncTitlePrefix && typeof entry.att.setField === "function") {
      const currentTitle = String(entry.att.getField?.("title") || "");
      const nextTitle = formatHygieneAttachmentTitle(
        currentTitle,
        parentMeta.title || "",
        classification.role,
        roleIndex,
        {
          mainLabel: config.mainLabel,
          supplementLabel: config.supplementLabel,
          snapshotLabel: config.snapshotLabel,
        },
      );
      if (nextTitle && nextTitle !== currentTitle) {
        entry.att.setField("title", nextTitle);
        titled++;
        attDirty = true;
      }
    }

    const formatTag = detectAttachmentFormatTag(entry.filename, entry.cand.contentType);
    const tags = resolveHygieneTags(classification.role, formatTag, config);
    if (tags.length > 0) {
      let addedHere = false;
      if (config.tagTarget === "attachment" || config.tagTarget === "both") {
        for (const tag of tags) {
          if (!entry.att.hasTag?.(tag)) {
            entry.att.addTag?.(tag);
            attDirty = true;
            addedHere = true;
          }
        }
      }
      if (config.tagTarget === "parent" || config.tagTarget === "both") {
        for (const tag of tags) {
          if (!item.hasTag?.(tag)) {
            item.addTag?.(tag);
            parentDirty = true;
            addedHere = true;
          }
        }
      }
      if (addedHere)
        tagged++;
    }

    if (attDirty && typeof entry.att.saveTx === "function") {
      await entry.att.saveTx({ skipSelect: true });
      signal?.throwIfAborted();
    }
  }

  return { processed, renamed, titled, tagged, parentDirty };
}
