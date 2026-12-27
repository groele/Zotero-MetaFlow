import type { BatchResult } from "../../services/lint/runner";
import type { CoreCommand, CoreStage } from "../planning/core-workflow";
import { resolveAddonHost } from "../../kernel/host-globals";
import { Rules } from "../../rule-catalog";
import { getJournalInsights } from "../../services/journals/journal-insights";
import { hasEnabledJournalMetrics } from "../../services/journals/journal-permissions";
import { showCoreCompletionToast, updateBatchFeedback, updateCoreStageProgress } from "../../services/lint/batch-feedback";
import { ToolUpdateEasyScholar } from "../../services/metadata/easyscholar-rule";
import { runMetadataReview } from "../../services/metadata/review-rules";
import { getPref } from "../../services/preferences/prefs";
import { isSubsystemEnabled, subsystemAllowsRule } from "../../services/preferences/subsystems";
import { beginRuntimeOperation, beginRuntimeStage, finishRuntimeStage, recordRuntimeResult } from "../../services/storage/runtime-data-storage";
import { isWritableItem } from "../../services/transactions/item-write-policy";
import { redrawItemValues } from "../../utils/item-value-refresh";
import { getString } from "../../utils/locale";
import { createLogger } from "../../utils/logger";
import { createAbortController } from "../../utils/rule-execution";
import { coreWorkflowPlan } from "../planning/core-workflow";
import { REMOTE_STANDARD_RULES } from "../planning/workflow-policy";
import { combineWorkflowResults, CoreWorkflowQueue } from "../planning/workflow-result";
import { getEnabledOnlineEnrichmentRules, hasEnabledOnlineEnrichmentExtras } from "./enrichment-extras";
import { inspectItemDefects } from "./item-diagnostics";

let cachedLocalDOICheckRule: ReturnType<typeof buildLocalDOICheckRule> | undefined;

function applyLocalDiagnosticInspection({ item, report }: Parameters<typeof ToolUpdateEasyScholar.apply>[0]) {
  const defects = inspectItemDefects(item);
  if (!defects.length)
    return;
  for (const defect of defects) {
    if (defect.field === "creators" && !getPref("rule.require-creators", true))
      continue;
    if (defect.code === "missing-title" && !getPref("rule.require-title", true))
      continue;
    // Diagnostic findings must never emit level="error" (which triggers rule rollback & marks saved batches as failed)
    report({
      level: defect.level === "suggestion" ? "info" : "warning",
      code: defect.code,
      field: defect.field,
      message: defect.message,
      action: defect.fixAction
        ? {
            label: defect.fixAction === "preprint"
              ? getString("rule-tool-review-preprint-menu-item")
              : defect.fixAction === "update"
                ? getString("rule-tool-update-metadata-menu-item")
                : getString("menuitem-stdFormatFlow"),
            callback: async () => {
              const current = Zotero.Items.get(item.id);
              if (current && !current.deleted) {
                if (defect.fixAction === "preprint")
                  await addon.hooks.onLintInBatch("tool-review-preprint", [current], { review: true });
                else if (defect.fixAction === "update")
                  await addon.hooks.onLintInBatch("tool-update-metadata", [current], { review: true });
                else
                  await addon.hooks.onLintInBatch("standard", [current], { core: true });
              }
            },
          }
        : undefined,
    });
  }
}

function buildLocalDOICheckRule() {
  const base = Rules.getByID("require-doi");
  return {
    ...(base || { id: "require-doi" as ID, scope: "item" as const }),
    cooldown: 0,
    apply: applyLocalDiagnosticInspection,
  };
}

export function localDOICheck() {
  if (!cachedLocalDOICheckRule || !cachedLocalDOICheckRule.id) {
    const base = Rules.getByID("require-doi");
    if (base)
      cachedLocalDOICheckRule = { ...base, cooldown: 0, apply: applyLocalDiagnosticInspection };
    else
      return buildLocalDOICheckRule();
  }
  return cachedLocalDOICheckRule;
}

/**
 * Give each finding one owner. Keep field rules for books and any other
 * types outside the local diagnostic rule, without changing the registry.
 */
export function appendLocalDiagnostics(rules: ReturnType<typeof Rules.getEnabledStandard>) {
  const inspection = localDOICheck();
  if ("targetItemTypes" in inspection && inspection.targetItemTypes?.length) {
    const covered = inspection.targetItemTypes;
    for (const [index, rule] of rules.entries()) {
      if (rule.scope === "field" && (rule.id === "require-creators" || rule.id === "require-title") && !rule.targetItemTypes)
        rules[index] = { ...rule, ignoreItemTypes: [...new Set([...(rule.ignoreItemTypes ?? []), ...covered])] };
    }
  }
  rules.push(inspection);
}

const queue = new CoreWorkflowQueue<BatchResult | undefined>();

export async function stopCoreWorkflows() {
  addon.data.activeCoreWorkflow?.cancel();
  await queue.drain();
}

export function runCoreWorkflow(command: CoreCommand, items: Zotero.Item[]) {
  if (!isSubsystemEnabled(command === "check" ? "normalization" : "enrichment"))
    return Promise.resolve(undefined);
  const selected = [...new Map(items.filter(item => item?.id && item.isRegularItem() && isWritableItem(item)).map(item => [item.id, item])).values()];
  const key = `${command}:${selected.map(item => item.id).sort((a, b) => a - b).join(",")}`;
  return queue.add(key, () => executeWorkflow(command, selected));
}

async function executeWorkflow(command: CoreCommand, items: Zotero.Item[]) {
  items = items.filter(item => isWritableItem(item));
  const enabled = () => isSubsystemEnabled(command === "check" ? "normalization" : "enrichment");
  if (!items.length || !addon.data.alive || !enabled())
    return;
  const pref = (key: string, fallback: boolean) => getPref(key as any, fallback) === true;
  const options = {
    checkMetadata: false,
    checkAuthors: false,
    checkJournal: false,
    checkDuplicates: pref("workflow.reviewDuplicatesOnCheck", false) && isSubsystemEnabled("duplicates"),
    checkTimeline: pref("workflow.extractTimelineOnCheck", false) && isSubsystemEnabled("timeline"),
    checkAttachments: pref("workflow.auditAttachmentsOnCheck", false) && isSubsystemEnabled("duplicates"),
    updateMetadata: pref("workflow.updateBibliographic", true),
    updateEnrichment: hasEnabledOnlineEnrichmentExtras(),
    updateFormat: pref("workflow.formatAfterUpdate", true) && isSubsystemEnabled("normalization"),
    updateJournal: pref("metadata.updateJournalInfo", true) && isSubsystemEnabled("journals"),
    updateDuplicates: pref("workflow.reviewDuplicatesOnUpdate", false) && isSubsystemEnabled("duplicates"),
  };
  const stages: { stage: CoreStage; result: BatchResult }[] = [];
  const plan = coreWorkflowPlan(command, options);
  const controller = createAbortController();
  const state = { command, stage: undefined as CoreStage | undefined, index: 0, total: plan.length, itemCurrent: undefined as number | undefined, itemTotal: undefined as number | undefined, cancelled: false, cancel: () => {
    state.cancelled = true;
    controller.abort(new Error("Core workflow cancelled"));
  } };
  const started = Date.now();
  const operationID = await beginRuntimeOperation(`core-${command}`, items.length);
  const overwrite = getPref("rule.tool-update-metadata.option.mode") === "all";
  const reviewOptions = {
    scanPDF: pref("workflow.scanPDF", false),
    searchTitle: pref("workflow.searchTitle", false),
    repairCreators: pref("metadata.repairCreators", true),
    reviveSnapshots: pref("workflow.reviveSnapshots", true),
    overwrite,
    history: false,
    signal: controller.signal,
  };
  const updateVersions = command === "update" && pref("workflow.updateVersions", true);
  const skipDuplicates = command === "update" || options.checkDuplicates;
  const run = async (stage: CoreStage) => {
    if (!addon.data.alive || state.cancelled || !enabled()) {
      state.cancel();
      return;
    }
    if ((stage === "duplicates" || stage === "attachments") && !isSubsystemEnabled("duplicates"))
      return;
    if (stage === "timeline" && !isSubsystemEnabled("timeline"))
      return;
    const current = items.filter(item => isWritableItem(item));
    if (!current.length)
      return;
    const reviewPort = resolveAddonHost()?.kernel?.ports?.get?.("review-duplicates");
    const journalPort = resolveAddonHost()?.kernel?.ports?.get?.("journal-insights");
    const onProgress = (current: number, total: number) => updateCoreStageProgress(current, total);
    if (stage === "metadata" || stage === "authors") {
      const stageOpts = {
        ...reviewOptions,
        creatorsOnly: stage === "authors",
        repairCreators: stage === "authors" || reviewOptions.repairCreators,
        onProgress,
      };
      if (reviewPort?.runReview)
        return reviewPort.runReview("tool-review-metadata", current, stage === "metadata" && updateVersions, stageOpts) as Promise<BatchResult | undefined>;
      return runMetadataReview("tool-review-metadata", current, stage === "metadata" && updateVersions, stageOpts);
    }
    if (stage === "enrichment") {
      const enrichmentRules = getEnabledOnlineEnrichmentRules();
      if (enrichmentRules.length)
        return addon.runner.add({ items: current, rules: enrichmentRules, silent: true, history: false, signal: controller.signal, onProgress });
      return;
    }
    if (stage === "format" && isSubsystemEnabled("normalization")) {
      const localRules = Rules.getEnabledStandard().filter(rule => !REMOTE_STANDARD_RULES.has(rule.id)
        && subsystemAllowsRule(rule.id) && !(skipDuplicates && rule.id === "no-item-duplication"));
      if (pref("rule.require-doi", true))
        appendLocalDiagnostics(localRules);
      if (localRules.length)
        return addon.runner.add({ items: current, rules: localRules, silent: true, history: false, signal: controller.signal, onProgress });
    }
    if (stage === "journal" && hasEnabledJournalMetrics()) {
      const journals = current.filter(item => ["journalArticle", "conferencePaper"].includes(item.itemType));
      if (!journals.length)
        return;
      const hasEasyScholarKey = Boolean(String(getPref("easyscholar.secretKey") || "").trim());
      if (!hasEasyScholarKey) {
        const stageStarted = Date.now();
        const records: BatchResult["records"] = [];
        const processedIDs = new Set<number>();
        try {
          const unique = [...new Map(journals.filter(item => !item.deleted && item.itemType === "journalArticle").map(item => [JSON.stringify(["publicationTitle", "ISSN", "journalAbbreviation"].map(field => item.getField(field as any))), item])).values()];
          let done = 0;
          updateCoreStageProgress(0, unique.length);
          for (const item of unique) {
            if (!addon.data.alive || state.cancelled)
              break;
            await getJournalInsights(item, { queryAPI: false, signal: controller.signal });
            processedIDs.add(item.id);
            updateCoreStageProgress(++done, unique.length);
          }
          if (addon.data.alive && !state.cancelled) {
            for (const item of journals)
              processedIDs.add(item.id);
            await redrawItemValues(journals.map(item => item.id));
            await journalPort?.refreshPane(journals.map(item => item.id));
          }
        }
        catch (error) {
          createLogger("core-workflow").error("Cannot refresh local journal insights", error);
          records.push({ itemID: 0, title: "", ruleID: "tool-update-easyscholar", code: "journal-refresh-failed", level: "warning", message: String(error) });
        }
        const itemOutcomes = journals.map(item => ({ itemID: item.id, processed: processedIDs.has(item.id), saved: false, failed: false, changed: false, applicable: item.itemType === "journalArticle" }));
        const processed = itemOutcomes.filter(outcome => outcome.processed).length;
        return {
          itemOutcomes,
          durationMs: Date.now() - stageStarted,
          total: journals.length,
          processed,
          passed: processed,
          failed: 0,
          saved: 0,
          cancelled: state.cancelled,
          skipped: journals.length - processed,
          preparationFailed: 0,
          records,
          changes: [],
          changed: 0,
          unchanged: processed,
          notApplicable: itemOutcomes.filter(outcome => outcome.processed && !outcome.applicable).length,
          warnings: records.filter(record => record.level === "warning").length,
        };
      }
      const mode = overwrite ? "all" : "blank";
      const result = await addon.runner.add({ items: journals, rules: [{ ...ToolUpdateEasyScholar, prepare: () => ({ mode }) }], silent: true, history: false, signal: controller.signal, onProgress });
      try {
        if (addon.data.alive && !state.cancelled && !result?.cancelled) {
          const unique = [...new Map(journals.filter(item => !item.deleted && item.itemType === "journalArticle").map(item => [JSON.stringify(["publicationTitle", "ISSN", "journalAbbreviation"].map(field => item.getField(field as any))), item])).values()];
          let next = 0;
          const warm = async () => {
            while (addon.data.alive && !state.cancelled && next < unique.length)
              await getJournalInsights(unique[next++], { queryAPI: true, signal: controller.signal });
          };
          const warming = await Promise.allSettled(Array.from({ length: Math.min(4, unique.length) }, warm));
          for (const outcome of warming) {
            if (outcome.status === "rejected" && result && !state.cancelled) {
              result.records.push({ itemID: 0, title: "", ruleID: "tool-update-easyscholar", code: "journal-refresh-failed", level: "warning", message: String(outcome.reason) });
              result.warnings++;
            }
          }
          if (addon.data.alive && !state.cancelled) {
            await redrawItemValues(journals.map(item => item.id));
            journalPort?.setUpdateResult(journals.map(item => item.id), result);
            await journalPort?.refreshPane(journals.map(item => item.id));
          }
        }
      }
      catch (error) {
        createLogger("core-workflow").error("Cannot refresh journal feedback", error);
        if (result) {
          result.records.push({ itemID: 0, title: "", ruleID: "tool-update-easyscholar", code: "journal-refresh-failed", level: "warning", message: getString("journal-rankings-refresh-failed") });
          result.warnings++;
        }
      }
      return result;
    }
    if (stage === "timeline") {
      const timelineRule = Rules.getByID("tool-extract-publication-timeline");
      if (timelineRule) {
        const rule = command === "check"
          ? {
              ...timelineRule,
              async prepare(ctx: any) {
                const base = await timelineRule.prepare?.(ctx);
                return base === false ? false : { ...(base && typeof base === "object" ? base : {}), offlineOnly: true };
              },
            }
          : timelineRule;
        return addon.runner.add({ items: current, rules: [rule], silent: true, history: false, signal: controller.signal, onProgress });
      }
      return;
    }
    if (stage === "attachments") {
      const hygieneRule = Rules.getByID("tool-audit-attachment-hygiene");
      if (hygieneRule)
        return addon.runner.add({ items: current, rules: [hygieneRule], silent: true, history: false, signal: controller.signal, onProgress });
      return;
    }
    if (stage === "duplicates")
      return reviewPort?.runReview("tool-review-duplicates", current, false, { history: false, signal: controller.signal }) as Promise<BatchResult | undefined>;
  };
  addon.data.activeCoreWorkflow = state;
  updateBatchFeedback();
  let failure: unknown;
  try {
    for (const [index, stage] of plan.entries()) {
      if (!addon.data.alive || state.cancelled)
        break;
      state.stage = stage;
      state.index = index + 1;
      state.itemCurrent = undefined;
      state.itemTotal = undefined;
      updateBatchFeedback();
      if (operationID)
        await beginRuntimeStage(operationID, stage);
      try {
        const result = await run(stage);
        if (result)
          stages.push({ stage, result });
        if (operationID)
          await finishRuntimeStage(operationID, stage, result);
        if (result?.cancelled) {
          state.cancelled = true;
          break;
        }
      }
      catch (error) {
        if (operationID)
          await finishRuntimeStage(operationID, stage, undefined, true);
        throw error;
      }
    }
  }
  catch (error) {
    failure = error;
  }
  finally {
    addon.data.activeCoreWorkflow = undefined;
  }
  const result = combineWorkflowResults(items.map(item => item.id), stages.map(stage => stage.result), Date.now() - started, state.cancelled);
  if (failure) {
    result.preparationFailed++;
    result.records.push({ itemID: 0, title: "", ruleID: "tool-update-metadata", code: "workflow-stage-failed", level: "error", message: String(failure) });
  }
  await recordRuntimeResult(result, `core-${command}`, operationID);
  if (addon.data.alive) {
    addon.runner.lastResult = result;
    if (result.changes.some(change => Boolean(change?.saved) && change.field !== "relations" && change.itemID > 0))
      addon.runner.lastUndoableResult = result;
    addon.data.lastCoreWorkflow = { lastResult: result, stages };
    showCoreCompletionToast(result);
    updateBatchFeedback(result);
  }
  return result;
}
