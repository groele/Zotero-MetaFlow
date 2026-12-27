import { redrawItemValues } from "../../utils/item-value-refresh";
import { getPref } from "../preferences/prefs";
import { isWritableItem } from "../transactions/item-write-policy";
import { computeBytesSha256Hex, readLocalFileAuditMeta } from "./attachment-hygiene";
import { attachmentLedger } from "./attachment-ledger";

interface RenameRecord {
  libraryID: number;
  parent: string;
  attachment: string;
  before: string;
  after: string;
  digest: string;
  location: string;
  time: number;
}

function safeLeaf(name: string) {
  return typeof name === "string" && !!name && name.length <= 255 && !/[\\/:*?"<>|\p{Cc}]|[. ]$/u.test(name)
    && !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name);
}
const validKey = (key: string) => typeof key === "string" && /^[A-Z0-9]{8}$/.test(key);
const validHash = (hash: string) => typeof hash === "string" && /^[\da-f]{64}$/.test(hash);
const history = attachmentLedger<RenameRecord>("attachment-recovery.json", 2000, entry =>
  !!entry && Number.isSafeInteger(entry.libraryID) && validKey(entry.parent) && validKey(entry.attachment)
  && safeLeaf(entry.before) && safeLeaf(entry.after) && validHash(entry.digest)
  && validHash(entry.location) && Number.isSafeInteger(entry.time));

function enabled() {
  return getPref("duplicates.hygiene.renameHistory" as any, true) !== false;
}

function eligible(parent: Zotero.Item, att: Zotero.Item, filename: string) {
  return isWritableItem(parent) && isWritableItem(att) && parent.libraryID === att.libraryID
    && parent.id === att.parentItemID && att.attachmentFilename === filename
    && [0, 1].includes(Number(att.attachmentLinkMode)) && !att.hasChanged?.()
    && (typeof addon === "undefined" || addon.data.alive);
}

async function fingerprint(path: string) {
  return computeBytesSha256Hex(new TextEncoder().encode(path));
}

function sibling(path: string, filename: string, next: string) {
  const index = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  if (index < 0 || path.slice(index + 1) !== filename || !safeLeaf(next))
    return "";
  return path.slice(0, index + 1) + next;
}

const busy = new Set<string>();
const key = (att: Zotero.Item) => `${att.libraryID}:${att.key}`;

/** Only the original basename and a digest of the post-rename path are persisted. */
export async function renameWithHistory(parent: Zotero.Item, att: Zotero.Item, after: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const before = att.attachmentFilename;
  if (!enabled() || !parent.libraryID || !parent.key)
    return att.renameAttachmentFile(after);
  if (busy.has(key(att)) || !validKey(parent.key) || !validKey(att.key) || !safeLeaf(before) || !eligible(parent, att, before))
    return false;
  const token = key(att);
  busy.add(token);
  try {
    const path = await att.getFilePathAsync();
    if (!path)
      return false;
    const next = sibling(path, before, after);
    if (!next || await IOUtils.exists(next))
      return -1;
    const location = await fingerprint(next);
    const digest = (await readLocalFileAuditMeta(path)).sha256;
    if (!location || !digest || !validHash(digest) || path !== await att.getFilePathAsync())
      return false;
    signal?.throwIfAborted();
    if (!eligible(parent, att, before) || !enabled())
      return false;
    const row = { libraryID: parent.libraryID, parent: parent.key, attachment: att.key, before, after, location, digest, time: Date.now() };
    // Persist intent first. An interrupted rename is ineligible for restore unless the exact target exists.
    await history.update(rows => [...rows, row]);
    if (signal?.aborted || !eligible(parent, att, before) || !enabled() || path !== await att.getFilePathAsync()) {
      await discard(row);
      return false;
    }
    signal?.throwIfAborted();
    if (!eligible(parent, att, before))
      return false;
    const ok = await att.renameAttachmentFile(after);
    if (ok !== true)
      await discard(row);
    return ok;
  }
  finally {
    busy.delete(token);
  }
}

async function discard(entry: RenameRecord) {
  await history.update(rows => rows.filter(r => r.libraryID !== entry.libraryID || r.attachment !== entry.attachment
    || r.time !== entry.time || r.location !== entry.location || r.digest !== entry.digest));
}

async function restore(parent: Zotero.Item, att: Zotero.Item, row: RenameRecord, signal?: AbortSignal) {
  const token = key(att);
  if (busy.has(token) || !eligible(parent, att, row.after))
    return false;
  busy.add(token);
  try {
    const path = await att.getFilePathAsync();
    if (!path || await fingerprint(path) !== row.location)
      return false;
    const target = sibling(path, row.after, row.before);
    if (!target || (await readLocalFileAuditMeta(path)).sha256 !== row.digest || path !== await att.getFilePathAsync() || await IOUtils.exists(target))
      return false;
    signal?.throwIfAborted();
    if (!enabled() || !eligible(parent, att, row.after) || att.key !== row.attachment || parent.key !== row.parent || parent.libraryID !== row.libraryID)
      return false;
    if (await att.renameAttachmentFile(row.before) !== true)
      return false;
    // A stale entry cannot be replayed: the current path no longer matches it.
    await discard(row).catch(() => {});
    return true;
  }
  finally {
    busy.delete(token);
  }
}

export async function restoreAttachmentNames(item: Zotero.Item, signal?: AbortSignal): Promise<{ restored: number; skipped: number }> {
  signal?.throwIfAborted();
  if (!enabled() || !isWritableItem(item))
    return { restored: 0, skipped: 0 };
  const entries = new Map<string, RenameRecord>();
  for (const row of await history.read()) {
    if (row.libraryID === item.libraryID && row.parent === item.key)
      entries.set(row.attachment, row);
  }
  const restored: number[] = [];
  try {
    for (const id of item.getAttachments()) {
      if (!entries.size)
        break;
      signal?.throwIfAborted();
      const att = await Zotero.Items.getAsync(id);
      const row = att && entries.get(att.key);
      if (!row)
        continue;
      try {
        if (await restore(item, att, row, signal))
          restored.push(id);
      }
      catch {
        signal?.throwIfAborted();
      }
    }
    return { restored: restored.length, skipped: entries.size - restored.length };
  }
  finally {
    if (restored.length)
      await redrawItemValues([item.id, ...restored]);
  }
}
