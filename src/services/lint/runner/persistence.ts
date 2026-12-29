import { getString } from "../../../utils/locale";
import { createLogger } from "../../../utils/logger";
import { rebaseItemSnapshot, rollbackItemChanges } from "../../transactions/item-recovery";
import { isWritableItem } from "../../transactions/item-write-policy";

import { RuleExecution } from "./execution";

const logger = createLogger("Runner");

export class BatchPersistence extends RuleExecution {
  private restoreDraftAfterReload(item: Zotero.Item, desired: Record<string, unknown>, latest: Record<string, unknown>) {
    const draft = rollbackItemChanges(desired, this.changesByItem.get(item) ?? []);
    const { data } = rebaseItemSnapshot(this.itemBaselines.get(item)!, draft, latest);
    if (JSON.stringify(data) !== JSON.stringify(latest))
      item.fromJSON(data, { strict: true });
  }

  private discardPendingWrites(item: Zotero.Item) {
    try {
      const current = item.toJSON() as Record<string, unknown>;
      const restored = rollbackItemChanges(current, this.changesByItem.get(item) ?? []);
      if (JSON.stringify(restored) !== JSON.stringify(current))
        item.fromJSON(restored, { strict: true });
    }
    catch (error) {
      this.unsafeItems.add(item);
      this.failedItems.add(item.id || item);
      this.stats.records.push({ itemID: item.id, title: item.getDisplayTitle(), ruleID: "item-save", level: "error", message: getString("rule-rollback-failed") });
      logger.error("Could not revert pending item changes", error);
    }
  }

  protected async batchSave(): Promise<void> {
    if (this.modifiedItems.size === 0)
      return;

    const items = [...this.modifiedItems];
    // Cancelling during lint keeps completed rules. A cancellation during saving stops new writes.
    const cancelledDuringLint = this.cancelled;
    const stopped = () => !addon.data.alive || (this.cancelled && !cancelledDuringLint);
    this.stats.phase = "saving";
    this.updateProgress(0, items.length);

    const SAVE_CHUNK_SIZE = 100;
    let savedCount = 0;
    const pending = new Set(items);

    for (let offset = 0; offset < items.length; offset += SAVE_CHUNK_SIZE) {
      if (offset > 0)
        await this.checkpoint();
      if (stopped())
        break;
      const chunk = items.slice(offset, offset + SAVE_CHUNK_SIZE);
      const snapshots = new Map<Zotero.Item, Record<string, unknown>>();
      try {
        let chunkSaved = 0;
        const chunkValues = new Map<number, Record<string, unknown>>();
        await Zotero.DB.executeTransaction(async () => {
          for (const item of chunk) {
            if (stopped())
              break;
            if (!item.hasChanged()) {
              pending.delete(item);
              continue;
            }
            const current = item.toJSON() as Record<string, unknown>;
            if (!this.hasPendingChanges(item, this.itemBaselines.get(item)!, current)) {
              pending.delete(item);
              continue;
            }
            if (!isWritableItem(item)) {
              this.failedItems.add(item.id || item);
              this.stats.records.push({ itemID: item.id, title: item.getDisplayTitle(), ruleID: "item-save", code: "item-save-conflict", level: "error", message: getString("report-save-conflict", { args: { fields: "editable" } }) });
              this.discardPendingWrites(item);
              pending.delete(item);
              continue;
            }
            snapshots.set(item, current);
            await item.save({ skipSelect: true });
            chunkSaved++;
            chunkValues.set(item.id, item.toJSON() as Record<string, unknown>);
            this.updateProgress(savedCount + chunkSaved, items.length);
          }
          if (chunkSaved > 0) {
            // @ts-expect-error - Zotero.UndoHistory not yet typed in zotero-types
            Zotero.UndoHistory?.stageAction?.(
              "metaref-undo-action-lint-metadata",
              { count: chunkSaved },
            );
          }
        });
        savedCount += chunkSaved;
        for (const item of snapshots.keys())
          pending.delete(item);
        for (const [id, val] of chunkValues)
          this.savedValues.set(id, val);
      }
      catch (err) {
        logger.warn("Batch transaction save failed, falling back to individual saveTx:", err);
        for (const item of chunk) {
          if (stopped())
            break;
          if (!pending.has(item))
            continue;
          try {
            const attempted = snapshots.get(item);
            const live = item.toJSON() as Record<string, unknown>;
            const desired = attempted ?? live;
            // A later row can fail after this row's save() has already returned.
            // Preserve edits made in that interval without committing a collaborator's draft.
            const draftFields = attempted && item.hasChanged()
              ? [...new Set([...Object.keys(attempted), ...Object.keys(live)])].filter(field =>
                  !["key", "version", "dateAdded", "dateModified"].includes(field)
                  && JSON.stringify(attempted[field]) !== JSON.stringify(live[field]))
              : [];
            if (!snapshots.has(item) && !this.hasPendingChanges(item, this.itemBaselines.get(item)!, desired)) {
              pending.delete(item);
              continue;
            }
            // save() reloads the item before commit. Rollback does not restore its change flags.
            if (item.id)
              await item.reload(["primaryData", "itemData", "creators", "tags", "collections", "relations"], true);
            const latest = item.toJSON() as Record<string, unknown>;
            pending.delete(item);
            if (stopped()) {
              this.restoreDraftAfterReload(item, draftFields.length ? live : desired, latest);
              break;
            }
            const rebased = rebaseItemSnapshot(this.itemBaselines.get(item)!, desired, latest);
            const conflicts = !isWritableItem(item) ? ["editable"] : [...new Set([...rebased.conflicts, ...draftFields])];
            if (conflicts.length) {
              this.restoreDraftAfterReload(item, draftFields.length ? live : desired, latest);
              this.failedItems.add(item.id || item);
              this.stats.records.push({ itemID: item.id, title: item.getDisplayTitle(), ruleID: "item-save", code: "item-save-conflict", level: "error", message: getString("report-save-conflict", { args: { fields: conflicts.join(", ") } }) });
              continue;
            }
            item.fromJSON(rebased.data, { strict: true });
            await item.saveTx({ skipSelect: true, ...{ undoAction: "metaref-undo-action-lint-metadata", undoActionArgs: { count: 1 } } });
            savedCount++;
            this.savedValues.set(item.id, item.toJSON() as Record<string, unknown>);
            this.updateProgress(savedCount, items.length);
          }
          catch (itemErr) {
            this.stats.records.push({
              message: itemErr instanceof Error ? itemErr.message : String(itemErr),
              level: "error",
              itemID: item.id,
              title: item.getDisplayTitle(),
              ruleID: "item-save",
            });
            logger.error(`Failed to save item ${item.id}:`, itemErr);
            this.failedItems.add(item.id || item);
            pending.delete(item);
            try {
              const beforeReload = item.toJSON() as Record<string, unknown>;
              await item.reload(["primaryData", "itemData", "creators", "tags", "collections", "relations"], true);
              this.restoreDraftAfterReload(item, beforeReload, item.toJSON() as Record<string, unknown>);
            }
            catch (recoveryError) {
              this.unsafeItems.add(item);
              this.stats.records.push({ itemID: item.id, title: item.getDisplayTitle(), ruleID: "item-save", level: "error", message: getString("rule-rollback-failed") });
              logger.error(`Failed to recover item ${item.id} after a save failure:`, recoveryError);
            }
          }
        }
      }
    }
    this.saved = savedCount;
    if (!addon.data.alive)
      this.cancel();
    for (const item of pending)
      this.discardPendingWrites(item);

    this.modifiedItems.clear();
  }
}
