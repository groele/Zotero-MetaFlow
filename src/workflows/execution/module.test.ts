import { afterEach, describe, expect, it, vi } from "vitest";
import { PluginKernel } from "../../kernel/plugin-kernel";
import { ServiceContainer } from "../../services/service-container";
import { LintEngineDomainModule } from "./module";

const mockGetJournalInsights = vi.fn().mockResolvedValue({});
const mockRedrawItemValues = vi.fn().mockResolvedValue(undefined);
const mockDispatchLintInBatch = vi.fn().mockResolvedValue({
  itemOutcomes: [{ itemID: 10, processed: true, saved: true, failed: false, changed: true, applicable: true }],
  durationMs: 5,
  total: 1,
  processed: 1,
  passed: 1,
  failed: 0,
  saved: 1,
  cancelled: false,
  skipped: 0,
  preparationFailed: 0,
  records: [],
  changes: [{ itemID: 10, ruleID: "correct-title", field: "title", before: "a", after: "A", saved: true }],
  changed: 1,
  unchanged: 0,
  notApplicable: 0,
  warnings: 0,
});

vi.mock("./batch-dispatch", () => ({
  onLintInBatch: (...args: unknown[]) => mockDispatchLintInBatch(...args),
}));
vi.mock("../../services/journals/journal-insights", () => ({
  getJournalInsights: (...args: unknown[]) => mockGetJournalInsights(...args),
}));
vi.mock("../../services/journals/journal-permissions", () => ({
  hasEnabledJournalMetrics: () => true,
}));
vi.mock("../../utils/item-value-refresh", () => ({
  redrawItemValues: (...args: unknown[]) => mockRedrawItemValues(...args),
}));
vi.mock("../../utils/logger", () => ({
  logger: { debug() {}, warn() {}, error() {} },
  createLogger: () => ({ debug() {}, warn() {}, error() {} }),
}));

describe("lintEngineDomainModule processAddedItems", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("blocks disabled import stages, then resumes enabled ones without losing child preferences", async () => {
    const settings: Record<string, unknown> = {
      "lint.onAdded": true,
      "metadata.autoUpdateOnAdded": true,
      "workflow.formatOnAdded": true,
      "subsystem.enrichment": false,
      "subsystem.normalization": false,
      "subsystem.duplicates": false,
      "subsystem.journals": false,
    };
    const kernel = new PluginKernel({
      prefAdapter: {
        get: key => settings[key.replace("extensions.zotero.metaflow.", "")],
        set: vi.fn(),
        clear: vi.fn(),
        registerObserver: () => Symbol("obs"),
        unregisterObserver: vi.fn(),
      },
    });
    const runReview = vi.fn();
    const processImportedDuplicates = vi.fn();
    kernel.ports.register("review-duplicates", {
      runReview,
      processImportedDuplicates,
      invalidateStats: vi.fn(),
      refreshStats: vi.fn(),
      setupSettingsPane: vi.fn(),
    });
    const item = { id: 10, itemType: "journalArticle", isRegularItem: () => true, isEditable: () => true, getField: () => "Paper" };
    vi.stubGlobal("addon", { data: { alive: true }, runner: {}, kernel });
    vi.stubGlobal("Zotero", { Items: { get: () => [item, { ...item, id: 11, inTrash: true }] } });
    const mod = new LintEngineDomainModule(kernel, new ServiceContainer(kernel));
    mod.start();
    await (mod as any).processAddedItems([10, 11]);
    expect(runReview).not.toHaveBeenCalled();
    expect(mockDispatchLintInBatch).not.toHaveBeenCalled();
    expect(processImportedDuplicates).not.toHaveBeenCalled();
    expect(mockGetJournalInsights).not.toHaveBeenCalled();
    settings["subsystem.enrichment"] = true;
    settings["subsystem.duplicates"] = true;
    await (mod as any).processAddedItems([10, 11]);
    expect(runReview).toHaveBeenCalledWith("tool-review-metadata", [item], false, expect.objectContaining({ automatic: true }));
    expect(processImportedDuplicates).toHaveBeenCalledWith([item]);
    expect(mockDispatchLintInBatch).not.toHaveBeenCalled();
    await mod.stop();
  });

  it("prewarms local journal insights when autoUpdateOnAdded is off and combines stage results into lastResult", async () => {
    const prefs: Record<string, unknown> = {
      "extensions.zotero.metaflow.lint.onAdded": true,
      "extensions.zotero.metaflow.metadata.autoUpdateOnAdded": false,
      "extensions.zotero.metaflow.easyscholar.autoUpdateOnAdded": false,
    };
    const kernel = new PluginKernel({
      prefAdapter: {
        get: key => prefs[key],
        set: vi.fn(),
        clear: vi.fn(),
        registerObserver: () => Symbol("obs"),
        unregisterObserver: vi.fn(),
      },
    });
    const refreshPane = vi.fn().mockResolvedValue(undefined);
    kernel.ports.register("journal-insights", {
      refreshPane,
      refreshInsights: vi.fn(),
      refreshItemJournal: vi.fn(),
      setUpdateResult: vi.fn(),
      syncExtraColumns: vi.fn(),
    });
    const runner = { lastResult: undefined as any, lastUndoableResult: undefined as any };
    const item = {
      id: 10,
      itemType: "journalArticle",
      libraryID: 1,
      deleted: false,
      isFeedItem: false,
      isRegularItem: () => true,
      isEditable: () => true,
      getField: (field: string) => (field === "title" ? "Sample" : field === "publicationTitle" ? "Nature" : ""),
    } as unknown as Zotero.Item;

    vi.stubGlobal("addon", { data: { alive: true }, runner, kernel });
    vi.stubGlobal("Zotero", {
      Items: { get: () => [item] },
      Libraries: { get: () => ({ libraryType: "user" }) },
      Prefs: { get: (key: string) => prefs[key] },
    });

    const mod = new LintEngineDomainModule(kernel, new ServiceContainer(kernel));
    mod.start();
    await (mod as any).processAddedItems([10]);

    expect(mockGetJournalInsights).toHaveBeenCalledWith(item, { queryAPI: false });
    expect(mockRedrawItemValues).toHaveBeenCalledWith([10]);
    expect(refreshPane).toHaveBeenCalledWith([10]);
    expect(runner.lastResult).toMatchObject({
      total: 1,
      processed: 1,
      saved: 1,
      changed: 1,
    });
    expect(runner.lastUndoableResult).toBe(runner.lastResult);

    await mod.stop();
  });
});
