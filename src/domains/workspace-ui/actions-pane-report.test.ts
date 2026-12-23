import type { BatchResult } from "../../services/lint/runner";
import { afterEach, expect, it, vi } from "vitest";
import { createItemReport, getItemReport } from "./actions-pane-report";

function fixture() {
  return {
    records: [1, 2, 1, 0].map(itemID => ({ itemID, title: "paper", ruleID: "check", message: "test" })),
    changes: [{ itemID: 2, field: "title", before: "a", after: "b", saved: true, ruleID: "test" }],
  } as BatchResult;
}

afterEach(() => vi.unstubAllGlobals());

it("isolates items, excludes global errors and reuses the same index on navigation", () => {
  const batch = fixture();
  expect(getItemReport(batch, 1)?.notes).toHaveLength(2);
  expect(getItemReport(batch, 2)?.changes).toHaveLength(1);
  expect(getItemReport(batch, 0)).toBeUndefined();
  expect(getItemReport(batch, 3)).toBeUndefined();
  expect(getItemReport(batch, 1)).toBe(getItemReport(batch, 1));
});

it("keeps undo states live and never reuses data after a new batch", () => {
  const batch = fixture();
  const row = getItemReport(batch, 2);
  batch.changes[0].status = "reverted";
  expect(row?.changes[0].status).toBe("reverted");
  expect(getItemReport({ ...batch, changes: [], records: [] }, 2)).toBeUndefined();
});

it("hiding the sidebar report leaves the batch intact", () => {
  const batch = fixture();
  vi.stubGlobal("addon", { runner: { lastResult: batch }, kernel: { prefs: { get: () => false } } });
  expect(createItemReport({} as Document, { id: 2 } as Zotero.Item)).toBeUndefined();
  expect(batch.records).toHaveLength(4);
});
