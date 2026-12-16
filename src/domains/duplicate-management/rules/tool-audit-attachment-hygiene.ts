import type { AttachmentAuditCandidate } from "../../../services/duplicates/attachment-hygiene";
import {
  analyzeItemAttachmentHygiene,
  readLocalFileAuditMeta,
} from "../../../services/duplicates/attachment-hygiene";
import { defineRule } from "../../../services/lint/rule-base";
import { getPref } from "../../../services/preferences/prefs";
import { getString } from "../../../utils/locale";

export const ToolAuditAttachmentHygiene = defineRule({
  id: "tool-audit-attachment-hygiene",
  category: "tool",
  scope: "item",
  async apply({ item, signal, report }) {
    const checkDupes = getPref("duplicates.hygiene.checkDuplicateFiles" as any, true) !== false;
    const autoTrashDupes = getPref("duplicates.hygiene.trashRedundantFiles" as any, false) === true;
    const checkBroken = getPref("duplicates.hygiene.checkBrokenLinks" as any, true) !== false;
    const checkUntitled = getPref("duplicates.hygiene.checkUntitledItems" as any, true) !== false;
    const tagFlagged = getPref("duplicates.hygiene.addAuditTags" as any, false) === true;

    const attachmentIDs = item.getAttachments?.() || [];
    const attachments: AttachmentAuditCandidate[] = [];
    const attachmentItems = new Map<number, Zotero.Item>();

    for (const attID of attachmentIDs) {
      if (signal?.aborted)
        return;
      const att = await Zotero.Items.getAsync(attID);
      if (!att || att.deleted || (att as any).inTrash)
        continue;
      const linkMode = Number((att as any).attachmentLinkMode ?? 0);
      const contentType = String((att as any).attachmentContentType || "");
      const filePath = typeof (att as any).getFilePathAsync === "function"
        ? await (att as any).getFilePathAsync()
        : undefined;

      let exists = linkMode === 2;
      let fileSize: number | undefined;
      let sha256: string | undefined;
      if (linkMode !== 2 && filePath) {
        const meta = await readLocalFileAuditMeta(filePath);
        exists = meta.exists;
        fileSize = meta.fileSize;
        sha256 = meta.sha256;
      }

      const annotations = typeof (att as any).getAnnotations === "function"
        ? ((att as any).getAnnotations() || [])
        : [];
      attachmentItems.set(att.id, att);
      attachments.push({
        id: att.id,
        title: String(att.getField?.("title") || filePath || att.key),
        contentType,
        linkMode,
        filePath,
        exists,
        fileSize,
        sha256: checkDupes ? sha256 : undefined,
        annotationCount: Array.isArray(annotations) ? annotations.length : 0,
        dateModifiedMs: Date.parse(String((att as any).dateModified || "")) || 0,
      });
    }

    const result = analyzeItemAttachmentHygiene({
      title: String(item.getField("title") || ""),
      creatorsCount: item.getCreators?.()?.length ?? 0,
      doi: String(item.getField("DOI") || ""),
      url: String(item.getField("url") || ""),
    }, attachments);

    const messages: string[] = [];

    if (checkDupes && result.duplicateGroups.length > 0) {
      let trashed = 0;
      const redundantTotal = result.duplicateGroups.reduce((sum, g) => sum + g.redundant.length, 0);
      if (autoTrashDupes) {
        for (const group of result.duplicateGroups) {
          for (const dup of group.redundant) {
            const target = attachmentItems.get(dup.id);
            if (target && !target.deleted) {
              target.deleted = true;
              await target.saveTx();
              trashed++;
            }
          }
        }
      }
      if (tagFlagged && !item.hasTag?.("MetaFlow:DuplicateAttachment"))
        item.addTag?.("MetaFlow:DuplicateAttachment");
      messages.push(
        autoTrashDupes
          ? getString("hygiene-report-trashed" as any, { args: { count: trashed } })
          : getString("hygiene-report-dupes" as any, { args: { count: redundantTotal } }),
      );
    }

    if (checkBroken && result.brokenAttachments.length > 0) {
      if (tagFlagged && !item.hasTag?.("MetaFlow:BrokenAttachment"))
        item.addTag?.("MetaFlow:BrokenAttachment");
      messages.push(getString("hygiene-report-broken" as any, { args: { count: result.brokenAttachments.length } }));
    }

    if (checkUntitled && result.isUntitledIncomplete) {
      if (tagFlagged && !item.hasTag?.("MetaFlow:IncompleteItem"))
        item.addTag?.("MetaFlow:IncompleteItem");
      messages.push(getString("hygiene-report-untitled" as any));
    }

    if (messages.length > 0) {
      report({
        level: result.brokenAttachments.length > 0 || result.isUntitledIncomplete ? "warning" : "info",
        message: messages.join(" | "),
      });
    }
  },
});
