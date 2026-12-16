import type { CacheAuditActor } from "./cache-audit";
import { createLogger } from "../../utils/logger";
import { flushJournalRankingIndex } from "../journals/journal-ranking-index";
import { flushCacheAudit, recordCacheAuditEvent } from "./cache-audit";
import { sweepOwnedCacheArtifacts } from "./cache-hygiene";
import { cacheMutation } from "./cache-mutation";
import {
  API_CACHE_FILE,
  CACHE_AUDIT_FILE,
  JOURNAL_RANKINGS_FILE,
  metaflowCacheDirectory,
  OPERATION_HISTORY_FILE,
} from "./cache-paths";
import { flushRuntimeData, getRuntimeDataStatus, readRuntimeData } from "./runtime-data-storage";
import { flushServiceCache, getServiceCacheStatus } from "./service-cache-storage";

const logger = createLogger("cache-maintenance");
let interval: ReturnType<typeof setInterval> | undefined;
let initialTimer: ReturnType<typeof setTimeout> | undefined;
let maintenance: Promise<void> | undefined;
let lastSweepAt = 0;

const OWNED_CACHE_FILES = [
  API_CACHE_FILE,
  `${API_CACHE_FILE}.tmp`,
  OPERATION_HISTORY_FILE,
  `${OPERATION_HISTORY_FILE}.bak`,
  `${OPERATION_HISTORY_FILE}.tmp`,
  `${OPERATION_HISTORY_FILE}.bak.tmp`,
  JOURNAL_RANKINGS_FILE,
  `${JOURNAL_RANKINGS_FILE}.bak`,
  `${JOURNAL_RANKINGS_FILE}.tmp`,
  `${JOURNAL_RANKINGS_FILE}.bak.tmp`,
  CACHE_AUDIT_FILE,
  `${CACHE_AUDIT_FILE}.bak`,
  `${CACHE_AUDIT_FILE}.tmp`,
  `${CACHE_AUDIT_FILE}.bak.tmp`,
] as const;

export function getLastCacheSweepAt(): number {
  return lastSweepAt;
}

export async function getCacheUsage() {
  const [api, history, runtime] = await Promise.all([getServiceCacheStatus(), readRuntimeData(), getRuntimeDataStatus()]);
  let diskBytes = 0;
  // Only owned cache files are inspected; other files in this folder are untouched.
  for (const name of OWNED_CACHE_FILES) {
    const file = PathUtils.join(metaflowCacheDirectory(), name);
    try {
      if (await IOUtils.exists(file))
        diskBytes += (await IOUtils.stat(file)).size || 0;
    }
    catch (error) {
      if (await IOUtils.exists(file))
        throw error;
    }
  }
  return { ...api, readOnly: api.readOnly || runtime.readOnly, runs: history.runs.length, diskBytes };
}

const sweepAndFlush = cacheMutation(async () => {
  const beforeHistory = await readRuntimeData();
  const beforeApi = typeof getServiceCacheStatus === "function" ? await Promise.resolve(getServiceCacheStatus()).catch(() => undefined) : undefined;
  const results = await Promise.allSettled([
    flushServiceCache(),
    flushRuntimeData(),
    flushJournalRankingIndex(),
  ]);
  const swept = await sweepOwnedCacheArtifacts();
  lastSweepAt = Date.now();
  const afterApi = typeof getServiceCacheStatus === "function" ? await Promise.resolve(getServiceCacheStatus()).catch(() => undefined) : undefined;
  return { beforeHistory, swept, failed: results.some(result => result.status === "rejected" || result.value === false), prunedEntries: beforeApi && afterApi ? Math.max(0, beforeApi.entries - afterApi.entries) : 0 };
});

export function cleanExpiredCaches(actor: CacheAuditActor = "user"): Promise<void> {
  if (maintenance)
    return maintenance;
  maintenance = (async () => {
    const { beforeHistory, swept, failed, prunedEntries } = await sweepAndFlush();
    if (failed) {
      await recordCacheAuditEvent({
        category: "maintenance",
        action: "clean-expired",
        target: "all",
        outcome: "failed",
        actor,
        metrics: { swept: swept.totalRemoved },
        noteCode: "flush-failed",
      });
      await flushCacheAudit().catch(() => {});
      throw new Error("Cache maintenance could not persist all data");
    }
    if (actor === "user" || prunedEntries > 0 || swept.totalRemoved > 0) {
      await recordCacheAuditEvent({
        category: "maintenance",
        action: "clean-expired",
        target: "all",
        outcome: "ok",
        actor,
        metrics: {
          entries: prunedEntries,
          runs: beforeHistory.runs.length,
          swept: swept.totalRemoved,
        },
      });
      await flushCacheAudit().catch(() => {});
    }
  })().finally(() => { maintenance = undefined; });
  return maintenance;
}

export function startCacheMaintenance() {
  if (interval)
    return;
  const run = () => void cleanExpiredCaches("scheduled").catch(error => logger.debug("Cache maintenance failed", error));
  interval = setInterval(run, 10 * 60_000);
  initialTimer = setTimeout(() => {
    initialTimer = undefined;
    run();
  }, 15_000);
}

export async function stopCacheMaintenance() {
  clearTimeout(initialTimer);
  initialTimer = undefined;
  clearInterval(interval);
  interval = undefined;
  await maintenance?.catch(error => logger.debug("Cache maintenance stopped after failure", error));
}
