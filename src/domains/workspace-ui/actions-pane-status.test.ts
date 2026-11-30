import { describe, expect, it } from "vitest";
import { interpretSidebarActionResult } from "./actions-pane-status";

const quiet = { cancelled: false, failed: 0, preparationFailed: 0, saved: 0, warnings: 0, records: [] as { level?: "info" | "warning" | "error" }[] };

describe("interpretSidebarActionResult", () => {
  it("treats a missing result as not executed", () => {
    expect(interpretSidebarActionResult(undefined)).toEqual({ level: "error", summaryKey: "failed" });
    expect(interpretSidebarActionResult(null)).toEqual({ level: "error", summaryKey: "failed" });
  });

  it("keeps a cancelled run distinct from a clean pass", () => {
    expect(interpretSidebarActionResult({ ...quiet, cancelled: true })).toEqual({ level: "warning", summaryKey: "cancelled" });
  });

  it("reports failed counters and error records as failure", () => {
    expect(interpretSidebarActionResult({ ...quiet, failed: 1 })).toEqual({ level: "error", summaryKey: "failed" });
    expect(interpretSidebarActionResult({ ...quiet, preparationFailed: 1 })).toEqual({ level: "error", summaryKey: "failed" });
    expect(interpretSidebarActionResult({ ...quiet, records: [{ level: "error" }] })).toEqual({ level: "error", summaryKey: "failed" });
  });

  it("reports saved updates even when warnings are also present", () => {
    expect(interpretSidebarActionResult({ ...quiet, saved: 1 })).toEqual({ level: "success", summaryKey: "saved" });
    expect(interpretSidebarActionResult({ ...quiet, saved: 1, warnings: 2, records: [{ level: "warning" }] })).toEqual({ level: "success", summaryKey: "saved" });
  });

  it("reports a clean pass only when nothing was saved and no errors or warnings remain", () => {
    expect(interpretSidebarActionResult(quiet)).toEqual({ level: "success", summaryKey: "clean" });
  });

  it("reports warnings instead of a clean pass", () => {
    expect(interpretSidebarActionResult({ ...quiet, warnings: 1 })).toEqual({ level: "warning", summaryKey: "warning" });
    expect(interpretSidebarActionResult({ ...quiet, records: [{ level: "warning" }] })).toEqual({ level: "warning", summaryKey: "warning" });
  });
});
