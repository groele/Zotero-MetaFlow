import type { RuleForAttachment } from "../rule-base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shouldApplyRule } from "./execution";

function makeItem(overrides: Record<string, unknown> = {}): Zotero.Item {
  return {
    id: 1,
    itemType: "attachment",
    deleted: false,
    inTrash: false,
    isEditable: () => true,
    isRegularItem: () => false,
    isAttachment: () => true,
    attachmentContentType: "application/pdf",
    attachmentLinkMode: 0,
    ...overrides,
  } as unknown as Zotero.Item;
}

describe("shouldApplyRule for attachment scope", () => {
  beforeEach(() => {
    vi.stubGlobal("Zotero", { debug: vi.fn() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const baseRule: RuleForAttachment = {
    id: "tool-test-attachment" as ID,
    scope: "attachment",
    apply: () => {},
  };

  it("applies to writable attachments and rejects regular items", () => {
    expect(shouldApplyRule(baseRule, makeItem())).toBe(true);
    expect(shouldApplyRule(baseRule, makeItem({ isAttachment: () => false, isRegularItem: () => true, itemType: "journalArticle" }))).toBe(false);
    expect(shouldApplyRule(baseRule, makeItem({ isEditable: () => false }))).toBe(false);
    expect(shouldApplyRule(baseRule, makeItem({ inTrash: true }))).toBe(false);
  });

  it("filters by targetContentTypes and targetLinkModes", () => {
    const pdfRule: RuleForAttachment = {
      ...baseRule,
      targetContentTypes: ["application/pdf"],
      targetLinkModes: [0, 1],
    };
    expect(shouldApplyRule(pdfRule, makeItem({ attachmentContentType: "application/pdf", attachmentLinkMode: 0 }))).toBe(true);
    expect(shouldApplyRule(pdfRule, makeItem({ attachmentContentType: "text/html", attachmentLinkMode: 0 }))).toBe(false);
    expect(shouldApplyRule(pdfRule, makeItem({ attachmentContentType: "application/pdf", attachmentLinkMode: 2 }))).toBe(false);
  });
});
