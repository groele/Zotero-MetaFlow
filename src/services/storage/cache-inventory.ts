import type { ServiceNamespace, ServiceNamespaceStats } from "./service-cache-storage";
import { DataLoader } from "../../utils/data-loader";
import { getLintFingerprintStats } from "../../utils/lint-fingerprint-cache";
import { getJournalRankingIndexStatus } from "../journals/journal-ranking-index";
import { getRequestCacheStats } from "../network/http";
import { getAllTimelineEntriesSync, loadTimelineStore, timelineReadOnly } from "../publication-timeline/store";
import { getCacheAuditStatus, readCacheAuditEvents } from "./cache-audit";
import { getLastCacheSweepAt } from "./cache-maintenance";
import {
  API_CACHE_FILE,
  CACHE_AUDIT_FILE,
  JOURNAL_RANKINGS_FILE,
  metaflowCacheDirectory,
  OPERATION_HISTORY_FILE,
  PUBLICATION_TIMELINE_FILE,
} from "./cache-paths";
import { runtimeHistoryDays, runtimeHistoryLimit } from "./runtime-data-policy";
import { getRuntimeDataStatus, readRuntimeData } from "./runtime-data-storage";
import { serviceCacheBytes, serviceCacheLimit } from "./service-cache-policy";
import { getServiceCacheStatus } from "./service-cache-storage";

export interface MemoryReporterSnapshot {
  id: string;
  entries: number;
  hits?: number;
  misses?: number;
}

export interface CacheCategoryInventory {
  directory: string;
  totalDiskBytes: number;
  lastSweepAt: number;
  api: {
    entries: number;
    maxEntries: number;
    bytes: number;
    maxBytes: number;
    diskBytes: number;
    readOnly: boolean;
    writeBlocked: boolean;
    writeFailed: boolean;
    namespaces: Record<ServiceNamespace, ServiceNamespaceStats>;
  };
  journalRankings: {
    entries: number;
    diskBytes: number;
    readOnly: boolean;
  };
  publicationTimeline: {
    entries: number;
    manualEntries: number;
    diskBytes: number;
    readOnly: boolean;
  };
  operationHistory: {
    runs: number;
    maxRuns: number;
    retentionDays: number;
    diskBytes: number;
    readOnly: boolean;
  };
  auditTrail: {
    events: number;
    diskBytes: number;
    readOnly: boolean;
    writeFailed: boolean;
    recentEvents: Awaited<ReturnType<typeof readCacheAuditEvents>>["events"];
  };
  memory: {
    publicRequests: number;
    serviceRequests: number;
    lintFingerprints: number;
    lintHits: number;
    lintMisses: number;
    dataLoaderKeys: number;
    extraReporters: MemoryReporterSnapshot[];
  };
}

async function fileBytes(dir: string, names: readonly string[]): Promise<number> {
  if (typeof IOUtils === "undefined" || typeof PathUtils === "undefined" || typeof IOUtils.exists !== "function")
    return 0;
  let total = 0;
  for (const name of names) {
    const target = PathUtils.join(dir, name);
    try {
      if (await IOUtils.exists(target))
        total += Number((await IOUtils.stat(target))?.size || 0);
    }
    catch {
      // Ignore transient stat failures when computing UI inventory summaries.
    }
  }
  return total;
}

export async function getDetailedCacheInventory(extraReporters: MemoryReporterSnapshot[] = []): Promise<CacheCategoryInventory> {
  const dir = metaflowCacheDirectory();
  const [
    api,
    rankings,
    history,
    runtimeStatus,
    auditStatus,
    auditData,
    _timelineLoaded,
    apiDiskBytes,
    rankingDiskBytes,
    timelineDiskBytes,
    historyDiskBytes,
    auditDiskBytes,
  ] = await Promise.all([
    getServiceCacheStatus(),
    getJournalRankingIndexStatus(),
    readRuntimeData(),
    getRuntimeDataStatus(),
    getCacheAuditStatus(),
    readCacheAuditEvents(),
    loadTimelineStore().catch(() => {}),
    fileBytes(dir, [API_CACHE_FILE, `${API_CACHE_FILE}.tmp`]),
    fileBytes(dir, [JOURNAL_RANKINGS_FILE, `${JOURNAL_RANKINGS_FILE}.bak`, `${JOURNAL_RANKINGS_FILE}.tmp`, `${JOURNAL_RANKINGS_FILE}.bak.tmp`]),
    fileBytes(dir, [PUBLICATION_TIMELINE_FILE, `${PUBLICATION_TIMELINE_FILE}.tmp`]),
    fileBytes(dir, [OPERATION_HISTORY_FILE, `${OPERATION_HISTORY_FILE}.bak`, `${OPERATION_HISTORY_FILE}.tmp`, `${OPERATION_HISTORY_FILE}.bak.tmp`]),
    fileBytes(dir, [CACHE_AUDIT_FILE, `${CACHE_AUDIT_FILE}.bak`, `${CACHE_AUDIT_FILE}.tmp`, `${CACHE_AUDIT_FILE}.bak.tmp`]),
  ]);

  const timelineEntries = getAllTimelineEntriesSync();
  const httpStats = getRequestCacheStats();
  const lintStats = getLintFingerprintStats();

  return {
    directory: dir,
    totalDiskBytes: apiDiskBytes + rankingDiskBytes + timelineDiskBytes + historyDiskBytes + auditDiskBytes,
    lastSweepAt: getLastCacheSweepAt(),
    api: {
      entries: api.entries,
      maxEntries: serviceCacheLimit(),
      bytes: api.bytes,
      maxBytes: serviceCacheBytes(),
      diskBytes: apiDiskBytes,
      readOnly: api.readOnly,
      writeBlocked: api.writeBlocked,
      writeFailed: api.writeFailed,
      namespaces: api.namespaces,
    },
    journalRankings: {
      entries: rankings.entries,
      diskBytes: rankingDiskBytes,
      readOnly: rankings.readOnly,
    },
    publicationTimeline: {
      entries: timelineEntries.length,
      manualEntries: timelineEntries.filter(e => Boolean(e.manual)).length,
      diskBytes: timelineDiskBytes,
      readOnly: timelineReadOnly(),
    },
    operationHistory: {
      runs: history.runs.length,
      maxRuns: runtimeHistoryLimit(),
      retentionDays: runtimeHistoryDays(),
      diskBytes: historyDiskBytes,
      readOnly: runtimeStatus.readOnly,
    },
    auditTrail: {
      events: auditStatus.events,
      diskBytes: auditDiskBytes,
      readOnly: auditStatus.readOnly,
      writeFailed: auditStatus.writeFailed,
      recentEvents: [...auditData.events].reverse(),
    },
    memory: {
      publicRequests: httpStats.publicRequests,
      serviceRequests: httpStats.serviceRequests,
      lintFingerprints: lintStats.size,
      lintHits: lintStats.hits,
      lintMisses: lintStats.misses,
      dataLoaderKeys: DataLoader.getCacheKeys().length,
      extraReporters,
    },
  };
}
