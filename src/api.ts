import { refreshDuplicateStats } from "./domains/duplicate-management/duplicate-stats";
import { bulkMergeDuplicates } from "./domains/duplicate-management/review/duplicate-batch";
import { applyDuplicateDecision, findDuplicates } from "./domains/duplicate-management/review/duplicates";
import { mergeNativeDuplicates, planNativeDuplicates } from "./domains/duplicate-management/review/native-duplicates";
import { refreshJournalInsights } from "./domains/journal-insights/journal-pane";
import { clearNonDuplicates, exportNonDuplicates, importNonDuplicates, markNonDuplicate } from "./services/duplicates/non-duplicates";
import { probeHostCapabilities } from "./services/host";
import { exportJournalDatabase, validateJournalDatabase } from "./services/journals/journal-database-file";
import { getJournalInsights as resolveJournalInsights } from "./services/journals/journal-insights";
import { discoverIdentifiers, inspectMetadata, inspectPreprint, parseArxiv } from "./services/metadata/metadata-inspector";
import { applyReviewedMetadata, createRelatedVersion } from "./services/metadata/review-apply";
import { requestHTTP } from "./services/network/http";
import { useHTTPTransport } from "./services/network/http-transport";
import { cacheAuditPath, clearCacheAuditEvents, exportCacheAuditJson, flushCacheAudit, readCacheAuditEvents } from "./services/storage/cache-audit";
import { metaflowCacheDirectory } from "./services/storage/cache-paths";
import { clearRuntimeData, flushRuntimeData, readRuntimeData, runtimeDataPath } from "./services/storage/runtime-data-storage";
import { getTextLanguage } from "./utils/str";

const utils = { getTextLanguage };
const testing = typeof __env__ !== "undefined" && __env__ !== "production" ? { useHTTPTransport, requestHTTP } : undefined;

/**
 * Local-first journal insight lookup exposed on `addon.api`.
 * Never initiates network requests unless the caller explicitly opts in with `{ queryAPI: true }`.
 */
function getJournalInsights(item: Zotero.Item, options: { queryAPI?: boolean; signal?: AbortSignal } = {}) {
  return resolveJournalInsights(item, { ...options, queryAPI: options.queryAPI === true });
}

function getLastAutomaticWorkflow() {
  return addon.data.lastAutomaticWorkflow ? JSON.parse(JSON.stringify(addon.data.lastAutomaticWorkflow)) : undefined;
}

/**
 * Public add-on API surface.
 * - `getJournalInsights`: 100% local by default; remote lookup requires explicit `{ queryAPI: true }`.
 * - `review.*`: explicit online/interactive review helpers invoked on demand by user actions or E2E suites;
 *   never invoked by the local offline check-and-repair pipeline.
 */
export default { testing, getHostCapabilities: probeHostCapabilities, runtimeData: { path: runtimeDataPath, cacheDirectory: metaflowCacheDirectory, read: readRuntimeData, clear: clearRuntimeData, flush: flushRuntimeData }, cacheAudit: { path: cacheAuditPath, read: readCacheAuditEvents, exportJson: exportCacheAuditJson, clear: clearCacheAuditEvents, flush: flushCacheAudit }, utils, getJournalInsights, exportJournalDatabase, validateJournalDatabase, refreshJournalInsights, getLastAutomaticWorkflow, review: { discoverIdentifiers, inspectMetadata, inspectPreprint, parseArxiv, applyReviewedMetadata, createRelatedVersion, findDuplicates, applyDuplicateDecision, bulkMergeDuplicates, planNativeDuplicates, mergeNativeDuplicates, markNonDuplicate, exportNonDuplicates, importNonDuplicates, clearNonDuplicates, refreshDuplicateStats } };
