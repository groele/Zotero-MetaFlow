import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearExpandedDefects,
  createActionsDrawerElements,
  isDefectsExpanded,
  resolvePostActionStatus,
  setDefectsExpanded,
} from "./actions-pane-drawer";

vi.mock("../../utils/locale", () => ({
  getString: (id: string) => id,
}));

function createFakeDom() {
  class FakeEl {
    tagName: string;
    type = "";
    className = "";
    disabled = false;
    textContent = "";
    dataset: Record<string, string> = {};
    children: FakeEl[] = [];
    attributes = new Map<string, string>();
    listeners = new Map<string, Array<(e: any) => void>>();
    constructor(tag: string) {
      this.tagName = tag.toUpperCase();
    }

    setAttribute(k: string, v: string) {
      this.attributes.set(k, v);
    }

    append(...nodes: FakeEl[]) {
      this.children.push(...nodes);
    }

    addEventListener(type: string, fn: (e: any) => void) {
      const list = this.listeners.get(type) ?? [];
      list.push(fn);
      this.listeners.set(type, list);
    }

    click() {
      for (const fn of this.listeners.get("click") ?? [])
        fn({ stopPropagation: vi.fn() });
    }
  }
  return {
    createElementNS: (_ns: string, tag: string) => new FakeEl(tag),
  } as unknown as Document;
}

describe("actions-pane-drawer", () => {
  afterEach(() => {
    clearExpandedDefects();
    vi.unstubAllGlobals();
  });

  it("prevents partial saves with unresolved warnings/errors from showing green saved status and auto-expands drawer", () => {
    vi.stubGlobal("Zotero", {});
    vi.stubGlobal("addon", {
      data: { alive: true, config: { addonID: "metaflow@groele", prefsPrefix: "extensions.zotero.metaflow" } },
      kernel: {
        ports: {
          get: (id: string) => id === "lint-engine"
            ? {
                inspectDefects: () => [
                  { code: "missing-doi", level: "warning", message: "Missing DOI", fixable: true, fixAction: "update" },
                ],
              }
            : undefined,
        },
      },
    });
    const item = { id: 42, isRegularItem: () => true, isEditable: () => true, deleted: false } as unknown as Zotero.Item;
    const partial = resolvePostActionStatus(
      "check",
      { level: "success", summaryKey: "saved" },
      item,
      "Saved",
    );
    expect(partial.level).toBe("warning");
    expect(partial.recommendedAction).toBe("update");
    expect(partial.defects).toHaveLength(1);
    expect(isDefectsExpanded(42)).toBe(true);
  });

  it("does not mask suggestion-level missing fields as clean after check", () => {
    vi.stubGlobal("Zotero", {});
    vi.stubGlobal("addon", {
      data: { alive: true, config: { addonID: "metaflow@groele", prefsPrefix: "extensions.zotero.metaflow" } },
      kernel: {
        ports: {
          get: (id: string) => id === "lint-engine"
            ? {
                inspectDefects: () => [
                  { code: "missing-pagination", level: "suggestion", message: "Missing pagination", fixable: true, fixAction: "update" },
                ],
              }
            : undefined,
        },
      },
    });
    const item = { id: 43, isRegularItem: () => true, isEditable: () => true, deleted: false } as unknown as Zotero.Item;
    const post = resolvePostActionStatus(
      "check",
      { level: "success", summaryKey: "clean" },
      item,
      "No changes needed",
    );
    expect(post.level).toBe("warning");
    expect(post.recommendedAction).toBe("update");
    expect(post.defects).toHaveLength(1);
    expect(isDefectsExpanded(43)).toBe(false);
  });

  it("renders defect drawer rows with one-click fix buttons and inline undo pill", async () => {
    const item = { id: 77 } as unknown as Zotero.Item;
    vi.stubGlobal("addon", {
      runner: {
        lastResult: {
          changes: [{ itemID: 77, field: "title", before: "old", after: "New", saved: true }],
        },
      },
    });
    setDefectsExpanded(77, true);
    const doc = createFakeDom();
    const onFixAction = vi.fn();
    const onToggleDrawer = vi.fn(async () => {});
    const onUndoDone = vi.fn(async () => {});

    const els = createActionsDrawerElements(doc, {
      item,
      defects: [{ code: "missing-doi", level: "error", message: "Missing DOI", fixable: true, fixAction: "update" }],
      disabled: false,
      onFixAction,
      onToggleDrawer,
      onUndoDone,
    });
    expect(els).toHaveLength(4);
    const toggle = els[0] as any;
    expect(toggle.className).toBe("metaref-defects-toggle");
    const drawer = els[1] as any;
    expect(drawer.className).toBe("metaref-defects-drawer");
    const fixBtn = drawer.children[0].children[2];
    fixBtn.click();
    expect(onFixAction).toHaveBeenCalledWith("update");

    expect(els[2].className).toBe("metaref-item-report");
    const undoBar = els[3] as any;
    expect(undoBar.children[0].className).toBe("metaref-undo-pill");
    expect(undoBar.children[0].textContent).toContain("(1)");
  });

  it("restores undo button state and calls onUndoEnd when undoLastBatch rejects", async () => {
    const batchUndo = await import("../../services/lint/batch-undo");
    const spy = vi.spyOn(batchUndo, "undoLastBatch").mockRejectedValueOnce(new Error("undo failed"));
    const item = { id: 88 } as unknown as Zotero.Item;
    vi.stubGlobal("Zotero", { debug: vi.fn() });
    vi.stubGlobal("addon", {
      runner: {
        lastResult: {
          changes: [{ itemID: 88, field: "title", before: "old", after: "New", saved: true }],
        },
      },
    });
    const doc = createFakeDom();
    const onUndoDone = vi.fn(async () => {});
    const onUndoEnd = vi.fn();
    const onUndoStart = vi.fn(() => true);

    const els = createActionsDrawerElements(doc, {
      item,
      defects: [],
      disabled: false,
      onFixAction: vi.fn(),
      onToggleDrawer: vi.fn(async () => {}),
      onUndoStart,
      onUndoDone,
      onUndoEnd,
    });
    const undoBtn = (els.find(el => el.className === "metaref-undo-bar") as any).children[0];
    undoBtn.click();
    await vi.waitFor(() => expect(onUndoEnd).toHaveBeenCalledTimes(1));
    expect(onUndoStart).toHaveBeenCalledTimes(1);
    expect(onUndoDone).not.toHaveBeenCalled();
    expect(undoBtn.disabled).toBe(false);
    spy.mockRestore();
  });
});
