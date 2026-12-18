import type { Disposable } from "../kernel/types";
import type { MemoryReporterSnapshot } from "./storage/cache-inventory";
import type { ServiceNamespace } from "./storage/service-cache-storage";
import { resolveZoteroHost } from "../kernel/host-globals";
import { DataLoader } from "../utils/data-loader";
import { clearDuplicateSearchCache } from "../utils/duplicate-search-cache";
import { clearLintFingerprintCache } from "../utils/lint-fingerprint-cache";
import { clearEasyScholarCache } from "./journals/easyscholar";
import { clearJournalInsights } from "./journals/journal-insights";
import { clearJournalRankingIndex, flushJournalRankingIndex, resetJournalRankingIndex } from "./journals/journal-ranking-index";
import { clearSupplementalJournalCache } from "./journals/supplemental-journals";
import { clearReproducibilityCache } from "./metadata/reproducibility-check";
import { clearSemanticScholarCache } from "./metadata/tool-update-metadata/services/semantic-scholar-service";
import { clearLastModifiedCache } from "./metadata/url-last-modified";
import { clearRequestCache, clearServiceRequestCache } from "./network/http";
import { clearAutoTimelineCache, flushTimelineStore, loadTimelineStore, resetTimelineMemoryForTests } from "./publication-timeline/store";
import { clearCacheAuditEvents, flushCacheAudit, recordCacheAuditEvent } from "./storage/cache-audit";
import { getDetailedCacheInventory } from "./storage/cache-inventory";
import { startCacheMaintenance, stopCacheMaintenance } from "./storage/cache-maintenance";
import { clearRuntimeData, flushRuntimeData } from "./storage/runtime-data-storage";
import { clearStoredServiceCache, flushServiceCache, getServiceCacheStatus } from "./storage/service-cache-storage";

export type CacheClearTarget = "memory" | "api" | "journal-rankings" | "publication-timeline" | "history" | "audit" | "persistent" | "all";

export class CacheCoordinatorService {
  private readonly memoryCleaners = new Map<string, () => void>();
  private readonly persistentCleaners = new Map<string, () => Promise<void>>();
  private readonly memoryReporters = new Map<string, () => MemoryReporterSnapshot>();

  public registerMemoryCleaner(id: string, fn: () => void): Disposable {
    this.memoryCleaners.set(id, fn);
    return () => {
      if (this.memoryCleaners.get(id) === fn)
        this.memoryCleaners.delete(id);
    };
  }

  public registerPersistentCleaner(id: string, fn: () => Promise<void>): Disposable {
    this.persistentCleaners.set(id, fn);
    return () => {
      if (this.persistentCleaners.get(id) === fn)
        this.persistentCleaners.delete(id);
    };
  }

  public registerMemoryReporter(id: string, fn: () => MemoryReporterSnapshot): Disposable {
    this.memoryReporters.set(id, fn);
    return () => {
      if (this.memoryReporters.get(id) === fn)
        this.memoryReporters.delete(id);
    };
  }

  public clearMemoryCaches(recordAudit = false): void {
    clearRequestCache();
    clearEasyScholarCache();
    clearSemanticScholarCache();
    clearSupplementalJournalCache();
    clearLastModifiedCache();
    clearReproducibilityCache();
    clearLintFingerprintCache();
    clearDuplicateSearchCache();
    DataLoader.clearBatchCache();
    this.runMemoryCleaners();
    if (recordAudit) {
      void recordCacheAuditEvent({
        category: "clear",
        action: "clear-memory-cache",
        target: "memory-cache",
        outcome: "ok",
        actor: "user",
      });
    }
  }

  public async clearApiCaches(namespace?: ServiceNamespace): Promise<void> {
    const before = await getServiceCacheStatus?.().catch(() => undefined);
    const nsStats = namespace && before?.namespaces ? before.namespaces[namespace] : undefined;
    const action = namespace === "easyscholar"
      ? "clear-easyscholar-cache"
      : namespace === "semantic-scholar"
        ? "clear-semanticscholar-cache"
        : namespace === "crossref"
          ? "clear-crossref-cache"
          : namespace === "openalex"
            ? "clear-openalex-cache"
            : namespace === "datacite"
              ? "clear-datacite-cache"
              : namespace === "europepmc"
                ? "clear-europepmc-cache"
                : namespace === "flora"
                  ? "clear-flora-cache"
                  : "clear-api-cache";

    try {
      if (namespace) {
        clearServiceRequestCache(namespace);
        if (namespace === "easyscholar") {
          clearEasyScholarCache();
          clearSupplementalJournalCache();
        }
        else if (namespace === "semantic-scholar") {
          clearSemanticScholarCache();
        }
        else if (namespace === "flora") {
          clearReproducibilityCache();
        }
        await clearStoredServiceCache(namespace, true);
      }
      else {
        clearRequestCache();
        clearEasyScholarCache();
        clearSemanticScholarCache();
        clearSupplementalJournalCache();
        clearLastModifiedCache();
        clearReproducibilityCache();
        this.runMemoryCleaners();
        await clearStoredServiceCache(undefined, true);
        await this.runPersistentCleaners();
      }
      await recordCacheAuditEvent({
        category: "clear",
        action,
        target: "api-cache",
        outcome: "ok",
        actor: "user",
        metrics: nsStats
          ? { entries: nsStats.entries, bytes: nsStats.bytes }
          : before
            ? { entries: before.entries, bytes: before.bytes }
            : undefined,
      });
    }
    catch (error) {
      await recordCacheAuditEvent({
        category: "clear",
        action,
        target: "api-cache",
        outcome: "failed",
        actor: "user",
        noteCode: "clear-failed",
      });
      throw error;
    }
  }

  public async clearByTarget(target: CacheClearTarget): Promise<void> {
    if (target === "memory") {
      this.clearMemoryCaches(true);
      return;
    }
    if (target === "api") {
      await this.clearApiCaches();
      return;
    }
    if (target === "journal-rankings") {
      const removed = await clearJournalRankingIndex();
      clearJournalInsights();
      await recordCacheAuditEvent({
        category: "clear",
        action: "clear-journal-rankings",
        target: "journal-rankings",
        outcome: "ok",
        actor: "user",
        metrics: { entries: removed },
      });
      return;
    }
    if (target === "publication-timeline") {
      await loadTimelineStore();
      const { clearedAuto } = clearAutoTimelineCache();
      await flushTimelineStore();
      await recordCacheAuditEvent({
        category: "clear",
        action: "clear-publication-timeline",
        target: "publication-timeline",
        outcome: "ok",
        actor: "user",
        metrics: { entries: clearedAuto },
      });
      return;
    }
    if (target === "history") {
      await clearRuntimeData();
      await recordCacheAuditEvent({
        category: "clear",
        action: "clear-operation-history",
        target: "operation-history",
        outcome: "ok",
        actor: "user",
      });
      return;
    }
    if (target === "audit") {
      await clearCacheAuditEvents();
      return;
    }
    if (target === "persistent") {
      await clearStoredServiceCache(undefined, true);
      await this.runPersistentCleaners();
      return;
    }
    this.clearMemoryCaches(false);
    await clearStoredServiceCache(undefined, true);
    await this.runPersistentCleaners();
    await recordCacheAuditEvent({
      category: "clear",
      action: "clear-all-caches",
      target: "all",
      outcome: "ok",
      actor: "user",
    });
  }

  public getInventory() {
    const reports: MemoryReporterSnapshot[] = [];
    for (const reporter of this.memoryReporters.values())
      reports.push(reporter());
    return getDetailedCacheInventory(reports);
  }

  public startMaintenance(): void {
    startCacheMaintenance();
  }

  public stopMaintenance(): Promise<void> {
    return stopCacheMaintenance();
  }

  public async flushAllPersistence(): Promise<void> {
    await stopCacheMaintenance();
    const results = await Promise.allSettled([
      flushRuntimeData(),
      flushServiceCache(),
      flushJournalRankingIndex(),
      flushCacheAudit(),
      flushTimelineStore(),
    ]);
    const debug = resolveZoteroHost()?.debug;
    for (const result of results) {
      if (result.status === "rejected" && typeof debug === "function")
        debug(`[MetaFlow shutdown persistence] ${String(result.reason)}`);
    }
  }

  public resetInMemoryIndexes(): void {
    resetJournalRankingIndex();
    clearJournalInsights();
    resetTimelineMemoryForTests();
  }

  private runMemoryCleaners(): void {
    for (const cleaner of this.memoryCleaners.values())
      cleaner();
  }

  private async runPersistentCleaners(): Promise<void> {
    for (const cleaner of this.persistentCleaners.values())
      await cleaner();
  }
}
