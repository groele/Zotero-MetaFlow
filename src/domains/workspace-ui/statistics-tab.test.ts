import { afterEach, describe, expect, it, vi } from "vitest";

const mountMock = vi.fn();

vi.mock("./timeline-dashboard", () => ({
  mountDashboard: (...args: unknown[]) => mountMock(...args),
}));

vi.mock("../../services/publication-timeline/timeline-view", () => ({
  t: (key: string) => key,
}));

const { bindStatisticsTab } = await import("./statistics-tab");

function createStubElement(tag: string) {
  const listeners = new Map<string, Array<() => void>>();
  const children: any[] = [];
  const el: any = {
    localName: tag,
    id: "",
    className: "",
    textContent: "",
    isConnected: true,
    children,
    style: { cssText: "", overflow: "" },
    classList: { contains: () => false },
    setAttribute: vi.fn(),
    getAttribute: () => "",
    append: (...nodes: any[]) => children.push(...nodes),
    replaceChildren: (...nodes: any[]) => {
      children.length = 0;
      children.push(...nodes);
    },
    insertBefore: (node: any) => {
      children.push(node);
      return node;
    },
    remove: vi.fn(() => {
      el.isConnected = false;
    }),
    addEventListener: (event: string, fn: () => void) => {
      const list = listeners.get(event) ?? [];
      list.push(fn);
      listeners.set(event, list);
    },
    dispatch: (event: string) => {
      for (const fn of listeners.get(event) ?? [])
        fn();
    },
  };
  return el;
}

function setupHarness(initialPrefs: Record<string, unknown> = {}) {
  const prefs: Record<string, unknown> = {
    "subsystem.timeline": true,
    "subsystem.authors": true,
    "timeline.showStats": true,
    "timeline.stageAnalysis": true,
    "authors.team.enabled": true,
    ...initialPrefs,
  };
  const prefObservers = new Map<symbol, { key: string; fn: () => void }>();
  const unregisterObserver = vi.fn((id: symbol) => prefObservers.delete(id));
  const busListeners = new Map<string, Array<(payload: any) => void>>();

  vi.stubGlobal("rootURI", "chrome://metaflow/");
  vi.stubGlobal("CSS", { escape: (v: string) => v });
  vi.stubGlobal("Zotero", {
    Libraries: { userLibraryID: 1 },
    Prefs: {
      get: (fullKey: string) => {
        const key = fullKey.replace(/^extensions\.zotero\.metaflow\./, "");
        return prefs[key];
      },
      registerObserver: (fullKey: string, fn: () => void) => {
        const id = Symbol(fullKey);
        prefObservers.set(id, { key: fullKey.replace(/^extensions\.zotero\.metaflow\./, ""), fn });
        return id;
      },
      unregisterObserver,
    },
  });
  vi.stubGlobal("addon", {
    data: { alive: true, config: { prefsPrefix: "extensions.zotero.metaflow" } },
    kernel: {
      bus: {
        on: (event: string, fn: (payload: any) => void) => {
          const list = busListeners.get(event) ?? [];
          list.push(fn);
          busListeners.set(event, list);
          return () => {
            const next = (busListeners.get(event) ?? []).filter(item => item !== fn);
            busListeners.set(event, next);
          };
        },
      },
    },
  });

  const toolbar = createStubElement("toolbar");
  const head = createStubElement("head");
  const createdTabs: Array<{ id: string; container: any; onClose?: () => void }> = [];
  let tabSeq = 0;

  const tabs = {
    add: vi.fn((opts: { onClose?: () => void }) => {
      const container = createStubElement("vbox");
      const tab = { id: `tab-${++tabSeq}`, container, onClose: opts.onClose };
      createdTabs.push(tab);
      return tab;
    }),
    select: vi.fn(),
    close: vi.fn((id: string) => {
      const tab = createdTabs.find(item => item.id === id);
      if (tab) {
        tab.container.isConnected = false;
        tab.onClose?.();
      }
    }),
  };

  const doc: any = {
    head,
    documentElement: head,
    getElementById: (id: string) => (id === "zotero-item-toolbar" ? toolbar : null),
    createElementNS: (_ns: string, tag: string) => createStubElement(tag),
    createXULElement: (tag: string) => createStubElement(tag),
  };

  const win: any = {
    closed: false,
    document: doc,
    Zotero_Tabs: tabs,
    ZoteroPane: {
      getSelectedItems: () => [],
      getSelectedLibraryIDs: () => [1],
      getSelectedCollections: () => [],
    },
    clearTimeout: vi.fn(),
    setTimeout: vi.fn(),
  };

  const notifyPref = (key: string, value: unknown) => {
    prefs[key] = value;
    for (const obs of [...prefObservers.values()]) {
      if (obs.key === key)
        obs.fn();
    }
  };

  const emitOpen = (payload: Record<string, unknown>) => {
    for (const fn of busListeners.get("timeline:open-stats") ?? [])
      fn(payload);
  };

  return { win, toolbar, tabs, createdTabs, prefObservers, unregisterObserver, notifyPref, emitOpen };
}

afterEach(() => {
  mountMock.mockReset();
  vi.unstubAllGlobals();
});

describe("bindStatisticsTab", () => {
  it("captures mountDashboard refresh callback, refreshes on pref changes, and coalesces same-tick updates", async () => {
    const refresh = vi.fn();
    mountMock.mockReturnValue(refresh);
    const { win, notifyPref, emitOpen } = setupHarness();
    const dispose = bindStatisticsTab(win);

    emitOpen({ libraryID: 1, journal: "Nature", tab: "overview" });
    expect(mountMock).toHaveBeenCalledTimes(1);

    notifyPref("timeline.stageAnalysis", false);
    notifyPref("authors.team.enabled", false);
    expect(refresh).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(refresh).toHaveBeenCalledTimes(1);

    notifyPref("subsystem.authors", false);
    await Promise.resolve();
    expect(refresh).toHaveBeenCalledTimes(2);

    dispose();
  });

  it("replaces stale refresh callback on remount and cleans up on tab close or disable", async () => {
    const firstRefresh = vi.fn();
    const secondRefresh = vi.fn();
    mountMock.mockReturnValueOnce(firstRefresh).mockReturnValueOnce(secondRefresh);
    const { win, tabs, createdTabs, prefObservers, unregisterObserver, notifyPref, emitOpen } = setupHarness();
    const dispose = bindStatisticsTab(win);

    emitOpen({ libraryID: 1, journal: "Nature", tab: "overview" });
    emitOpen({ libraryID: 1, journal: "Science", tab: "authors" });
    expect(tabs.select).toHaveBeenCalledWith("tab-1");

    notifyPref("authors.team.enabled", false);
    await Promise.resolve();
    expect(firstRefresh).not.toHaveBeenCalled();
    expect(secondRefresh).toHaveBeenCalledTimes(1);

    // User closes the tab: subsequent preference changes must not invoke refresh
    createdTabs[0].container.isConnected = false;
    createdTabs[0].onClose?.();
    notifyPref("timeline.stageAnalysis", false);
    await Promise.resolve();
    expect(secondRefresh).toHaveBeenCalledTimes(1);

    // Reopen, then disable timeline.showStats: tab closes and refresh is not called
    const thirdRefresh = vi.fn();
    mountMock.mockReturnValueOnce(thirdRefresh);
    emitOpen({ libraryID: 1, journal: "Cell", tab: "overview" });
    notifyPref("timeline.showStats", false);
    await Promise.resolve();
    expect(tabs.close).toHaveBeenCalledWith("tab-2");
    expect(thirdRefresh).not.toHaveBeenCalled();

    const observedCount = prefObservers.size;
    expect(observedCount).toBeGreaterThan(0);
    dispose();
    expect(unregisterObserver).toHaveBeenCalledTimes(observedCount);
    expect(prefObservers.size).toBe(0);
  });
});
