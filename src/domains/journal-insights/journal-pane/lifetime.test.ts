import { afterEach, expect, it, vi } from "vitest";
import { registerJournalPane, unregisterJournalPane } from "./index";

interface Pane {
  onInit: (args: { body: object; doc: object }) => void;
  onDestroy: (args: { body: object }) => void;
}

afterEach(() => {
  unregisterJournalPane();
  vi.unstubAllGlobals();
});

it("cancels summary frames per body and cleans up the document listener on destroy or shutdown", () => {
  let pane!: Pane;
  const stop = vi.fn();
  vi.stubGlobal("rootURI", "resource://fixture/");
  vi.stubGlobal("addon", {
    data: { alive: true, config: { addonID: "fixture" } },
    kernel: { prefs: { observeKeys: () => stop } },
  });
  vi.stubGlobal("Zotero", {
    debug: vi.fn(),
    ItemPaneManager: {
      registerSection(value: Pane) {
        pane = value;
        return "test-pane";
      },
      unregisterSection: vi.fn(),
    },
  });
  const frames = new Map<number, () => void>();
  let serial = 0;
  const doc = {
    getElementById: () => ({}),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    defaultView: {
      requestAnimationFrame(cb: () => void) {
        frames.set(++serial, cb);
        return serial;
      },
      cancelAnimationFrame(id: number) { frames.delete(id); },
    },
  };
  registerJournalPane();
  const a = { ownerDocument: doc, closest: vi.fn() };
  const b = { ownerDocument: doc, closest: vi.fn() };
  pane.onInit({ body: a, doc });
  const interrupted = frames.get(serial)!;
  pane.onInit({ body: b, doc });
  expect(doc.addEventListener).toHaveBeenCalledTimes(1);
  expect(frames.size).toBe(2);
  pane.onDestroy({ body: a });
  expect(frames.size).toBe(1);
  interrupted();
  expect(a.closest).toHaveBeenCalledTimes(1);
  expect(doc.removeEventListener).not.toHaveBeenCalled();
  unregisterJournalPane();
  expect(doc.removeEventListener).toHaveBeenCalledTimes(1);
  expect(frames.size).toBe(0);
  expect(stop).toHaveBeenCalledTimes(1);
});
