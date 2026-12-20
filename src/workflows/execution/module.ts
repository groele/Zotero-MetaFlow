import type { PluginKernel } from "../../kernel/plugin-kernel";
import type { Disposable, DomainModule } from "../../kernel/types";
import type { BatchResult } from "../../services/lint/runner";
import type { ServiceContainer } from "../../services/service-container";
import { resolveAddonHost } from "../../kernel/host-globals";
import { Rules } from "../../rule-catalog";
import { getJournalInsights } from "../../services/journals/journal-insights";
import { hasEnabledJournalMetrics } from "../../services/journals/journal-permissions";
import { undoLastBatch } from "../../services/lint/batch-undo";
import { clearSemanticScholarCache } from "../../services/metadata/tool-update-metadata/services/semantic-scholar-service";
import { getPref } from "../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../services/preferences/subsystems";
import { isWritableItem } from "../../services/transactions/item-write-policy";
import { redrawItemValues } from "../../utils/item-value-refresh";
import { logger } from "../../utils/logger";
import { AutomaticItems } from "../automatic/automatic-items";
import { createAutomaticWorkflow, runAutomaticWorkflow } from "../automatic/automatic-workflow";
import { combineWorkflowResults } from "../planning/workflow-result";
import { onLintInBatch } from "./batch-dispatch";
import { stopCoreWorkflows } from "./core-workflow";
import { inspectItemDefects, summarizeItemHealth } from "./item-diagnostics";

function isAddonAlive(): boolean {
  return typeof addon === "undefined" || !addon?.data || addon.data.alive;
}

function dispatchLintInBatch(
  ...args: Parameters<typeof onLintInBatch>
): ReturnType<typeof onLintInBatch> {
  const hostBatch = resolveAddonHost()?.hooks?.onLintInBatch as typeof onLintInBatch | undefined;
  return (hostBatch ?? onLintInBatch)(...args);
}

export class LintEngineDomainModule implements DomainModule {
  public readonly id = "lint-engine" as const;

  private active = false;
  private portDisposer?: Disposable;
  private readonly disposers: Disposable[] = [];
  private readonly automaticItems: AutomaticItems;

  constructor(
    private readonly kernel: PluginKernel,
    private readonly services: ServiceContainer,
  ) {
    this.automaticItems = new AutomaticItems(
      ids => this.processAddedItems(ids),
      () => {
        const configuredDelay = getPref("lint.delayOnAdded");
        return Number.isFinite(configuredDelay) ? Math.max(500, Math.min(60_000, configuredDelay)) : 500;
      },
    );
  }

  public isActive(): boolean {
    return this.active;
  }

  public ensurePortRegistered(): void {
    if (this.portDisposer && this.kernel.ports.has("lint-engine"))
      return;
    this.portDisposer?.();
    this.portDisposer = this.kernel.ports.register("lint-engine", {
      runBatch: (ruleIDs, items, options) => dispatchLintInBatch(
        (typeof ruleIDs === "string" ? ruleIDs : [...ruleIDs]) as Parameters<typeof onLintInBatch>[0],
        items ?? "item",
        options,
      ),
      stopAll: () => this.stopAll(),
      enqueueAddedItems: ids => this.automaticItems.enqueue([...ids]),
      cancelAddedItems: () => this.automaticItems.cancelPending(),
      drainAddedItems: () => this.automaticItems.drain(),
      isSavingPhase: () => resolveAddonHost()?.runner?.stats?.phase === "saving",
      inspectDefects: item => inspectItemDefects(item),
      summarizeHealth: item => summarizeItemHealth(item),
    });
  }

  public start(): void {
    if (this.active)
      return;
    this.active = true;
    this.ensurePortRegistered();
    const cleanerDisposer = this.services.cache.registerMemoryCleaner("semantic-scholar", clearSemanticScholarCache);
    this.disposers.push(
      cleanerDisposer,
      this.kernel.commands.register({
        id: "metaflow:check",
        owner: this.id,
        title: "Check and repair metadata",
        action: (items?: Zotero.Item[]) => dispatchLintInBatch("standard", items ?? "item", { core: true }),
      }),
      this.kernel.commands.register({
        id: "metaflow:update",
        owner: this.id,
        title: "Update metadata",
        action: (items?: Zotero.Item[]) => dispatchLintInBatch("tool-update-metadata", items ?? "item", { core: true }),
      }),
      this.kernel.commands.register({
        id: "metaflow:audit-attachments",
        owner: this.id,
        title: "Audit attachments, roles, renaming, and tags",
        action: (items?: Zotero.Item[]) => dispatchLintInBatch("tool-audit-attachment-hygiene", items ?? "item"),
      }),
      this.kernel.commands.register({
        id: "metaflow:download-supplementary",
        owner: this.id,
        title: "Download supplementary materials",
        action: (items?: Zotero.Item[]) => dispatchLintInBatch("tool-download-supplementary", items ?? "item"),
      }),
      this.kernel.commands.register({
        id: "metaflow:extract-timeline",
        owner: this.id,
        title: "Extract publication timeline",
        action: (items?: Zotero.Item[]) => dispatchLintInBatch("tool-extract-publication-timeline", items ?? "item"),
      }),
      this.kernel.commands.register({
        id: "metaflow:disambiguate-creators",
        owner: this.id,
        title: "Disambiguate creator names",
        action: (items?: Zotero.Item[]) => dispatchLintInBatch("tool-disambiguate-creators", items ?? "item"),
      }),
      this.kernel.commands.register({
        id: "metaflow:replace-published-pdf",
        owner: this.id,
        title: "Replace preprint with published PDF",
        action: (items?: Zotero.Item[]) => dispatchLintInBatch("tool-replace-published-pdf", items ?? "item"),
      }),
      this.kernel.commands.register({
        id: "metaflow:normalize-tags",
        owner: this.id,
        title: "Normalize tags",
        action: (items?: Zotero.Item[]) => dispatchLintInBatch("tool-normalize-tags", items ?? "item"),
      }),
      this.kernel.commands.register({
        id: "metaflow:check-compliance",
        owner: this.id,
        title: "Check submission compliance",
        action: (items?: Zotero.Item[]) => dispatchLintInBatch("tool-check-submission-compliance", items ?? "item"),
      }),
      this.kernel.commands.register({
        id: "metaflow:undo",
        owner: this.id,
        title: "Undo last batch operation",
        action: (itemID?: number) => undoLastBatch(undefined, itemID),
      }),
    );
  }

  public async stop(): Promise<void> {
    this.active = false;
    this.automaticItems.cancelPending();
    await this.stopAll();
    await this.automaticItems.drain();
    this.portDisposer?.();
    this.portDisposer = undefined;
    while (this.disposers.length > 0)
      this.disposers.pop()?.();
  }

  private async stopAll(): Promise<void> {
    await Promise.all([
      stopCoreWorkflows(),
      resolveAddonHost()?.runner?.stop?.(),
    ]);
  }

  private async processAddedItems(ids: number[]): Promise<void> {
    const canProcess = (this.active || Boolean(this.portDisposer)) && isAddonAlive() && Boolean(getPref("lint.onAdded"));
    if (!canProcess)
      return;

    const items = Zotero.Items.get(ids).filter((item): item is Zotero.Item => {
      if (!item || !item.isRegularItem() || item.isFeedItem || !isWritableItem(item))
        return false;
      if (!item.getField("title"))
        return false;
      const library = typeof item.libraryID === "number" ? Zotero.Libraries.get(item.libraryID) : undefined;
      if (library && library.libraryType === "group" && !getPref("lint.onGroup"))
        return false;
      return true;
    });

    if (items.length !== 0) {
      const workflow = createAutomaticWorkflow();
      const hostAddon = resolveAddonHost() as typeof addon | undefined;
      if (hostAddon?.data)
        hostAddon.data.lastAutomaticWorkflow = workflow;
      const reviewPort = this.kernel.ports.get("review-duplicates");
      const journalPort = this.kernel.ports.get("journal-insights");
      const stageResults: BatchResult[] = [];
      const captureStage = async (run: () => Promise<BatchResult | undefined>): Promise<BatchResult | undefined> => {
        const result = await run();
        if (result)
          stageResults.push(result);
        return result;
      };
      const canContinue = () => (this.active || Boolean(this.portDisposer)) && isAddonAlive() && Boolean(getPref("lint.onAdded"));
      await runAutomaticWorkflow(workflow, {
        metadata: () => captureStage(async () => (
          isSubsystemEnabled("enrichment") && getPref("metadata.autoUpdateOnAdded")
            ? await reviewPort?.runReview("tool-review-metadata", items, false, {
              automatic: true,
              scanPDF: false,
              searchTitle: getPref("workflow.searchTitle") === true,
              repairCreators: getPref("metadata.repairCreators", true) === true,
              overwrite: false,
            }) as BatchResult | undefined
            : undefined
        )),
        format: () => captureStage(async () => !isSubsystemEnabled("normalization") || getPref("workflow.formatOnAdded", true) === false ? undefined : await dispatchLintInBatch("standard", items, { automatic: true }) as BatchResult | undefined),
        journal: () => captureStage(async () => {
          if (!isSubsystemEnabled("journals") || !hasEnabledJournalMetrics())
            return;
          const journalItems = items.filter(item => isWritableItem(item) && ["journalArticle", "conferencePaper"].includes(item.itemType));
          if (!journalItems.length)
            return;
          const journalIDs = journalItems.map(item => item.id);
          const canQueryOnline = Boolean(getPref("easyscholar.autoUpdateOnAdded", false))
            && Boolean(String(getPref("easyscholar.secretKey") || "").trim());
          const rule = Rules.getByID("tool-update-easyscholar");
          if (!canQueryOnline || !rule || !hostAddon?.runner?.add) {
            const stageStarted = Date.now();
            const processedIDs = new Set<number>();
            const unique = [...new Map(
              journalItems
                .filter(item => !item.deleted && item.itemType === "journalArticle")
                .map(item => [JSON.stringify(["publicationTitle", "ISSN", "journalAbbreviation"].map(field => item.getField(field as any))), item]),
            ).values()];
            for (const item of unique) {
              if (!canContinue() || !isSubsystemEnabled("journals"))
                break;
              await getJournalInsights(item, { queryAPI: false });
              processedIDs.add(item.id);
            }
            const cancelled = !canContinue() || !isSubsystemEnabled("journals");
            if (!cancelled) {
              for (const item of journalItems)
                processedIDs.add(item.id);
              await redrawItemValues(journalIDs);
              await journalPort?.refreshPane(journalIDs);
            }
            const itemOutcomes = journalItems.map(item => ({
              itemID: item.id,
              processed: processedIDs.has(item.id),
              saved: false,
              failed: false,
              changed: false,
              applicable: item.itemType === "journalArticle",
            }));
            const processed = itemOutcomes.filter(outcome => outcome.processed).length;
            return {
              itemOutcomes,
              durationMs: Date.now() - stageStarted,
              total: journalItems.length,
              processed,
              passed: processed,
              failed: 0,
              saved: 0,
              cancelled,
              skipped: journalItems.length - processed,
              preparationFailed: 0,
              records: [],
              changes: [],
              changed: 0,
              unchanged: processed,
              notApplicable: itemOutcomes.filter(outcome => outcome.processed && !outcome.applicable).length,
              warnings: 0,
            };
          }
          const result = await hostAddon.runner.add({ items: journalItems, rules: [rule], silent: true });
          if (isAddonAlive() && !result?.cancelled) {
            await redrawItemValues(journalIDs);
            journalPort?.setUpdateResult(journalIDs, result);
            await journalPort?.refreshPane(journalIDs);
          }
          return result;
        }),
      }, canContinue);

      if (stageResults.length > 0 && hostAddon?.runner) {
        const cancelled = workflow.stages.some(stage => stage.status === "cancelled");
        const combined = combineWorkflowResults(
          items.map(item => item.id),
          stageResults,
          Date.now() - workflow.startedAt,
          cancelled,
        );
        hostAddon.runner.lastResult = combined;
        if (combined.changes.some(change => Boolean(change?.saved) && change.field !== "relations" && change.itemID > 0))
          hostAddon.runner.lastUndoableResult = combined;
      }

      if (
        (this.active || Boolean(this.portDisposer))
        && isAddonAlive()
        && getPref("lint.onAdded")
        && !workflow.stages.some(stage => stage.status === "cancelled")
      ) {
        if (isSubsystemEnabled("timeline") && getPref("timeline.autoExtractOnAdded" as any, false) === true) {
          const timeline = await dispatchLintInBatch("tool-extract-publication-timeline", items, { automatic: true });
          if (timeline?.cancelled)
            return;
        }
        if (canContinue() && isSubsystemEnabled("duplicates"))
          await reviewPort?.processImportedDuplicates(items.filter(isWritableItem));
      }
    }
    logger.debug("automatic batch completed for", ids);
  }
}
