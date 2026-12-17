import type { ApiItemTarget, ApiRunOptions } from "./helpers";
import { refreshDuplicateStats } from "../domains/duplicate-management/duplicate-stats";
import { bulkMergeDuplicates } from "../domains/duplicate-management/review/duplicate-batch";
import { applyDuplicateDecision, findDuplicates } from "../domains/duplicate-management/review/duplicates";
import { mergeNativeDuplicates, planNativeDuplicates } from "../domains/duplicate-management/review/native-duplicates";
import { refreshJournalInsights } from "../domains/journal-insights/journal-pane";
import { resolveAddonHost } from "../kernel/host-globals";
import { analyzeItemAttachmentHygiene } from "../services/duplicates/attachment-hygiene";
import {
  classifyHygieneAttachment,
  loadAttachmentHygieneRoleConfig,
} from "../services/duplicates/attachment-hygiene-roles";
import { clearNonDuplicates, exportNonDuplicates, importNonDuplicates, markNonDuplicate } from "../services/duplicates/non-duplicates";
import { exportJournalDatabase, validateJournalDatabase } from "../services/journals/journal-database-file";
import { getJournalInsights as resolveJournalInsights } from "../services/journals/journal-insights";
import { canUndoLastBatch, resolveUndoTargetResult, undoLastBatch } from "../services/lint/batch-undo";
import { discoverIdentifiers, inspectMetadata, inspectPreprint, parseArxiv } from "../services/metadata/metadata-inspector";
import { assessAnnotationMigration, discoverPublishedPdfCandidate } from "../services/metadata/published-pdf-replacement";
import { applyReviewedMetadata, createRelatedVersion } from "../services/metadata/review-apply";
import {
  discoverSupplementaryFiles,
  discoverSupplementaryWithDiagnostics,
} from "../services/metadata/supplementary-downloader";
import { evaluateSubmissionCompliance, getActiveStyleProfile } from "../services/preferences/style-profiles";
import { buildTimelineAuditCSV, computeJournalCycleStats } from "../services/publication-timeline/stats";
import {
  clearAutoTimelineCache,
  flushTimelineStore,
  getAllTimelineEntriesSync,
  getTimelineEntrySync,
  loadTimelineStore,
  resolveTimelineView,
  setManualTimelineOverride,
  undoManualTimelineOverride,
} from "../services/publication-timeline/store";
import { getLintPort, listRegisteredRules, resolveTargetItems, runRuleById } from "./helpers";

/**
 * Local-first journal insight lookup exposed on `addon.api`.
 * Never initiates network requests unless the caller explicitly opts in with `{ queryAPI: true }`.
 */
export function getJournalInsights(item: Zotero.Item, options: { queryAPI?: boolean; signal?: AbortSignal } = {}) {
  return resolveJournalInsights(item, { ...options, queryAPI: options.queryAPI === true });
}

export function getLastAutomaticWorkflow() {
  const host = resolveAddonHost();
  return host?.data?.lastAutomaticWorkflow
    ? JSON.parse(JSON.stringify(host.data.lastAutomaticWorkflow))
    : undefined;
}

export const workflowsApi = {
  check: (target?: ApiItemTarget, options?: ApiRunOptions) =>
    runRuleById("standard", target, { core: true, ...options }),
  update: (target?: ApiItemTarget, options?: ApiRunOptions) =>
    runRuleById("tool-update-metadata", target, { core: true, ...options }),
  runRule: runRuleById,
  runRules: (ruleIDs: readonly string[], target?: ApiItemTarget, options?: ApiRunOptions) =>
    runRuleById(ruleIDs, target, options),
  listRules: listRegisteredRules,
  stop: () => getLintPort()?.stopAll() ?? Promise.resolve(),
  getLastResult: () => resolveAddonHost()?.runner?.lastResult,
  getLastAutomaticWorkflow,
  canUndo: canUndoLastBatch,
  resolveUndoTarget: resolveUndoTargetResult,
  undoLastBatch,
  inspectDefects: (item: Zotero.Item) => getLintPort()?.inspectDefects?.(item) ?? [],
  summarizeHealth: (item: Zotero.Item) => getLintPort()?.summarizeHealth?.(item),
};

export const normalizationApi = {
  run: (target?: ApiItemTarget, options?: ApiRunOptions) =>
    runRuleById("standard", target, { core: true, ...options }),
  fixAttachmentRoles: (target?: ApiItemTarget) => runRuleById("correct-attachment-roles", target),
  fixCreatorStyle: (target?: ApiItemTarget) => runRuleById("correct-creators-name-style", target),
  normalizeTags: (target?: ApiItemTarget) => runRuleById("tool-normalize-tags", target),
  checkCompliance: (target?: ApiItemTarget) => runRuleById("tool-check-submission-compliance", target),
  evaluateCompliance: (
    snapshot: Parameters<typeof evaluateSubmissionCompliance>[0],
    profileId = getActiveStyleProfile(),
  ) => evaluateSubmissionCompliance(snapshot, profileId),
};

export const enrichmentApi = {
  updateMetadata: (target?: ApiItemTarget, options?: ApiRunOptions) =>
    runRuleById("tool-update-metadata", target, { core: true, ...options }),
  disambiguateCreators: (target?: ApiItemTarget) => runRuleById("tool-disambiguate-creators", target),
  auditIntegrity: (target?: ApiItemTarget) => runRuleById("tool-audit-integrity-risks", target),
  enrichOAGrants: (target?: ApiItemTarget) => runRuleById("tool-enrich-oa-grants", target),
  replacePublishedPdf: (target?: ApiItemTarget) => runRuleById("tool-replace-published-pdf", target),
  discoverPublishedPdf: discoverPublishedPdfCandidate,
  assessAnnotationMigration,
  downloadSupplementary: (target?: ApiItemTarget) => runRuleById("tool-download-supplementary", target),
  discoverSupplementary: discoverSupplementaryFiles,
  discoverSupplementaryWithDiagnostics,
  getShortDOI: (target?: ApiItemTarget) => runRuleById("tool-get-short-doi", target),
  requireDOI: (target?: ApiItemTarget) => runRuleById("require-doi", target),
  discoverIdentifiers,
  inspectMetadata,
  inspectPreprint,
  parseArxiv,
  applyReviewedMetadata,
  createRelatedVersion,
};

export const journalsApi = {
  getInsights: getJournalInsights,
  updateEasyScholar: (target?: ApiItemTarget) => runRuleById("tool-update-easyscholar", target),
  queryESI: (target?: ApiItemTarget) => runRuleById("tool-query-esi", target),
  queryNatureIndex: (target?: ApiItemTarget) => runRuleById("tool-query-nature-index", target),
  requireAbbreviation: (target?: ApiItemTarget) => runRuleById("require-journal-abbr", target),
  refreshInsights: refreshJournalInsights,
  refreshItem: (item: Zotero.Item, force = false) =>
    resolveAddonHost()?.kernel?.ports?.get?.("journal-insights")?.refreshItemJournal(item, force),
  refreshPane: (itemIDs?: number[]) =>
    resolveAddonHost()?.kernel?.ports?.get?.("journal-insights")?.refreshPane(itemIDs),
  exportDatabase: exportJournalDatabase,
  validateDatabase: validateJournalDatabase,
};

export const duplicatesApi = {
  find: findDuplicates,
  review: async (target?: ApiItemTarget, options?: Record<string, unknown>) => {
    const resolved = await resolveTargetItems(target);
    const items = Array.isArray(resolved) ? resolved : [];
    const port = resolveAddonHost()?.kernel?.ports?.get?.("review-duplicates");
    if (port?.runReview && items.length > 0)
      return port.runReview("tool-review-duplicates", items, false, options);
    return runRuleById("tool-review-duplicates", target);
  },
  applyDecision: applyDuplicateDecision,
  bulkMerge: bulkMergeDuplicates,
  planNative: planNativeDuplicates,
  mergeNative: mergeNativeDuplicates,
  markNonDuplicate,
  exportNonDuplicates,
  importNonDuplicates,
  clearNonDuplicates,
  refreshStats: refreshDuplicateStats,
  auditAttachments: (target?: ApiItemTarget) => runRuleById("tool-audit-attachment-hygiene", target),
  analyzeAttachmentHygiene: analyzeItemAttachmentHygiene,
  classifyAttachmentRole: classifyHygieneAttachment,
  getAttachmentRoleConfig: loadAttachmentHygieneRoleConfig,
};

export const timelineApi = {
  extract: (target?: ApiItemTarget) => runRuleById("tool-extract-publication-timeline", target),
  load: loadTimelineStore,
  flush: flushTimelineStore,
  getEntry: getTimelineEntrySync,
  getAllEntries: getAllTimelineEntriesSync,
  resolveView: resolveTimelineView,
  setManualOverride: setManualTimelineOverride,
  undoManualOverride: undoManualTimelineOverride,
  clearAutoCache: clearAutoTimelineCache,
  getJournalStats: (
    entries = getAllTimelineEntriesSync(),
    basis?: Parameters<typeof computeJournalCycleStats>[1],
  ) => computeJournalCycleStats(entries, basis),
  exportCSV: (entries = getAllTimelineEntriesSync()) => buildTimelineAuditCSV(entries),
};

export const toolsApi = {
  run: (toolID: string, target?: ApiItemTarget) => runRuleById(toolID, target),
  cleanExtra: (target?: ApiItemTarget) => runRuleById("tool-clean-extra", target),
  clearAllExtra: (target?: ApiItemTarget) => runRuleById("tool-clear-all-extra", target),
  normalizeEntities: (target?: ApiItemTarget) => runRuleById("tool-normalize-entities", target),
  convertItemType: (target?: ApiItemTarget) => runRuleById("tool-convert-item-type", target),
  setLanguage: (target?: ApiItemTarget) => runRuleById("tool-set-language", target),
  swapCreators: (target?: ApiItemTarget) => runRuleById("tool-creators-swap", target),
  styleCreators: (target?: ApiItemTarget) => runRuleById("tool-creators-style", target),
  replaceTitle: (target?: ApiItemTarget) => runRuleById("tool-title-replace", target),
  replacePublication: (target?: ApiItemTarget) => runRuleById("tool-publication-replace", target),
  checkReproducibility: (target?: ApiItemTarget) => runRuleById("tool-check-reproducibility", target),
  cslHelper: (target?: ApiItemTarget) => runRuleById("tool-csl-extra-helper", target),
  titleGuillemet: (target?: ApiItemTarget) => runRuleById("tool-title-guillemet", target),
  creatorsExt: (target?: ApiItemTarget) => runRuleById("tool-creators-ext", target),
};
