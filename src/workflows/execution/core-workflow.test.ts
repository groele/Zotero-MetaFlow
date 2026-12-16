import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCoreWorkflow } from "./core-workflow";

const mockFns = vi.hoisted(() => ({
  getJournalInsights: vi.fn().mockResolvedValue(undefined),
  redrawItemValues: vi.fn().mockResolvedValue(undefined),
  updateCoreStageProgress: vi.fn(),
  updateBatchFeedback: vi.fn(),
  showCoreCompletionToast: vi.fn(),
  runMetadataReview: vi.fn().mockResolvedValue({
    total: 1,
    processed: 1,
    passed: 1,
    failed: 0,
    saved: 0,
    cancelled: false,
    skipped: 0,
    preparationFailed: 0,
    records: [],
    changes: [],
    changed: 0,
    unchanged: 1,
    notApplicable: 0,
    warnings: 0,
  }),
}));

vi.mock("../../kernel/host-globals", () => ({
  resolveAddonHost: () => ({ kernel: { ports: new Map() } }),
}));
vi.mock("../../services/lint/batch-feedback", () => ({
  showCoreCompletionToast: mockFns.showCoreCompletionToast,
  updateBatchFeedback: mockFns.updateBatchFeedback,
  updateCoreStageProgress: mockFns.updateCoreStageProgress,
}));
vi.mock("../../services/metadata/easyscholar-rule", () => ({
  ToolUpdateEasyScholar: { id: "tool-update-easyscholar" },
}));
vi.mock("../../services/metadata/review-rules", () => ({
  runMetadataReview: mockFns.runMetadataReview,
}));
vi.mock("../planning/core-workflow", () => ({
  coreWorkflowPlan: () => ["journal"],
}));
vi.mock("../../utils/item-value-refresh", () => ({
  redrawItemValues: mockFns.redrawItemValues,
}));
vi.mock("../../services/transactions/item-write-policy", () => ({
  isWritableItem: () => true,
}));
vi.mock("../../services/journals/journal-insights", () => ({
  getJournalInsights: mockFns.getJournalInsights,
}));
vi.mock("../../services/journals/journal-permissions", () => ({
  hasEnabledJournalMetrics: () => true,
}));
vi.mock("../../utils/locale", () => ({
  getString: (key: string) => key,
}));
vi.mock("../../utils/logger", () => ({
  createLogger: () => ({ debug: vi.fn(), error: vi.fn() }),
}));
vi.mock("../../services/preferences/prefs", () => ({
  getPref: (key: string, fallback?: unknown) => (key === "easyscholar.secretKey" ? "" : fallback),
}));
vi.mock("../../services/storage/runtime-data-storage", () => ({
  beginRuntimeOperation: vi.fn().mockResolvedValue(undefined),
  beginRuntimeStage: vi.fn().mockResolvedValue(undefined),
  finishRuntimeStage: vi.fn().mockResolvedValue(undefined),
  recordRuntimeResult: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../../rule-catalog", () => ({
  Rules: {
    getByID: () => ({ id: "require-doi", scope: "item" }),
    getEnabledStandard: () => [],
  },
}));

describe("runCoreWorkflow keyless journal stage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("addon", {
      data: { alive: true },
      runner: { add: vi.fn(), lastResult: undefined, lastUndoableResult: undefined },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns a structured BatchResult and records the journal stage without an EasyScholar key", async () => {
    const items = [
      { id: 1, itemType: "journalArticle", deleted: false, isRegularItem: () => true, getField: () => "Nature" },
      { id: 2, itemType: "conferencePaper", deleted: false, isRegularItem: () => true, getField: () => "ICML" },
    ] as unknown as Zotero.Item[];

    const result = await runCoreWorkflow("update", items);

    expect(mockFns.getJournalInsights).toHaveBeenCalledTimes(1);
    expect(mockFns.updateCoreStageProgress).toHaveBeenCalledWith(0, 1);
    expect(mockFns.updateCoreStageProgress).toHaveBeenCalledWith(1, 1);
    expect(mockFns.redrawItemValues).toHaveBeenCalledWith([1, 2]);
    expect(result).toMatchObject({
      total: 2,
      processed: 2,
      passed: 2,
      failed: 0,
      cancelled: false,
      notApplicable: 1,
    });
    expect((addon.data as any).lastCoreWorkflow?.stages).toHaveLength(1);
    expect((addon.data as any).lastCoreWorkflow?.stages[0]).toMatchObject({
      stage: "journal",
      result: expect.objectContaining({ total: 2, processed: 2 }),
    });
  });
});
