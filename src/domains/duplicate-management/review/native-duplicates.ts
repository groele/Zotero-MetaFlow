import type { MasterStrategy } from "./duplicate-policy";
import { groupHasExclusions, transferNonDuplicates } from "../../../services/duplicates/non-duplicates";
import { nativeDuplicateGroups } from "../../../services/host/duplicate-groups";
import { refreshAfterRelationRollback } from "../../../services/host/relation-cache";
import { getPref } from "../../../services/preferences/prefs";
import { isWritableItem } from "../../../services/transactions/item-write-policy";
import { getString } from "../../../utils/locale";
import { isFieldValidForItemType } from "../../../utils/zotero";
import { chooseMaster } from "./duplicate-policy";
import { duplicateRecord } from "./duplicates";
import { compatibleIdentities } from "./merge-eligibility";

export interface NativeDuplicatePlan {
  libraryID: number;
  strategy: MasterStrategy;
  groups: { ids: number[]; snapshots: string[] }[];
}
export interface NativeDuplicateResult {
  total: number;
  completed: number;
  merged: number;
  skipped: number;
  errors: string[];
  cancelled: boolean;
}

const snapshot = (item: Zotero.Item) => JSON.stringify(item.toJSON());

/** Use the host detector, including ISBN matches absent from MetaFlow's DOI matcher. */
export async function planNativeDuplicates(libraryID: number, signal?: AbortSignal): Promise<NativeDuplicatePlan> {
  signal?.throwIfAborted();
  const library = Zotero.Libraries.get(libraryID);
  if (!library || !library.editable)
    throw new Error(getString("review-blocked"));
  const groups: NativeDuplicatePlan["groups"] = [];
  for (const groupIDs of await nativeDuplicateGroups(libraryID, signal)) {
    signal?.throwIfAborted();
    const items = await Zotero.Items.getAsync(groupIDs);
    signal?.throwIfAborted();
    if (items.length === groupIDs.length && items.every((item, i) =>
      item && item.id === groupIDs[i] && item.libraryID === libraryID && item.isRegularItem() && !item.deleted)) {
      groups.push({ ids: groupIDs, snapshots: items.map(snapshot) });
    }
    await Zotero.Promise.delay(0);
  }
  signal?.throwIfAborted();
  const configured = getPref("duplicates.masterStrategy" as any, "oldest") as MasterStrategy;
  return { libraryID, strategy: ["oldest", "newest", "modified", "detailed"].includes(configured) ? configured : "oldest", groups };
}

/** One native transaction per group; cancellation leaves completed groups committed. */
export async function mergeNativeDuplicates(plan: NativeDuplicatePlan, signal: AbortSignal, update: (result: NativeDuplicateResult) => void = () => {}): Promise<NativeDuplicateResult> {
  const result: NativeDuplicateResult = { total: plan.groups.length, completed: 0, merged: 0, skipped: 0, errors: [], cancelled: false };
  for (const group of plan.groups) {
    if (signal.aborted || !addon.data.alive) {
      result.cancelled = true;
      break;
    }
    const items = await Zotero.Items.getAsync(group.ids);
    const library = Zotero.Libraries.get(plan.libraryID);
    const stale = items.length !== group.ids.length || items.some((item, index) => !item || item.libraryID !== plan.libraryID || !isWritableItem(item) || !item.isRegularItem() || item.hasChanged() || snapshot(item) !== group.snapshots[index]);
    const records = stale ? [] : items.map(duplicateRecord);
    const incompatible = stale || items.some(item => item.itemTypeID !== items[0].itemTypeID)
      || !compatibleIdentities(records) || groupHasExclusions(items);
    if (!library || !library.editable || stale || incompatible) {
      result.skipped++;
    }
    else {
      const masterID = chooseMaster(records, plan.strategy).id;
      const master = items.find(item => item.id === masterID)!;
      const others = items.filter(item => item !== master);
      const children = await Zotero.Items.getAsync(items.flatMap(item => [...item.getAttachments(true), ...item.getNotes(true)]));
      if (signal.aborted || !addon.data.alive) {
        result.cancelled = true;
        break;
      }
      if (!library.editable || groupHasExclusions(items) || items.some((item, index) => !isWritableItem(item) || item.hasChanged() || snapshot(item) !== group.snapshots[index]) || children.some(item => item.hasChanged())) {
        result.skipped++;
      }
      else {
        let mergeStarted = false;
        try {
          for (const other of others) {
            for (const [field, value] of Object.entries(other.toJSON())) {
              if (field !== "extra" && typeof value === "string" && value && Zotero.ItemFields.getID(field) && isFieldValidForItemType(field as any, master.itemType) && !master.getField(field))
                master.setField(field, value);
            }
            if (!master.getCreators().length && other.getCreators().length)
              master.setCreators(other.getCreators());
          }
          const extra = items.flatMap(item => String(item.getField("extra") || "").split(/\r?\n/)).filter(Boolean);
          master.setField("extra", [...new Set(extra)].join("\n"));
          // This host API owns attachments, notes, relations, tags, collections and Undo.
          mergeStarted = true;
          await Zotero.Items.merge(master, others);
          mergeStarted = false;
          result.merged += others.length;
          for (const other of others)
            transferNonDuplicates(master, other);
        }
        catch (error) {
          if (mergeStarted)
            await refreshAfterRelationRollback();
          result.errors.push(`${group.ids.join(", ")}: ${String(error)}`);
          for (const item of [...items, ...children])
            await item.reload(["primaryData", "itemData", "creators", "relations", "tags", "collections", "childItems"], true);
        }
      }
    }
    result.completed++;
    update(result);
    await Zotero.Promise.delay(0);
  }
  result.cancelled ||= signal.aborted || !addon.data.alive;
  update(result);
  return result;
}
