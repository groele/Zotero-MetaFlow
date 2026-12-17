import { afterEach, describe, expect, it, vi } from "vitest";
import { renderReadOnlyTimelineCard } from "../../services/publication-timeline/pane-card";
import { createQuickActionChips } from "./actions-pane-chips";

vi.mock("../../utils/locale", () => ({
  getString: (key: string) => key,
}));

const prefValues = new Map<string, unknown>();
vi.mock("../../services/preferences/prefs", () => ({
  getPref: (key: string, fallback?: unknown) => (prefValues.has(key) ? prefValues.get(key) : fallback),
}));

vi.mock("../../services/publication-timeline/store", () => ({
  getTimelineEntrySync: () => undefined,
  resolveTimelineView: () => ({}),
  undoManualTimelineOverride: vi.fn(),
  flushTimelineStore: vi.fn(async () => {}),
}));

function makeFakeDoc() {
  const makeNode = (tag: string): any => {
    const attrs = new Map<string, string>();
    const children: any[] = [];
    const listeners = new Map<string, Array<() => void>>();
    const node: any = {
      tagName: tag.toUpperCase(),
      className: "",
      dataset: {} as Record<string, string>,
      textContent: "",
      disabled: false,
      type: "",
      children,
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      append: (...items: any[]) => children.push(...items),
      addEventListener: (ev: string, fn: () => void) => {
        const list = listeners.get(ev) || [];
        list.push(fn);
        listeners.set(ev, list);
      },
      click: () => {
        for (const fn of listeners.get("click") || [])
          fn();
      },
    };
    return node;
  };
  return { createElementNS: (_ns: string, tag: string) => makeNode(tag) } as unknown as Document;
}

describe("sidebar quick-action chips and unextracted timeline prompt card", () => {
  afterEach(() => {
    prefValues.clear();
    vi.unstubAllGlobals();
  });

  it("renders quick-action chips gated by subsystem master switches", () => {
    const doc = makeFakeDoc();
    const item = { id: 1, isRegularItem: () => true } as any;

    const allRow = createQuickActionChips(doc, { item, disabled: false, onFinished: () => {} }) as any;
    expect(allRow).not.toBeNull();
    expect(allRow.children.map((b: any) => b.getAttribute("data-rule-id"))).toEqual([
      "tool-download-supplementary",
      "tool-extract-publication-timeline",
      "tool-audit-attachment-hygiene",
    ]);

    prefValues.set("subsystem.timeline", false);
    const filteredRow = createQuickActionChips(doc, { item, disabled: false, onFinished: () => {} }) as any;
    expect(filteredRow.children.map((b: any) => b.getAttribute("data-rule-id"))).toEqual([
      "tool-download-supplementary",
      "tool-audit-attachment-hygiene",
    ]);

    prefValues.set("subsystem.timeline", true);
    prefValues.set("workflow.actionsPane.chip.hygiene", false);
    const customRow = createQuickActionChips(doc, { item, disabled: false, onFinished: () => {} }) as any;
    expect(customRow.children.map((b: any) => b.getAttribute("data-rule-id"))).toEqual([
      "tool-download-supplementary",
      "tool-extract-publication-timeline",
    ]);

    prefValues.set("workflow.actionsPane.showQuickChips", false);
    expect(createQuickActionChips(doc, { item, disabled: false, onFinished: () => {} })).toBeNull();
  });

  it("renders an on-demand extract prompt card for unextracted journal articles with a DOI or attachment", () => {
    const doc = makeFakeDoc();
    const withDoi = {
      id: 2,
      libraryID: 1,
      key: "ABCD1234",
      itemType: "journalArticle",
      isRegularItem: () => true,
      getField: (f: string) => (f === "DOI" ? "10.1038/s41467-024-47136-4" : ""),
      getAttachments: () => [],
    } as any;
    const card = renderReadOnlyTimelineCard(doc, withDoi) as any;
    expect(card).not.toBeNull();
    expect(card.getAttribute("data-metaflow-timeline-card")).toBe("prompt");

    const bareBook = {
      id: 3,
      libraryID: 1,
      key: "EFGH5678",
      itemType: "book",
      isRegularItem: () => true,
      getField: () => "",
      getAttachments: () => [],
    } as any;
    expect(renderReadOnlyTimelineCard(doc, bareBook)).toBeNull();
  });
});
