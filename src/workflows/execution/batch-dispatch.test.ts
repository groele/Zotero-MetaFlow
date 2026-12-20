import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onLintInBatch } from "./batch-dispatch";
import { localDOICheck, stopCoreWorkflows } from "./core-workflow";

const {
  mockRunnerRun,
  mockRunMetadataReview,
  mockPrefs,
} = vi.hoisted(() => ({
  mockRunnerRun: vi.fn(async (tasks: { items: any[]; rules: any[]; silent?: boolean }) => ({
    total: tasks.items.length,
    processed: tasks.items.length,
    saved: tasks.items.length,
    failed: 0,
    warnings: 0,
    cancelled: false,
    durationMs: 5,
    records: [],
    results: new Map(),
  })),
  mockRunMetadataReview: vi.fn(async () => ({})),
  mockPrefs: new Map<string, unknown>(),
}));

vi.mock("../../services/preferences/prefs", () => ({
  getPref: vi.fn((key: string, fallback?: unknown) => (mockPrefs.has(key) ? mockPrefs.get(key) : fallback)),
  setPref: vi.fn((key: string, value: unknown) => {
    mockPrefs.set(key, value);
  }),
  readIntPref: vi.fn((_key: string, fallback: number) => fallback),
}));

vi.mock("../../services/metadata/review-rules", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/metadata/review-rules")>();
  return {
    ...actual,
    runMetadataReview: mockRunMetadataReview,
  };
});

vi.mock("../../services/lint/batch-feedback", () => ({
  showCoreCompletionToast: vi.fn(),
  updateBatchFeedback: vi.fn(),
}));

vi.mock("../../utils/item-value-refresh", () => ({
  redrawItemValues: vi.fn(),
}));

vi.mock("../../services/storage/runtime-data-storage", () => ({
  beginRuntimeOperation: vi.fn(() => "op-1"),
  beginRuntimeStage: vi.fn(),
  finishRuntimeStage: vi.fn(),
  recordRuntimeResult: vi.fn(),
}));

vi.mock("../../services/journals/journal-insights", () => ({
  getJournalInsights: vi.fn(async () => ({})),
}));

vi.mock("../../services/journals/journal-permissions", () => ({
  canRunJournalRule: vi.fn(() => true),
  hasEnabledJournalMetrics: vi.fn(() => false),
}));

function makeItem(id: number, fields: Record<string, string> = {}) {
  return {
    id,
    key: `KEY${id}`,
    libraryID: 1,
    itemType: "journalArticle",
    deleted: false,
    inTrash: false,
    isRegularItem: () => true,
    isEditable: () => true,
    getField: (name: string) => fields[name] ?? "",
    getCreators: () => [{ firstName: "Ada", lastName: "Lovelace", creatorType: "author" }],
    toJSON: () => ({ id, ...fields }),
  } as unknown as Zotero.Item;
}

describe("lint-engine batch-dispatch and core-workflow", () => {
  beforeEach(() => {
    mockPrefs.clear();
    mockRunnerRun.mockClear();
    mockRunMetadataReview.mockClear();
    (globalThis as any).addon = {
      data: { alive: true, config: { prefsPrefix: "extensions.zotero.metaflow" } },
      hooks: { onLintInBatch: vi.fn(async () => undefined) },
      runner: { add: mockRunnerRun },
    };
    (globalThis as any).Zotero = {
      Items: { get: vi.fn((id: number) => makeItem(id)) },
      getActiveZoteroPane: vi.fn(() => ({ getSelectedItems: () => [] })),
    };
  });

  afterEach(() => {
    delete (globalThis as any).addon;
    delete (globalThis as any).Zotero;
  });

  it("localDOICheck reports offline defects and triggers fix action callback", async () => {
    const rule = localDOICheck();
    const reports: any[] = [];
    const item = makeItem(1, { title: "Sample Title", publicationTitle: "Nature", date: "2026" });

    await rule.apply({
      item,
      options: undefined,
      debug: vi.fn(),
      report: (entry: any) => reports.push(entry),
    } as any);

    expect(reports.some(r => r.code === "missing-doi")).toBe(true);
    const updateFix = reports.find(r => r.action)?.action;
    expect(updateFix).toBeDefined();
    await updateFix.callback();
    expect((globalThis as any).addon.hooks.onLintInBatch).toHaveBeenCalled();
  });

  it("onLintInBatch filters non-writable items, deduplicates, and excludes REMOTE_STANDARD_RULES", async () => {
    mockPrefs.set("rule.require-doi", true);
    mockPrefs.set("rule.correct-doi-long", true);
    const writable = makeItem(10, { title: "Valid", DOI: "10.1000/test" });
    const readonlyItem = { ...makeItem(11), isEditable: () => false } as unknown as Zotero.Item;
    const attachment = { ...makeItem(12), isRegularItem: () => false } as unknown as Zotero.Item;

    await onLintInBatch("standard", [writable, writable, readonlyItem, attachment]);

    expect(mockRunnerRun).toHaveBeenCalledTimes(1);
    const passed = mockRunnerRun.mock.calls[0][0];
    expect(passed.items).toHaveLength(1);
    expect(passed.items[0].id).toBe(10);
    const ruleIds = passed.rules.map((r: any) => r.id);
    expect(ruleIds).not.toContain("correct-doi-long");
    expect(ruleIds).toContain("require-doi");
  });

  it("honors disabled journal and duplicate subsystems during core repair", async () => {
    mockPrefs.set("subsystem.journals", false);
    mockPrefs.set("subsystem.duplicates", false);
    mockPrefs.set("rule.require-journal-abbr", true);
    mockPrefs.set("rule.no-item-duplication", true);
    await onLintInBatch("standard", [makeItem(21)], { core: true });
    expect(mockRunnerRun.mock.calls[0][0].rules.map(rule => rule.id)).toEqual(["require-doi"]);
  });

  it("does not run local formatting when normalization is disabled during an online update", async () => {
    mockPrefs.set("workflow.formatAfterUpdate", true);
    mockPrefs.set("workflow.updateBibliographic", false);
    mockPrefs.set("subsystem.normalization", false);
    await onLintInBatch("tool-update-metadata", [makeItem(22)], { core: true });
    expect(mockRunnerRun).not.toHaveBeenCalled();
  });

  it("rechecks the online switch when a queued operation begins", async () => {
    const pending = onLintInBatch("tool-update-metadata", [makeItem(23)], { core: true });
    mockPrefs.set("subsystem.enrichment", false);
    await pending;
    expect(mockRunMetadataReview).not.toHaveBeenCalled();
    expect(mockRunnerRun).not.toHaveBeenCalled();
  });

  it("routes core check command through runCoreWorkflow and supports stopCoreWorkflows", async () => {
    const item = makeItem(20, { title: "Core Workflow Item", DOI: "10.1000/core" });
    const result = await onLintInBatch("standard", [item], { core: true });
    expect(result).toBeDefined();
    expect(mockRunnerRun).toHaveBeenCalled();
    await stopCoreWorkflows();
  });
});
