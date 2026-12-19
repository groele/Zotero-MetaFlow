import { afterEach, describe, expect, it, vi } from "vitest";
import { preferenceListeners, releasePreferenceListeners } from "../../services/preferences/preference-listeners";
import {
  buildDisabledSubsystemBanner,
  buildOverviewBanner,
  flashSavedFeedback,
  syncBridgeFlowBanners,
} from "./settings-bridgeflow-ui";

function createMiniNode(tag: string, doc: unknown) {
  const attrs = new Map<string, string>();
  const listeners = new Map<string, Set<(e: any) => void>>();
  const classes = new Set<string>();
  const node: any = {
    tagName: tag.toLowerCase(),
    id: "",
    textContent: "",
    hidden: false,
    isConnected: true,
    dataset: {} as Record<string, string>,
    children: [] as any[],
    ownerDocument: doc,
    classList: {
      add: (c: string) => classes.add(c),
      remove: (c: string) => classes.delete(c),
      contains: (c: string) => classes.has(c),
    },
    setAttribute(name: string, value: string) {
      attrs.set(name, value);
      if (name === "id")
        node.id = value;
    },
    getAttribute(name: string) {
      return name === "id" && node.id ? node.id : (attrs.get(name) ?? null);
    },
    append(...children: any[]) {
      node.children.push(...children);
    },
    addEventListener(type: string, fn: (e: any) => void) {
      if (!listeners.has(type))
        listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (e: any) => void) {
      listeners.get(type)?.delete(fn);
    },
    click() {
      for (const fn of listeners.get("click") ?? [])
        fn({ type: "click" });
    },
    querySelectorAll(selector: string) {
      const out: any[] = [];
      const walk = (cur: any) => {
        for (const ch of cur.children) {
          if (selector.startsWith("#") && ch.id === selector.slice(1))
            out.push(ch);
          else if (selector.includes("data-metaref-subsystem") && ch.getAttribute("data-metaref-subsystem"))
            out.push(ch);
          walk(ch);
        }
      };
      walk(node);
      return out;
    },
    querySelector(selector: string) {
      return node.querySelectorAll(selector)[0] ?? null;
    },
  };
  return node;
}

describe("settings-bridgeflow-ui", () => {
  afterEach(() => {
    releasePreferenceListeners();
    vi.unstubAllGlobals();
  });

  it("jumps via overview pills, shows disabled subsystem banner, enables in one click, and flashes saved pill", () => {
    const prefs: Record<string, boolean> = { "subsystem.journals": false };
    const setMock = vi.fn((key: string, val: boolean) => {
      const short = key.replace(/^extensions\.zotero\.metaflow\./, "");
      prefs[short] = val;
    });
    vi.stubGlobal("Zotero", {
      Prefs: {
        get: (key: string) => {
          const short = key.replace(/^extensions\.zotero\.metaflow\./, "");
          return short in prefs ? prefs[short] : true;
        },
        set: setMock,
      },
    });
    vi.stubGlobal("addon", { data: { alive: true, config: { prefsPrefix: "extensions.zotero.metaflow" }, locale: { current: {} } } });

    const doc: any = {
      defaultView: { AbortController },
      createElementNS: (_ns: string, tag: string) => createMiniNode(tag, doc),
    };
    const pane = createMiniNode("div", doc);
    const statusPill = createMiniNode("div", doc);
    statusPill.setAttribute("id", "metaref-prefs-status");
    const listen = preferenceListeners(pane);

    const jumped: string[] = [];
    const overviewBanner = buildOverviewBanner(doc, tab => jumped.push(tab), listen);
    const disabledBanner = buildDisabledSubsystemBanner(doc, listen, () => {
      syncBridgeFlowBanners(pane, "journals");
      flashSavedFeedback(pane);
    });
    pane.append(statusPill, overviewBanner, disabledBanner);

    syncBridgeFlowBanners(pane, "overview");
    expect(overviewBanner.hidden).toBe(false);
    expect(disabledBanner.hidden).toBe(true);

    const pills = pane.querySelectorAll(".metaref-step[data-metaref-subsystem]");
    expect(pills).toHaveLength(6);
    const journalsPill = pills.find((p: any) => p.getAttribute("data-metaref-subsystem") === "journals");
    expect(journalsPill.dataset.subsystemOff).toBe("true");
    journalsPill.click();
    expect(jumped).toEqual(["journals"]);

    syncBridgeFlowBanners(pane, "journals");
    expect(overviewBanner.hidden).toBe(true);
    expect(disabledBanner.hidden).toBe(false);
    expect(disabledBanner.dataset.subsystem).toBe("journals");

    const enableBtn = pane.querySelector("#metaref-enable-subsystem-btn");
    enableBtn.click();
    expect(setMock).toHaveBeenCalledWith("extensions.zotero.metaflow.subsystem.journals", true, true);
    expect(disabledBanner.hidden).toBe(true);
    expect(statusPill.getAttribute("data-l10n-id")).toBe("metaref-settings-status-saved");
    expect(statusPill.classList.contains("is-saved")).toBe(true);
  });

  it("registers only one abort listener on preferenceLifetime across repeated flashSavedFeedback calls", async () => {
    vi.stubGlobal("addon", { data: { alive: true, config: { prefsPrefix: "extensions.zotero.metaflow" }, locale: { current: {} } } });
    const setTimeoutMock = vi.fn(() => 1);
    const clearTimeoutMock = vi.fn();
    const doc: any = {
      defaultView: { AbortController, setTimeout: setTimeoutMock, clearTimeout: clearTimeoutMock },
      createElementNS: (_ns: string, tag: string) => createMiniNode(tag, doc),
    };
    const pane = createMiniNode("div", doc);
    const statusPill = createMiniNode("div", doc);
    statusPill.setAttribute("id", "metaref-prefs-status");
    pane.append(statusPill);

    const { preferenceLifetime } = await import("../../services/preferences/preference-listeners");
    const signal = preferenceLifetime(pane);
    const addListenerSpy = vi.spyOn(signal, "addEventListener");

    flashSavedFeedback(pane);
    flashSavedFeedback(pane);
    flashSavedFeedback(pane);

    expect(addListenerSpy).toHaveBeenCalledTimes(1);
    expect(clearTimeoutMock).toHaveBeenCalledTimes(2);
    addListenerSpy.mockRestore();
  });
});
