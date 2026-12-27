import type { AttachmentAuditCandidate } from "../duplicates/attachment-hygiene";
import type { AuditRow } from "../duplicates/attachment-hygiene-runner";
import { redrawItemValues } from "../../utils/item-value-refresh";
import { getString } from "../../utils/locale";
import {
  analyzeItemAttachmentHygiene,
  readLocalFileAuditMeta,
} from "../duplicates/attachment-hygiene";
import { loadAttachmentHygieneRoleConfig } from "../duplicates/attachment-hygiene-roles";
import { planAttachmentRoles } from "../duplicates/attachment-hygiene-runner";
import { renameWithHistory } from "../duplicates/attachment-recovery";
import { getPref } from "../preferences/prefs";
import { isWritableItem } from "../transactions/item-write-policy";

function resolveLocalizedLabel(key: string, fallback: string): string {
  if (typeof addon === "undefined" || !addon.data?.locale?.current)
    return fallback;
  const val = getString(key as any);
  return val && !val.endsWith(key) ? val : fallback;
}

export async function scanAttachments(item: Zotero.Item, signal?: AbortSignal, preview = true) {
  const rows = new Map<number, AuditRow>();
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

  let unchecked = 0;
  for (const attID of attachmentIDs) {
    signal?.throwIfAborted();
    const att = await Zotero.Items.getAsync(attID);
    if (!att || att.deleted || (att as any).inTrash)
      continue;
    const linkMode = Number((att as any).attachmentLinkMode ?? 0);
    const contentType = String((att as any).attachmentContentType || "");
    if (linkMode === 3)
      continue;
    const row: AuditRow = {
      id: att.id,
      filename: String(att.attachmentFilename || att.key),
      title: String(att.getField("title") || ""),
      role: "other",
      linked: linkMode === 2,
      changes: [],
    };
    rows.set(att.id, row);
    let filePath: string | undefined;
    try {
      filePath = await (att as any).getFilePathAsync() || undefined;
    }
    catch {
      row.role = "unverified";
      unchecked++;
      continue;
    }

    // Zotero linkMode: 0=IMPORTED_FILE, 1=IMPORTED_URL, 2=LINKED_FILE (Attanger), 3=LINKED_URL
    let exists = false;
    let fileSize: number | undefined;
    let sha256: string | undefined;
    if (filePath) {
      const meta = await readLocalFileAuditMeta(filePath, false);
      if (meta.unverified) {
        row.role = "unverified";
        unchecked++;
        continue;
      }
      exists = meta.exists;
      fileSize = meta.fileSize;
      sha256 = meta.sha256;
    }

    if (!exists && checkBroken)
      row.role = "missing";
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

  // Different byte lengths cannot be copies. Hash only collisions or unknown sizes.
  if (checkDupes && attachments.length > 1) {
    const sizes = new Map<number, number>();
    let unknown = false;
    for (const att of attachments) {
      if (att.exists && att.fileSize === undefined)
        unknown = true;
      else if (att.exists && att.fileSize)
        sizes.set(att.fileSize, (sizes.get(att.fileSize) || 0) + 1);
    }
    for (const att of attachments) {
      signal?.throwIfAborted();
      if (!att.exists || !att.filePath || (!unknown && sizes.get(att.fileSize!) === 1))
        continue;
      const digest = await readLocalFileAuditMeta(att.filePath);
      if (!digest.sha256 || digest.unverified || !digest.exists || digest.fileSize !== att.fileSize) {
        unchecked++;
        rows.get(att.id)!.role = "unverified";
        attachmentItems.delete(att.id);
        att.sha256 = undefined;
        continue;
      }
      att.sha256 = digest.sha256;
    }
  }
  const result = analyzeItemAttachmentHygiene({
    title: String(item.getField("title") || ""),
    creatorsCount: item.getCreators?.()?.length ?? 0,
    doi: String(item.getField("DOI") || ""),
    url: String(item.getField("url") || ""),
  }, attachments);

  const messages: string[] = [];
  if (unchecked)
    messages.push(getString("hygiene-unverified" as any, { args: { count: unchecked } }));
  if (!attachments.length && !unchecked)
    messages.push(getString("hygiene-no-files" as any));
  const flags: string[] = [];
  for (const group of result.duplicateGroups) {
    for (const dup of group.redundant) {
      const row = rows.get(dup.id)!;
      row.duplicateOf = group.keep.id;
      row.role = "copy";
      const att = attachmentItems.get(dup.id)!;
      if (autoTrashDupes && !row.linked && !dup.annotationCount && att.getAnnotations?.()?.length === 0 && !att.getNote?.() && isWritableItem(att)) {
        row.digest = group.sha256;
        row.changes.push({ kind: "trash", values: [] });
      }
    }
  }
  if (result.duplicateGroups.length) {
    flags.push("MetaFlow:DuplicateAttachment");
    messages.push(getString("hygiene-report-dupes" as any, { args: { count: result.duplicateGroups.reduce((n, g) => n + g.redundant.length, 0) } }));
  }
  if (checkBroken && result.brokenAttachments.length) {
    flags.push("MetaFlow:BrokenAttachment");
    messages.push(getString("hygiene-report-broken" as any, { args: { count: result.brokenAttachments.length } }));
  }
  if (checkUntitled && result.isUntitledIncomplete) {
    flags.push("MetaFlow:IncompleteItem");
    messages.push(getString("hygiene-report-untitled" as any));
  }
  if (roleConfig.enabled)
    await planAttachmentRoles(item, attachments, attachmentItems, rows, roleConfig, signal);
  const values = flags.filter(tag => !item.hasTag?.(tag));
  if (tagFlagged && values.length)
    rows.set(item.id, { id: item.id, title: "", filename: String(item.getField("title") || item.key), role: "parent", linked: false, changes: [{ kind: "parent", values }] });
  const audit = [...rows.values()];
  const count = audit.reduce((n, row) => n + row.changes.length, 0);
  const warning = messages.length > 0;
  if (preview && (count || !messages.length))
    messages.push(getString("quick-preview" as any, { args: { count, files: rows.size - Number(rows.has(item.id)) } }));
  return { audit, message: messages.join("\n"), level: warning ? "warning" as const : "info" as const };
}

export async function auditAttachments(item: Zotero.Item, signal?: AbortSignal) {
  if (!getPref("duplicates.hygiene.autoApply", true))
    return scanAttachments(item, signal);
  const result = await scanAttachments(item, signal, false);
  const keys = new Set(result.audit.flatMap(row => row.changes
    .filter(change => change.kind !== "trash")
    .map(change => `${row.id}:${change.kind}`)));
  let count = 0;
  const errors = keys.size ? await applyAudit(item, result.audit, keys, signal, () => count++) : [];
  const summary = getString("quick-automated" as any, { args: {
    files: result.audit.filter(row => row.id !== item.id).length,
    count,
  } });
  return {
    level: errors.length ? "warning" as const : result.level,
    message: [summary, result.message, ...errors].filter(Boolean).join("\n"),
    audit: result.audit.map(row => ({ ...row, changes: [] })),
  };
}

export async function applyAudit(item: Zotero.Item, previous: AuditRow[], selected: Set<string>, signal?: AbortSignal, onApplied?: () => void) {
  const fresh = await scanAttachments(item, signal);
  const byID = new Map(fresh.audit.map(row => [row.id, row]));
  const outcomes: string[] = [];
  for (const row of previous) {
    const changes = row.changes.filter(c => selected.has(`${row.id}:${c.kind}`));
    if (!changes.length)
      continue;
    signal?.throwIfAborted();
    const current = byID.get(row.id);
    const att = await Zotero.Items.getAsync(row.id);
    if (!att || !isWritableItem(item) || !isWritableItem(att) || (att.id !== item.id && att.parentItemID !== item.id)
      || JSON.stringify(current) !== JSON.stringify(row) || (changes.length > 1 && changes.some(c => c.kind === "trash"))) {
      outcomes.push(`${row.filename} · ${getString("quick-stale" as any)}`);
      continue;
    }
    for (const change of changes) {
      signal?.throwIfAborted();
      if (!isWritableItem(item) || !isWritableItem(att) || (att.id !== item.id && att.parentItemID !== item.id)
        || (onApplied && !getPref("duplicates.hygiene.autoApply", true))
        || (change.kind === "title" && String(att.getField("title") || "") !== row.title)
        || (change.kind === "rename" && (att.attachmentLinkMode === 2 || att.attachmentFilename !== row.filename))) {
        outcomes.push(`${row.filename} · ${getString("quick-stale" as any)}`);
        break;
      }
      const target = change.kind === "parent" ? item : att;
      try {
        if (change.kind === "rename") {
          const result = await renameWithHistory(item, att, change.values[0], signal);
          if (result !== true) {
            outcomes.push(`${row.filename} · ${getString(result === -1 ? "quick-collision" as any : "quick-failed" as any)}`);
            continue;
          }
        }
        else {
          if (change.kind === "trash") {
            if (att.getAnnotations().length || att.getNote() || att.attachmentLinkMode === 2)
              throw new Error("Protected attachment");
            att.deleted = true;
          }
          else if (change.kind === "title") {
            att.setField("title", change.values[0]);
          }
          else {
            change.values.forEach(tag => target.addTag(tag));
          }
          await target.saveTx({ skipSelect: true });
        }
        onApplied?.();
      }
      catch {
        await target.reload(["primaryData", "itemData", "tags"], true).catch(() => {});
        outcomes.push(`${row.filename} · ${getString("quick-failed" as any)}`);
      }
    }
  }
  await redrawItemValues([item.id, ...previous.map(row => row.id)]);
  return outcomes;
}
