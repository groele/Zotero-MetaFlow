import { describe, expect, it, vi } from "vitest";
import { createReportSummaryBar, createVisualDiffDetails, formatDiffValue, formatReportCSV, formatReportMarkdown } from "./report-diff";

const undoMocks = vi.hoisted(() => ({
  revertSingleFieldChange: vi.fn(async () => true),
  canUndoLastBatch: vi.fn(() => true),
  undoLastBatch: vi.fn(async () => ({ restored: 1, skipped: 0 })),
}));

vi.mock("./batch-undo", () => undoMocks);
vi.mock("../../utils/locale", () => ({ getString: (id: string) => id }));

describe("report-diff", () => {
  it("formats empty values, creators, and tags cleanly", () => {
    expect(formatDiffValue("")).toBe("(empty)");
    expect(formatDiffValue([{ firstName: "Ada", lastName: "Lovelace", creatorType: "author" }])).toBe("Lovelace, Ada");
    expect(formatDiffValue([{ tag: "AI" }, { tag: "ML" }])).toBe("AI; ML");
  });

  it("renders visual diff details with revert button for saved fields", async () => {
    const onReverted = vi.fn();
    const el = createVisualDiffDetails(
      { itemID: 12, ruleID: "no-title-trailing-dot", field: "title", before: "old title.", after: "Old title", saved: true, source: "no-title-trailing-dot" },
      onReverted,
    );
    expect(el.tag).toBe("details");
    const box = el.children?.[1] as any;
    expect(box.children).toHaveLength(3);
    const revertBtn = box.children[2];
    const fakeBtn = { disabled: false, textContent: "" };
    await revertBtn.properties.onclick({ currentTarget: fakeBtn } as unknown as Event);
    expect(undoMocks.revertSingleFieldChange).toHaveBeenCalledWith(12, "title");
    expect(onReverted).toHaveBeenCalled();
    expect(fakeBtn.textContent).toBe("report-revert-field-done");
  });

  it("formats readable markdown report", () => {
    const md = formatReportMarkdown(
      [{ itemID: 12, title: "Test Paper", ruleID: "require-doi", level: "warning", message: "Missing DOI" }],
      [{ itemID: 12, ruleID: "rule-a", field: "title", before: "old", after: "New", saved: true, source: "rule-a" }],
      "Checked 1 item",
    );
    expect(md).toContain("# Zotero MetaFlow Report");
    expect(md).toContain("> Checked 1 item");
    expect(md).toContain("- **title** (rule-a) [saved]: `old` -> `New`");
    expect(md).toContain("- **[WARNING]** Test Paper [require-doi]: Missing DOI");
  });

  it("formats RFC 4180 CSV report and builds summary count chips", () => {
    const csv = formatReportCSV(
      [{ itemID: 12, title: "Paper, \"Quoted\"", ruleID: "require-doi", level: "warning", message: "Missing DOI" }],
      [{ itemID: 12, ruleID: "rule-a", field: "title", before: "old, a", after: "New", saved: true, source: "Crossref" }],
    );
    expect(csv.split("\n")[0]).toBe("kind,itemID,title,ruleID,level,field,source,status,before,after,message");
    expect(csv).toContain("\"Paper, \"\"Quoted\"\"\"");
    expect(csv).toContain("\"old, a\"");

    const bar = createReportSummaryBar(
      [
        { itemID: 12, title: "A", ruleID: "r1", level: "warning", message: "w" },
        { itemID: 13, title: "B", ruleID: "r2", level: "error", message: "e" },
      ],
      [{ itemID: 12, ruleID: "r1", field: "title", before: "a", after: "b", saved: true }],
    );
    expect(bar.properties?.id).toBe("metaref-report-summary-bar");
    expect(bar.children).toHaveLength(4);
  });
});
