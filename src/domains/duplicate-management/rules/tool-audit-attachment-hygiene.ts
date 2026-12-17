import type { AttachmentAuditCandidate } from "../../../services/duplicates/attachment-hygiene";
import {
  analyzeItemAttachmentHygiene,
  readLocalFileAuditMeta,
} from "../../../services/duplicates/attachment-hygiene";
import { loadAttachmentHygieneRoleConfig } from "../../../services/duplicates/attachment-hygiene-roles";
import { runAttachmentRoleGovernance } from "../../../services/duplicates/attachment-hygiene-runner";
import { defineRule } from "../../../services/lint/rule-base";
import { getPref } from "../../../services/preferences/prefs";
import { redrawItemValues } from "../../../utils/item-value-refresh";
import { getString } from "../../../utils/locale";

function resolveLocalizedLabel(key: string, fallback: string): string {
  if (typeof addon === "undefined" || !addon.data?.locale?.current)
    return fallback;
  const val = getString(key as any);
  return val && !val.endsWith(key) ? val : fallback;
}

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

    const roleConfig = loadAttachmentHygieneRoleConfig({
      mainLabel: resolveLocalizedLabel("hygiene-default-label-main", "正文"),
      supplementLabel: resolveLocalizedLabel("hygiene-default-label-supplement", "支撑材料"),
      snapshotLabel: resolveLocalizedLabel("hygiene-default-label-snapshot", "快照"),
    });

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

      // Zotero linkMode: 0=IMPORTED_FILE, 1=IMPORTED_URL, 2=LINKED_FILE (Attanger), 3=LINKED_URL
      let exists = linkMode === 3;
      let fileSize: number | undefined;
      let sha256: string | undefined;
      if (linkMode !== 3 && filePath) {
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
    const trashedIds = new Set<number>();
    let parentDirty = false;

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
              trashedIds.add(dup.id);
              trashed++;
            }
          }
        }
      }
      if (tagFlagged && !item.hasTag?.("MetaFlow:DuplicateAttachment")) {
        item.addTag?.("MetaFlow:DuplicateAttachment");
        parentDirty = true;
      }
      messages.push(
        autoTrashDupes
          ? getString("hygiene-report-trashed" as any, { args: { count: trashed } })
          : getString("hygiene-report-dupes" as any, { args: { count: redundantTotal } }),
      );
    }

    if (checkBroken && result.brokenAttachments.length > 0) {
      if (tagFlagged && !item.hasTag?.("MetaFlow:BrokenAttachment")) {
        item.addTag?.("MetaFlow:BrokenAttachment");
        parentDirty = true;
      }
      messages.push(getString("hygiene-report-broken" as any, { args: { count: result.brokenAttachments.length } }));
    }

    if (checkUntitled && result.isUntitledIncomplete) {
      if (tagFlagged && !item.hasTag?.("MetaFlow:IncompleteItem")) {
        item.addTag?.("MetaFlow:IncompleteItem");
        parentDirty = true;
      }
      messages.push(getString("hygiene-report-untitled" as any));
    }

    let renamedAny = false;
    if (roleConfig.enabled) {
      const roleStats = await runAttachmentRoleGovernance(
        item,
        attachments,
        attachmentItems,
        trashedIds,
        roleConfig,
        signal,
      );
      if (roleStats.parentDirty)
        parentDirty = true;
      if (roleStats.renamed > 0)
        renamedAny = true;
      if (roleStats.renamed > 0 || roleStats.titled > 0 || roleStats.tagged > 0) {
        messages.push(
          getString("hygiene-report-roles" as any, {
            args: {
              processed: roleStats.processed,
              titled: roleStats.titled,
              renamed: roleStats.renamed,
              tagged: roleStats.tagged,
            },
          }),
        );
      }
    }

    if (parentDirty && typeof item.saveTx === "function") {
      await item.saveTx({ skipSelect: true });
    }

    if (parentDirty || renamedAny || messages.length > 0) {
      await redrawItemValues([item.id, ...attachmentItems.keys()]);
    }

    if (messages.length > 0) {
      report({
        level: result.brokenAttachments.length > 0 || result.isUntitledIncomplete ? "warning" : "info",
        ...(renamedAny ? { code: "attachment-renamed-irreversible" } : {}),
        message: messages.join(" | "),
      });
    }
    else {
      report({
        level: "info",
        message: getString("hygiene-report-clean" as any, { args: { count: attachments.length } }),
      });
    }
  },
});
