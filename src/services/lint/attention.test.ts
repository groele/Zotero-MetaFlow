import { expect, it } from "vitest";
import { attentionRank, needsAttention } from "./attention";

it("preserves unknown warnings, editorial notices, irreversible changes, and failures", () => {
  const info = { itemID: 1, title: "a", ruleID: "rule", message: "text", level: "info" as const };
  expect(needsAttention({ records: [info] })).toBe(false);
  expect(needsAttention({ cancelled: true })).toBe(true);
  expect(needsAttention({ preparationFailed: 1 })).toBe(true);
  expect(needsAttention({ warnings: 1 })).toBe(true);
  expect(attentionRank({ records: [{ ...info, level: "warning" }] })).toBe(1);
  for (const code of ["metadata-editorial-notice", "attachment-renamed-irreversible", "metadata-auto-conflict"])
    expect(attentionRank({ records: [{ ...info, code }] })).toBe(2);
  expect(needsAttention({ changes: [{ ...info, field: "title", before: "", after: "", saved: false, status: "conflict" }] })).toBe(true);
});
