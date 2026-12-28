import type { ApplyContext, PrepareContext, Rule } from "../rule-base";
import {
  computeItemLintSignature,
  hasCleanLintFingerprint,
  invalidateItemLintFingerprint,
  isEligibleForLintFingerprint,
  recordCleanLintFingerprint,
} from "../../../utils/lint-fingerprint-cache";
import { getString } from "../../../utils/locale";
import { createLogger } from "../../../utils/logger";
import { createAbortController, executeRule, waitForOperation } from "../../../utils/rule-execution";
import { isFieldValidForItemType } from "../../../utils/zotero";
import { ruleSupportsItems } from "../../../workflows/planning/workflow-policy";
import { isFieldProtected } from "../../metadata/field-protection";
import { ItemMutationJournal, sameSnapshotValue } from "../../transactions/item-mutation-journal";
import { isWritableItem } from "../../transactions/item-write-policy";
import { Rules } from "../rule-registry";

import { RunnerState } from "./state";

export { createAbortController };

const logger = createLogger("Runner");

export function shouldApplyRule(rule: Rule<any>, item: Zotero.Item): boolean {
  if (!isWritableItem(item)) {
    return false;
  }

  if (rule.scope === "attachment") {
    if (!item.isAttachment?.()) {
      return false;
    }
    if (rule.targetContentTypes?.length) {
      const contentType = item.attachmentContentType || "";
      if (!rule.targetContentTypes.includes(contentType)) {
        logger.debug(`Skip ${rule.id}: contentType ${contentType || "unknown"} not supported`);
        return false;
      }
    }
    if (rule.targetLinkModes?.length && !rule.targetLinkModes.includes(item.attachmentLinkMode)) {
      logger.debug(`Skip ${rule.id}: linkMode ${item.attachmentLinkMode} not supported`);
      return false;
    }
    return true;
  }

  if (rule.scope !== "item" && rule.scope !== "field" && rule.scope !== "tag") {
    return false;
  }
  if (!item.isRegularItem()) {
    return false;
  }

  /*  For regular item and rule  */
  if (rule.targetItemTypes && rule.ignoreItemTypes) {
    logger.warn(`Rule ${rule.id} has both targetItemTypes and ignoreItemTypes.`);
  }

  // Check item type
  if (rule.targetItemTypes && !rule.targetItemTypes.includes(item.itemType)) {
    logger.debug(`Skip ${rule.id}: ${item.itemType} not supported by this rule`);
    return false;
  }
  if (rule.ignoreItemTypes?.includes(item.itemType)) {
    logger.debug(`Skip ${rule.id}: ${item.itemType} is ignored by this rule`);
    return false;
  }

  if (rule.scope === "field") {
    // if targetField of this rule is primary field, always apply
    if (rule.targetItemField === "creators")
      return true;

    // Check this target field is included in this item type
    if (!isFieldValidForItemType(rule.targetItemField, item.itemType)) {
      if (!rule.includeMappedFields) {
        logger.debug(`Skip ${rule.id}: ${rule.targetItemField} not valid for ${item.itemType}`);
        return false;
      }
      else {
        const mappedFields = (Zotero.ItemFields.getTypeFieldsFromBase(rule.targetItemField, true) as _ZoteroTypes.Item.ItemField[])
          .filter(field => isFieldValidForItemType(field, item.itemType));
        if (!mappedFields.length) {
          logger.debug(`Skip ${rule.id}: no mapped fields for ${rule.targetItemField} are valid for ${item.itemType}`);
          return false;
        }
      }
    }
  }

  return true;
}

export class RuleExecution extends RunnerState {
  private readonly restoredEdits = new WeakMap<Zotero.Item, Map<string, unknown>>();

  protected async prepareRules(rules: Rule<any>[], items: Zotero.Item[]) {
    const optionsMap = new Map<ID, any>();

    for (const rule of rules) {
      await this.checkpoint();
      if (this.cancelled)
        break;
      if (!ruleSupportsItems(rule, items)) {
        optionsMap.set(rule.id, false);
        continue;
      }
      if (!rule.prepare) {
        optionsMap.set(rule.id, {});
        continue;
      }
      const controller = createAbortController();
      this.preparation = controller;
      try {
        const ctx: PrepareContext = {
          items,
          debug: (...a) => logger.debug(`[prepare] [${rule.id}]`, ...a),
          signal: controller.signal,
          onProgress: (current, total) => this.updatePrepareProgress(current, total),
        };
        const options = await waitForOperation(() => rule.prepare?.(ctx), controller.signal, rule.prepareTimeout ?? (rule.category === "tool" ? 0 : 60_000)) ?? {};
        optionsMap.set(rule.id, options);
        if (options === false && rule.category === "tool") {
          this.cancel();
          break;
        }
      }
      catch (err) {
        controller.abort(err);
        if (this.cancelled)
          break;
        this.preparationFailed++;
        this.stats.records.push({
          message: err instanceof Error ? err.message : String(err),
          level: "error",
          itemID: 0,
          title: getString("report-prepare-failed"),
          ruleID: rule.id,
        });
        logger.error(`Failed to prepare rule ${rule.id}:`, err);

        optionsMap.set(rule.id, false);
      }
      finally {
        this.preparation = undefined;
      }
    }

    logger.debug("Options map:", optionsMap);
    return optionsMap;
  }

  public async lintItem(
    item: Zotero.Item,
    rules: Rule<any>[],
    optionsMap: Map<string, any>,
    batchRuleSig?: string,
    eligibleForCache = isEligibleForLintFingerprint(rules, optionsMap),
  ) {
    logger.debug(`Linting item ${item.id}`);
    if (this.unsafeItems.has(item)) {
      invalidateItemLintFingerprint(item.id);
      await item.reload(["primaryData", "itemData", "creators", "tags", "collections", "relations"], true);
      this.unsafeItems.delete(item);
    }
    const baseline = item.toJSON() as Record<string, unknown>;
    this.restoredEdits.delete(item);
    const preSignature = eligibleForCache ? computeItemLintSignature(item, rules, optionsMap, batchRuleSig, baseline) : "";
    if (preSignature && hasCleanLintFingerprint(preSignature)) {
      for (const rule of rules) {
        if (optionsMap.has(rule.id) && optionsMap.get(rule.id) !== false && shouldApplyRule(rule, item)) {
          this.applicableIDs.add(item.id);
          break;
        }
      }
      logger.debug(`Skip clean item ${item.id} via fingerprint cache`);
      return;
    }
    const errors: any[] = [];
    const recordsBefore = this.stats.records.length;

    for (const rule of rules) {
      await this.checkpoint();
      if (this.cancelled || this.unsafeItems.has(item))
        break;
      if (!optionsMap.has(rule.id))
        continue;
      const options = optionsMap.get(rule.id);
      if (options === false) {
        logger.debug(`Skip ${rule.id}: options is false`);
        continue;
      }

      // Isolate both synchronous applicability errors and asynchronous rule failures.
      try {
        if (shouldApplyRule(rule, item)) {
          this.applicableIDs.add(item.id);
          await this.applyRule(item, rule, options);
        }
      }
      catch (error: any) {
        if (this.cancelled)
          break;
        let message: string = "";
        // Zotero.HTTP.request error, the message is too long, here we just show the status
        if (error && typeof error === "object" && "xmlhttp" in error && "message" in error)
          message += `HTTP request error: status ${error.status}, ${String(error.message).slice(0, 250)}`;
          // For regular error, we just show the message in the reporter window
        else if (error instanceof Error || (error && typeof error === "object" && "message" in error))
          message += `${error.name || "Error"}: ${error.message}`;
          // If error not have message, we show the error string
        else
          message += String(error);

        this.stats.records.push({
          message,
          level: "error",
          itemID: item.id,
          title: item.getDisplayTitle(),
          ruleID: rule.id,
        });

        logger.error(`[${rule.id}]`, error);

        errors.push(error);
      }
    }

    const unsafe = this.unsafeItems.has(item);
    const hasChanged = !unsafe && item.hasChanged();
    const afterJSON = hasChanged ? (item.toJSON() as Record<string, unknown>) : baseline;
    // A still-owned field differing from baseline proves a change without serializing both full records.
    if (hasChanged && this.hasPendingChanges(item, baseline, afterJSON)) {
      this.modifiedItems.add(item);
      this.itemBaselines.set(item, baseline);
    }
    else if (
      eligibleForCache
      && preSignature
      && errors.length === 0
      && !this.cancelled
      && !unsafe
      && this.stats.records.length === recordsBefore
      && (!hasChanged || JSON.stringify(afterJSON) === JSON.stringify(baseline))
    ) {
      const postSignature = computeItemLintSignature(item, rules, optionsMap, batchRuleSig, afterJSON);
      if (postSignature === preSignature)
        recordCleanLintFingerprint(preSignature);
    }

    // If there are errors, throw a error so queue can catch
    if (errors.length)
      throw new Error(`Item ${item.id} failed ${errors.length} rules`, { cause: errors });
  }

  protected hasPendingChanges(item: Zotero.Item, baseline: Record<string, unknown>, current: Record<string, unknown>) {
    const matches = (field: string, value: unknown) => sameSnapshotValue(current[field] ?? null, value)
      && !sameSnapshotValue(baseline[field] ?? null, value);
    return this.changesByItem.get(item)?.some(change => matches(change.field, change.after))
      || Array.from(this.restoredEdits.get(item) ?? []).some(([field, value]) => matches(field, value));
  }

  public async applyRule(item: Zotero.Item, rule: Rule<any>, options: any) {
    logger.debug(`Applying ${rule.id}`);
    let ruleFailed = false;
    let sources: Map<string, string> | undefined;
    const journal = new ItemMutationJournal(item);
    const restore = async () => {
      try {
        const writes = journal.changes();
        journal.restore();
        // A manual value overwritten by a failed rule must survive a host reload.
        // It never belongs to the plugin's undo history.
        if (writes.length) {
          const restored = this.restoredEdits.get(item) ?? new Map<string, unknown>();
          for (const change of writes)
            restored.set(change.field, change.before);
          this.restoredEdits.set(item, restored);
        }
      }
      catch (error) {
        this.unsafeItems.add(item);
        this.failedItems.add(item.id || item);
        this.stats.records.push({ itemID: item.id, title: item.getDisplayTitle(), ruleID: rule.id, level: "error", message: getString("rule-rollback-failed") });
        await item.reload(["primaryData", "itemData", "creators", "tags", "collections", "relations"], true);
        throw error;
      }
    };
    try {
      await executeRule(item, async (guardedItem, signal) => {
        let acceptingReports = true;
        const ctx: ApplyContext = {
          item: guardedItem,
          options,
          signal,
          debug: (...a) => createLogger(rule.id).debug(...a),
          report: (info) => {
            if (signal.aborted || !acceptingReports)
              return;
            if (info.level === "error") {
              ruleFailed = true;
              this.failedItems.add(item.id || item);
            }
            if (info.field && info.source)
              (sources ??= new Map()).set(info.field, info.source);
            this.stats.records.push({
              ...info,
              itemID: item.id,
              title: item.getDisplayTitle(),
              ruleID: rule.id,
            });
          },
        };

        try {
          await rule.apply(ctx);
        }
        finally {
          acceptingReports = false;
        }
      }, rule.timeout ?? 60_000, () => createAbortController(), (mutate, field) => {
        if (field && isFieldProtected(item, field))
          return false;
        if (!isWritableItem(item))
          throw new Error(getString("report-save-conflict", { args: { fields: "editable" } }));
        return journal.capture(mutate);
      }, this.execution?.signal);
    }
    catch (error) {
      await restore();
      throw error;
    }
    if (ruleFailed) {
      await restore();
    }
    else {
      for (const change of journal.changes()) {
        const entry = { ...change, itemID: item.id, ruleID: rule.id, source: sources?.get(change.field), saved: false };
        this.changes.push(entry);
        const list = this.changesByItem.get(item) ?? [];
        list.push(entry);
        this.changesByItem.set(item, list);
      }
    }
  }

  public async applyRuleByID(item: Zotero.Item, ruleID: ID, options: any) {
    const rule = Rules.getByID(ruleID);
    if (!rule)
      throw new Error(`Unknown rule ID: ${String(ruleID)}`);
    return await this.applyRule(item, rule, options);
  }
}
