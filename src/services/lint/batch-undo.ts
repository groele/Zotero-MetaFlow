import type { FieldChange } from "./reporter";
import type { BatchResult } from "./runner";
import { resolveAddonHost } from "../../kernel/host-globals";
import { redrawItemValues } from "../../utils/item-value-refresh";
import { isFieldValidForItemType } from "../../utils/zotero";
import { trackKey } from "../storage/tracking-data";
import { rememberUndo } from "../storage/tracking-store";
import { isWritableItem } from "../transactions/item-write-policy";
import { committedChanges, sameValue, saveRevert } from "./undo-transaction";

const undoneResults = new WeakSet<BatchResult>();
const undoneSingleFields = new WeakMap<BatchResult, Set<string>>();

function hasUndoableSavedChanges(result?: BatchResult): result is BatchResult {
  if (!result || undoneResults.has(result) || !Array.isArray(result.changes))
    return false;
  const revertedFields = undoneSingleFields.get(result);
  return result.changes.some(change =>
    change.saved
    && change.status !== "reverted"
    && change.field !== "relations"
    && change.itemID > 0
    && !revertedFields?.has(`${change.itemID}:${change.field}`),
  );
}

export function resolveUndoTargetResult(explicitResult?: BatchResult): BatchResult | undefined {
  if (explicitResult !== undefined)
    return explicitResult;
  if (hasUndoableSavedChanges(addon?.runner?.lastResult))
    return addon.runner.lastResult;
  if (hasUndoableSavedChanges(addon?.runner?.lastUndoableResult))
    return addon.runner.lastUndoableResult;
  return addon?.runner?.lastResult;
}

export function canUndoLastBatch(explicitResult?: BatchResult): boolean {
  return hasUndoableSavedChanges(resolveUndoTargetResult(explicitResult));
}

export function fieldWasReverted(result: BatchResult, change: FieldChange): boolean {
  return Boolean(undoneSingleFields.get(result)?.has(`${change.itemID}:${change.field}`));
}

function readItemFieldValue(item: Zotero.Item, field: string): unknown {
  if (field === "itemType")
    return item.itemType;
  if (field === "creators")
    return (item.toJSON() as Record<string, unknown>).creators ?? (typeof item.getCreators === "function" ? item.getCreators() : []);
  if (field === "tags")
    return (item.toJSON() as Record<string, unknown>).tags ?? (typeof item.getTags === "function" ? item.getTags() : []);
  try {
    return item.getField(field as _ZoteroTypes.Item.ItemField);
  }
  catch {
    return (item.toJSON() as Record<string, unknown>)[field] ?? "";
  }
}

function applySingleRevert(item: Zotero.Item, change: FieldChange): boolean {
  if (change.field === "itemType") {
    const typeName = typeof change.before === "string" ? change.before : "";
    const typeID = typeName ? Zotero.ItemTypes?.getID(typeName) : 0;
    if (!typeID)
      return false;
    item.setType(typeID);
    if ("itemType" in item && typeof item.itemType === "string" && item.itemType !== typeName) {
      try {
        (item as any).itemType = typeName;
      }
      catch {
        // Real Zotero items expose itemType via getter updated by setType(typeID)
      }
    }
    return true;
  }
  if (change.field === "creators") {
    if (!Array.isArray(change.before))
      return false;
    item.setCreators(change.before);
    return true;
  }
  if (change.field === "tags") {
    if (!Array.isArray(change.before) || typeof item.setTags !== "function")
      return false;
    item.setTags(change.before as any);
    return true;
  }
  if ((typeof change.before === "string" || change.before === null || change.before === undefined) && isFieldValidForItemType(change.field as _ZoteroTypes.Item.ItemField, item.itemType)) {
    item.setField(change.field as _ZoteroTypes.Item.ItemField, typeof change.before === "string" ? change.before : "");
    return true;
  }
  return false;
}

export async function revertSingleFieldChange(
  itemID: number,
  field: string,
  explicitResult?: BatchResult,
): Promise<boolean> {
  const result = resolveUndoTargetResult(explicitResult);
  if (!result || undoneResults.has(result))
    return false;
  const key = `${itemID}:${field}`;
  const runSingle = async () => {
    const revertedSet = undoneSingleFields.get(result) ?? new Set<string>();
    if (undoneResults.has(result) || revertedSet.has(key)
      || result.changes.some(c => c.itemID === itemID && c.field === "itemType" && c.saved)) {
      return false;
    }
    const itemChanges = committedChanges(result.changes.filter(c => c.itemID === itemID && c.field === field));
    if (!itemChanges.length)
      return false;
    const item = Zotero.Items.get(itemID);
    if (!item || item.deleted || !item.isRegularItem() || !isWritableItem(item))
      return false;
    const reversed = [...itemChanges].reverse();
    if (!sameValue(readItemFieldValue(item, field), reversed[0].after))
      return false;
    if (!await saveRevert(item, () => applySingleRevert(item, itemChanges[0])))
      return false;
    await rememberUndo(new Map([[trackKey(item), itemChanges.map(c => `${field}=${c.after}`)]]));
    for (const change of itemChanges)
      change.status = "reverted";
    revertedSet.add(key);
    undoneSingleFields.set(result, revertedSet);
    if (!hasUndoableSavedChanges(result))
      undoneResults.add(result);
    if (addon?.data?.alive) {
      await redrawItemValues([item.id]);
      await resolveAddonHost()?.kernel?.ports?.get?.("journal-insights")?.refreshPane([item.id]);
    }
    return true;
  };

  return addon?.runner?.exclusive
    ? Boolean(await addon.runner.exclusive(() => runSingle()))
    : runSingle();
}

export async function undoLastBatch(explicitResult?: BatchResult, onlyItemID?: number): Promise<{ restored: number; skipped: number; partial: number; conflicts: number }> {
  const result = resolveUndoTargetResult(explicitResult);
  if (!result || !hasUndoableSavedChanges(result))
    return { restored: 0, skipped: 0, partial: 0, conflicts: 0 };
  const runUndo = async () => {
    const revertedSingle = undoneSingleFields.get(result) ?? new Set<string>();
    undoneSingleFields.set(result, revertedSingle);
    const savedKeys = new Set<string>();
    for (const change of result.changes) {
      const key = `${change.itemID}:${change.field}`;
      if ((onlyItemID === undefined || change.itemID === onlyItemID) && change.saved && change.field !== "relations" && change.itemID && !revertedSingle?.has(key))
        savedKeys.add(key);
    }
    const byItem = new Map<number, FieldChange[]>();
    for (const change of result.changes) {
      const key = `${change.itemID}:${change.field}`;
      if (change.field === "relations" || !change.itemID || !savedKeys.has(key))
        continue;
      const list = byItem.get(change.itemID) || [];
      list.push(change);
      byItem.set(change.itemID, list);
    }
    let restored = 0;
    let skipped = 0;
    let partial = 0;
    let conflicts = 0;
    const touchedIDs: number[] = [];
    const suppressed = new Map<string, string[]>();
    for (const [itemID, history] of byItem) {
      const changes = committedChanges(history);
      if (!changes.length)
        continue;
      const item = Zotero.Items.get(itemID);
      if (!item || item.deleted || !item.isRegularItem() || !isWritableItem(item)) {
        skipped++;
        continue;
      }
      const reversed = [...changes].reverse();
      const verifiedFields = new Set<string>();
      const conflictFields = new Set<string>();
      for (const change of reversed) {
        if (verifiedFields.has(change.field) || conflictFields.has(change.field))
          continue;
        if (sameValue(readItemFieldValue(item, change.field), change.after))
          verifiedFields.add(change.field);
        else
          conflictFields.add(change.field);
      }
      conflicts += conflictFields.size;
      if (conflictFields.size && changes.some(c => c.field === "itemType")) {
        skipped++;
        continue;
      }
      const applied = new Set<string>();
      const mutated = await saveRevert(item, () => {
        const itemTypeChanges = reversed.filter(c => c.field === "itemType" && verifiedFields.has("itemType"));
        const targetBeforeType = typeof itemTypeChanges[itemTypeChanges.length - 1]?.before === "string"
          ? (itemTypeChanges[itemTypeChanges.length - 1].before as string)
          : undefined;

        // 1. Clear newly added fields that belong only to the post-batch itemType before switching back
        if (targetBeforeType) {
          for (const change of reversed) {
            if (change.field === "itemType" || !verifiedFields.has(change.field))
              continue;
            const isScalarClear = change.before === null || change.before === undefined || change.before === "";
            if (
              isScalarClear
              && isFieldValidForItemType(change.field as _ZoteroTypes.Item.ItemField, item.itemType)
              && !isFieldValidForItemType(change.field as _ZoteroTypes.Item.ItemField, targetBeforeType as _ZoteroTypes.Item.ItemType)
            ) {
              if (applySingleRevert(item, change))
                applied.add(change.field);
            }
          }
          // 2. Revert itemType FIRST so fields belonging to the original itemType become valid again
          for (const change of itemTypeChanges) {
            if (applySingleRevert(item, change))
              applied.add(change.field);
          }
        }

        // 3. Revert all remaining verified fields/creators/tags on the restored itemType
        for (const change of reversed) {
          if (change.field === "itemType" || !verifiedFields.has(change.field))
            continue;
          if (applySingleRevert(item, change))
            applied.add(change.field);
        }
        return applied.size > 0 && (!targetBeforeType || applied.size === verifiedFields.size);
      });
      if (mutated) {
        if (conflictFields.size || applied.size < verifiedFields.size)
          partial++;
        else
          restored++;
        for (const field of applied)
          revertedSingle.add(`${itemID}:${field}`);
        for (const change of changes) {
          if (applied.has(change.field))
            change.status = "reverted";
        }
        suppressed.set(trackKey(item), changes.filter(c => applied.has(c.field)).map(c => `${c.field}=${c.after}`));
        touchedIDs.push(item.id);
      }
      else {
        skipped++;
      }
    }
    if (!hasUndoableSavedChanges(result))
      undoneResults.add(result);
    await rememberUndo(suppressed);
    if (touchedIDs.length && addon?.data?.alive) {
      await redrawItemValues(touchedIDs);
      await resolveAddonHost()?.kernel?.ports?.get?.("journal-insights")?.refreshPane(touchedIDs);
    }
    return { restored, skipped, partial, conflicts };
  };
  return addon?.runner?.exclusive
    ? (await addon.runner.exclusive(() => runUndo())) || { restored: 0, skipped: 0, partial: 0, conflicts: 0 }
    : runUndo();
}
