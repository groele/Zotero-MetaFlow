import type { ReviewProposal } from "./review-policy";
import { afterEach, expect, it, vi } from "vitest";
import { automaticSelection } from "./automatic-policy";
import { applyReviewedMetadata } from "./review-apply";

vi.mock("../../utils/locale", () => ({ getString: (key: string) => key }));
vi.mock("../../utils/zotero", () => ({ isFieldValidForItemType: () => true }));
afterEach(() => vi.unstubAllGlobals());

function setup() {
  vi.stubGlobal("Zotero", { ItemTypes: { getID: () => 2 } });
  const original = { itemType: "journalArticle" as const, title: "Test", DOI: "10.1234/work", date: "2025-12-24" };
  const proposal: ReviewProposal = {
    itemID: 1,
    original,
    candidate: { ...original, date: "2026", volume: "12" },
    source: "Crossref",
    identifier: { kind: "DOI", value: original.DOI, source: "item" },
    conflicts: ["date"],
    blocked: false,
    changes: [
      { field: "date", before: original.date, after: "2026" },
      { field: "volume", before: "", after: "12" },
    ],
  };
  const current = { ...original };
  const report = vi.fn();
  const setField = vi.fn();
  const item = { itemType: original.itemType, toJSON: () => current, getCreators: () => [], isEditable: () => true, setField } as unknown as Zotero.Item;
  const decision = automaticSelection(proposal, true).selection!;
  return { current, decision, setField, report, apply: () => applyReviewedMetadata(item, decision, report) };
}

it("records the date source and keeps unrelated writes", () => {
  const test = setup();
  test.apply();
  expect(test.setField.mock.calls).toEqual([["volume", "12"]]);
  expect(test.report).toHaveBeenCalledWith(expect.objectContaining({ code: "metadata-date-preserved", field: "date", source: "Crossref" }));
});

it("does not silently reverse explicit field selection", () => {
  const test = setup();
  test.decision.fields.add("date");
  test.apply();
  expect(test.setField).toHaveBeenCalledWith("date", "2026");
  expect(test.report).not.toHaveBeenCalledWith(expect.objectContaining({ code: "metadata-date-preserved" }));
});

it("rejects stale input before touching any field", () => {
  const test = setup();
  test.current.date = "2025-11-08";
  expect(test.apply).toThrow("review-stale");
  expect(test.setField).not.toHaveBeenCalled();
  expect(test.report).not.toHaveBeenCalled();
});
