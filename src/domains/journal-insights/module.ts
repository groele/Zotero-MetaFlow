import type { PluginKernel } from "../../kernel/plugin-kernel";
import type { Disposable, DomainModule } from "../../kernel/types";
import type { BatchResult } from "../../services/lint/runner";
import { resolveAddonHost } from "../../kernel/host-globals";
import { invalidateEasyScholarTitle } from "../../services/journals/easyscholar";
import { clearJournalInsights, getJournalInsights, loadJournalInsights } from "../../services/journals/journal-insights";
import { hasEnabledJournalMetrics } from "../../services/journals/journal-permissions";
import { loadJournalRankingIndex } from "../../services/journals/journal-ranking-index";
import { invalidateSupplementalJournalTitle } from "../../services/journals/supplemental-journals";
import { ToolUpdateEasyScholar } from "../../services/metadata/easyscholar-rule";
import { getPref } from "../../services/preferences/prefs";
import { loadTimelineStore } from "../../services/publication-timeline/store";
import { cleanupResourcesSync } from "../../utils/cleanup";
import { redrawItemValues } from "../../utils/item-value-refresh";
import { logger } from "../../utils/logger";
import { registerExtraColumns, unregisterExtraColumns } from "./item-tree";
import {
  clearJournalPaneFragmentCache,
  getJournalPaneFragmentCacheStats,
  refreshJournalInsights,
  refreshJournalPane,
  registerJournalPane,
  setJournalUpdateResult,
  unregisterJournalPane,
} from "./journal-pane";

function isAddonAlive(): boolean {
  return typeof addon === "undefined" || !addon?.data || addon.data.alive;
}

export class JournalInsightsDomainModule implements DomainModule {
  public readonly id = "journal-insights" as const;

  private active = false;
  private generation = 0;
  private portDisposer?: Disposable;
  private readonly journalRefreshes = new Map<number, Promise<unknown>>();
  private readonly disposers: Disposable[] = [];

  constructor(private readonly kernel: PluginKernel) {}

  public isActive(): boolean {
    return this.active;
  }

  public async preload(): Promise<void> {
    await Promise.all([loadJournalInsights(), loadJournalRankingIndex(), loadTimelineStore()]);
  }

  public ensurePortRegistered(): void {
    if (this.portDisposer && this.kernel.ports.has("journal-insights"))
      return;
    this.portDisposer?.();
    this.portDisposer = this.kernel.ports.register("journal-insights", {
      refreshPane: itemIDs => refreshJournalPane(itemIDs),
      refreshInsights: () => refreshJournalInsights(),
      refreshItemJournal: (item, force = false) => this.refreshItemJournal(item, force),
      setUpdateResult: (itemIDs, result) => setJournalUpdateResult(itemIDs, result as BatchResult | undefined),
      syncExtraColumns: () => registerExtraColumns(),
    });
  }

  public start(): void {
    if (this.active)
      return;
    this.active = true;
    registerExtraColumns();
    registerJournalPane();
    this.ensurePortRegistered();
    const cacheService = resolveAddonHost()?.services?.cache;
    if (cacheService?.registerMemoryCleaner) {
      this.disposers.push(cacheService.registerMemoryCleaner("journal-pane", () => {
        clearJournalPaneFragmentCache();
        clearJournalInsights();
      }));
    }
    if (cacheService?.registerMemoryReporter) {
      this.disposers.push(cacheService.registerMemoryReporter("journal-pane", () => {
        const stats = getJournalPaneFragmentCacheStats();
        return { id: "journal-pane", entries: stats.generation, hits: stats.hits, misses: stats.misses };
      }));
    }
    this.disposers.push(
      this.kernel.bus.on("journal:refresh-requested", ({ itemIDs, reloadInsights }) => {
        const task = reloadInsights
          ? refreshJournalInsights()
          : refreshJournalPane(itemIDs ? [...itemIDs] : undefined);
        void task.catch(error => logger.error("Failed to handle journal refresh request:", error));
      }),
      this.kernel.bus.on("prefs:changed", (ev?: { key?: string }) => {
        const key = ev?.key;
        if (key === "timeline.showColumn" || key === "subsystem.timeline") {
          registerExtraColumns();
          void refreshJournalPane().catch(error => logger.error("Failed to refresh pane after timeline pref change:", error));
        }
        else if (key === "timeline.fallbackColumnFormat" || key === "timeline.fallbackColumnMuted") {
          void redrawItemValues().catch(error => logger.error("Failed to redraw item values after timeline format change:", error));
        }
        else if (key === "timeline.showInPane" || key === "timeline.showStats") {
          void refreshJournalPane().catch(error => logger.error("Failed to refresh pane after timeline visibility change:", error));
        }
      }),
      this.kernel.commands.register({
        id: "journal:refresh",
        owner: this.id,
        title: "Refresh journal insights",
        action: (item?: Zotero.Item, force = false) => (
          item ? this.refreshItemJournal(item, force) : refreshJournalInsights()
        ),
      }),
    );
  }

  public refreshItemJournal(item: Zotero.Item, force = false): Promise<unknown> {
    if (!this.active || !isAddonAlive())
      return Promise.resolve();
    if (!item || item.deleted || !["journalArticle", "conferencePaper"].includes(item.itemType))
      return Promise.resolve();
    if (!force && (!hasEnabledJournalMetrics() || !item.isEditable()))
      return Promise.resolve();
    const existing = this.journalRefreshes.get(item.id);
    if (existing)
      return existing;
    const gen = this.generation;
    const task = (async () => {
      if (force) {
        clearJournalInsights();
        const title = String(
          item.getField("publicationTitle")
          || item.getField("conferenceName")
          || item.getField("proceedingsTitle")
          || "",
        ).trim();
        if (title) {
          await invalidateEasyScholarTitle(title);
          invalidateSupplementalJournalTitle(title);
        }
      }
      const mode = force
        ? ("all" as const)
        : getPref("rule.tool-update-metadata.option.mode") === "all"
          ? ("all" as const)
          : ("blank" as const);
      const runner = resolveAddonHost()?.runner;
      const result = (hasEnabledJournalMetrics() && item.isEditable() && runner?.add)
        ? await runner.add({
            items: [item],
            rules: [{ ...ToolUpdateEasyScholar, prepare: () => ({ mode }) }],
            silent: true,
          })
        : undefined;
      if (this.active && gen === this.generation && isAddonAlive() && !result?.cancelled) {
        await getJournalInsights(item, { queryAPI: true });
        await redrawItemValues([item.id]);
        setJournalUpdateResult([item.id], result);
        await refreshJournalPane([item.id]);
      }
      return result;
    })().finally(() => {
      if (this.journalRefreshes.get(item.id) === task)
        this.journalRefreshes.delete(item.id);
    });
    this.journalRefreshes.set(item.id, task);
    return task;
  }

  public stop(): void {
    this.active = false;
    this.generation++;
    this.journalRefreshes.clear();
    this.portDisposer?.();
    this.portDisposer = undefined;
    while (this.disposers.length > 0)
      this.disposers.pop()?.();
    cleanupResourcesSync([
      unregisterExtraColumns,
      unregisterJournalPane,
    ], error => logger.error("Journal insights cleanup failed:", error));
  }
}
