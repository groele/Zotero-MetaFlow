import { afterEach, describe, expect, it, vi } from "vitest";
import { revertSingleFieldChange, undoLastBatch } from "./batch-undo";
import { createReportActionButtons, createVisualDiffDetails } from "./report-diff";

vi.mock("../../utils/locale", () => ({ getString: (id: string) => id }));
vi.mock("../../utils/logger", () => ({ createLogger: () => ({ debug() {}, warn() {}, error() {} }) }));
vi.mock("./batch-undo", () => ({
  canUndoLastBatch: () => true,
  revertSingleFieldChange: vi.fn(),
  undoLastBatch: vi.fn(),
}));
vi.mock("./report-export", () => ({
  createReportSummaryBar: vi.fn(),
  formatDiffValue: vi.fn(),
  formatReportCSV: vi.fn(),
  formatReportMarkdown: vi.fn(),
}));

describe("createReportActionButtons", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("binds undo to the displayed batch and omits it for unbound reports", async () => {
    const batch = { changes: [] } as unknown as import("./runner").BatchResult;
    const refresh = vi.fn();
    expect(createReportActionButtons([], []).some(b => b.properties?.id === "metaref-report-undo")).toBe(false);
    const button = createReportActionButtons([], [], undefined, batch, refresh).find(b => b.properties?.id === "metaref-report-undo");
    vi.mocked(undoLastBatch).mockResolvedValueOnce({ restored: 1, skipped: 0, conflicts: 0, partial: 0 });
    await (button!.properties!.onclick as (event: unknown) => Promise<void>)({ currentTarget: {} });
    expect(undoLastBatch).toHaveBeenCalledWith(batch);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("omits failed-item action buttons when infos only contain info-level records", () => {
    const buttons = createReportActionButtons(
      [{ itemID: 1, title: "A", ruleID: "r1", level: "info", message: "ok" }],
      [],
    );
    const ids = buttons.map(button => button.properties?.id);
    expect(ids).not.toContain("metaref-report-select-failed");
    expect(ids).not.toContain("metaref-report-retry-failed");
  });

  it("only offers the last saved change and allows retry after either undo fails", async () => {
    const first = { itemID: 1, ruleID: "r1", field: "title", before: "A", after: "B", saved: true };
    const last = { ...first, before: "B", after: "C" };
    const batch = { changes: [first, last] } as import("./runner").BatchResult;
    const details = (change: typeof first) => (createVisualDiffDetails(change, undefined, batch) as any).children[1].children;
    expect(details(first)).toHaveLength(2);
    const fieldButton = details(last)[2];
    const batchButton = createReportActionButtons([], batch.changes, undefined, batch).find(b => b.properties?.id === "metaref-report-undo");
    vi.mocked(revertSingleFieldChange).mockRejectedValueOnce(new Error("Save failed"));
    vi.mocked(undoLastBatch).mockRejectedValueOnce(new Error("Save failed"));
    for (const button of [fieldButton, batchButton]) {
      const target = { disabled: false, textContent: "" };
      await button.properties.onclick({ currentTarget: target });
      expect(target).toEqual({ disabled: false, textContent: "report-undo-retry" });
    }
  });

  it("selects failed items in library and retries metadata update when error/warning infos exist", async () => {
    const selectItems = vi.fn().mockResolvedValue(true);
    const runBatch = vi.fn().mockResolvedValue(undefined);
    const item1 = { id: 11, deleted: false };
    const item2 = { id: 22, deleted: false };
    vi.stubGlobal("Zotero", {
      getActiveZoteroPane: () => ({ selectItems }),
      Items: { get: (id: number) => (id === 11 ? item1 : id === 22 ? item2 : undefined) },
    });
    vi.stubGlobal("addon", {
      data: { alive: true },
      kernel: { ports: { get: (name: string) => (name === "lint-engine" ? { runBatch } : undefined) } },
    });

    const buttons = createReportActionButtons(
      [
        { itemID: 11, title: "A", ruleID: "r1", level: "error", message: "err" },
        { itemID: 22, title: "B", ruleID: "r2", level: "warning", message: "warn" },
        { itemID: 11, title: "A", ruleID: "r3", level: "warning", message: "dup" },
        { itemID: 0, title: "Batch", ruleID: "r4", level: "error", message: "global" },
      ],
      [],
    );

    const selectBtn = buttons.find(button => button.properties?.id === "metaref-report-select-failed");
    const retryBtn = buttons.find(button => button.properties?.id === "metaref-report-retry-failed");
    expect(selectBtn).toBeDefined();
    expect(retryBtn).toBeDefined();

    await (selectBtn!.properties as { onclick: (e: Event) => Promise<void> }).onclick({ currentTarget: { disabled: false } } as unknown as Event);
    expect(selectItems).toHaveBeenCalledWith([11, 22]);

    await (retryBtn!.properties as { onclick: (e: Event) => Promise<void> }).onclick({ currentTarget: { disabled: false } } as unknown as Event);
    expect(runBatch).toHaveBeenCalledWith("tool-update-metadata", [item1, item2], { review: true });
  });
});
