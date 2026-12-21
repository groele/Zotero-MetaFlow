import { afterEach, expect, it, vi } from "vitest";
import { releasePreferenceListeners } from "../../services/preferences/preference-listeners";
import { setupDependencies } from "./settings-dependencies";

afterEach(() => {
  releasePreferenceListeners();
  vi.unstubAllGlobals();
});

it("reads changed preferences before the native checkbox binding has caught up and unregisters on release", async () => {
  vi.stubGlobal("queueMicrotask", undefined);
  const callbacks = new Map<symbol, () => void>();
  let enabled = true;
  const unregisterObserver = vi.fn((id: symbol) => callbacks.delete(id));
  vi.stubGlobal("addon", { data: { alive: true, config: { prefsPrefix: "test" } } });
  vi.stubGlobal("Zotero", { Prefs: {
    get: (name: string) => name.endsWith(".lint.onAdded") ? enabled : true,
    registerObserver: (_name: string, callback: () => void) => {
      const id = Symbol("preference");
      callbacks.set(id, callback);
      return id;
    },
    unregisterObserver,
  } });
  const control = (name: string) => Object.assign(new EventTarget(), {
    localName: "input",
    type: "checkbox",
    checked: true,
    disabled: false,
    getAttribute: () => `test.${name}`,
    closest: () => ({ classList: { toggle: vi.fn() } }),
  });
  const auto = control("lint.onAdded");
  const child = control("metadata.autoUpdateOnAdded");
  const pane = Object.assign(new EventTarget(), {
    isConnected: true,
    ownerDocument: { defaultView: { AbortController, Event } },
    querySelectorAll: (selector: string) => selector === "[preference]" ? [auto, child] : [],
  }) as unknown as Element;
  setupDependencies(pane);
  expect(child.disabled).toBe(false);
  enabled = false;
  for (const callback of callbacks.values())
    callback();
  expect(auto.checked).toBe(true);
  await Promise.resolve();
  expect(auto.checked).toBe(false);
  expect(child.disabled).toBe(true);
  const count = callbacks.size;
  releasePreferenceListeners();
  expect(unregisterObserver).toHaveBeenCalledTimes(count);
  expect(callbacks.size).toBe(0);
});

it("disables dependent overview import steps, cards, and marks tabs when a subsystem is turned off", async () => {
  vi.stubGlobal("queueMicrotask", undefined);
  const callbacks = new Map<symbol, () => void>();
  const prefs: Record<string, boolean> = {
    "lint.onAdded": true,
    "subsystem.enrichment": true,
    "subsystem.journals": true,
    "metadata.autoUpdateOnAdded": false,
    "easyscholar.autoUpdateOnAdded": false,
  };
  vi.stubGlobal("addon", { data: { alive: true, config: { prefsPrefix: "test" } } });
  vi.stubGlobal("Zotero", { Prefs: {
    get: (name: string) => {
      const matched = Object.keys(prefs).find(k => name.endsWith(`.${k}`));
      return matched ? prefs[matched] : true;
    },
    registerObserver: (_name: string, callback: () => void) => {
      const id = Symbol("preference");
      callbacks.set(id, callback);
      return id;
    },
    unregisterObserver: vi.fn((id: symbol) => callbacks.delete(id)),
  } });
  const control = (name: string) => Object.assign(new EventTarget(), {
    localName: "input",
    type: "checkbox",
    checked: prefs[name] ?? true,
    disabled: false,
    getAttribute: () => `test.${name}`,
    closest: () => ({ classList: { toggle: vi.fn() } }),
  });
  const auto = control("lint.onAdded");
  const subEnrich = control("subsystem.enrichment");
  const autoEnrich = control("metadata.autoUpdateOnAdded");
  const autoJournal = control("easyscholar.autoUpdateOnAdded");
  const onlineBody = { parentElement: { dataset: { task: "online" } }, inert: false, dataset: {} as Record<string, string> };
  const onlineTab = { getAttribute: () => "online", dataset: {} as Record<string, string> };
  const journalsTab = { getAttribute: () => "journals", dataset: {} as Record<string, string> };
  const pane = Object.assign(new EventTarget(), {
    isConnected: true,
    ownerDocument: { defaultView: { AbortController, Event } },
    querySelectorAll: (selector: string) => {
      if (selector === "[preference]")
        return [auto, subEnrich, autoEnrich, autoJournal];
      if (selector.includes("details[data-task]"))
        return [onlineBody];
      if (selector === "[data-metaref-tab]")
        return [onlineTab, journalsTab];
      return [];
    },
  }) as unknown as Element;

  setupDependencies(pane);
  expect(autoEnrich.disabled).toBe(false);
  expect(autoJournal.disabled).toBe(false);
  expect(onlineBody.inert).toBe(false);
  expect(onlineTab.dataset.subsystemOff).toBe("false");

  prefs["subsystem.enrichment"] = false;
  for (const callback of callbacks.values())
    callback();
  await Promise.resolve();
  expect(autoEnrich.disabled).toBe(true);
  expect(autoJournal.disabled).toBe(false);
  expect(onlineBody.inert).toBe(true);
  expect(onlineBody.dataset.disabled).toBe("true");
  expect(onlineTab.dataset.subsystemOff).toBe("true");
  expect(journalsTab.dataset.subsystemOff).toBe("false");

  prefs["subsystem.enrichment"] = true;
  for (const callback of callbacks.values())
    callback();
  await Promise.resolve();
  expect(autoEnrich.disabled).toBe(false);
  expect(onlineBody.inert).toBe(false);
  expect(onlineTab.dataset.subsystemOff).toBe("false");
});

it("syncs timeline.stageAnalysis and authors.team.enabled master-slave dependencies", async () => {
  vi.stubGlobal("queueMicrotask", undefined);
  const callbacks = new Map<symbol, () => void>();
  const prefs: Record<string, boolean> = {
    "subsystem.timeline": true,
    "subsystem.authors": true,
    "timeline.showStats": true,
    "timeline.stageAnalysis": true,
    "authors.team.enabled": true,
  };
  vi.stubGlobal("addon", { data: { alive: true, config: { prefsPrefix: "test" } } });
  vi.stubGlobal("Zotero", { Prefs: {
    get: (name: string) => {
      const matched = Object.keys(prefs).find(k => name.endsWith(`.${k}`));
      return matched ? prefs[matched] : true;
    },
    registerObserver: (_name: string, callback: () => void) => {
      const id = Symbol("preference");
      callbacks.set(id, callback);
      return id;
    },
    unregisterObserver: vi.fn((id: symbol) => callbacks.delete(id)),
  } });
  const control = (name: string) => Object.assign(new EventTarget(), {
    localName: "input",
    type: "checkbox",
    checked: prefs[name] ?? true,
    disabled: false,
    getAttribute: () => `test.${name}`,
    closest: () => ({ classList: { toggle: vi.fn() } }),
  });
  const showStats = control("timeline.showStats");
  const stageAnalysis = control("timeline.stageAnalysis");
  const authorsTeam = control("authors.team.enabled");
  const authorsBody = { parentElement: { dataset: { task: "authors" } }, inert: false, dataset: {} as Record<string, string> };
  const authorsTab = { getAttribute: () => "authors", dataset: {} as Record<string, string> };
  const pane = Object.assign(new EventTarget(), {
    isConnected: true,
    ownerDocument: { defaultView: { AbortController, Event } },
    querySelectorAll: (selector: string) => {
      if (selector === "[preference]")
        return [showStats, stageAnalysis, authorsTeam];
      if (selector.includes("details[data-task]"))
        return [authorsBody];
      if (selector === "[data-metaref-tab]")
        return [authorsTab];
      return [];
    },
  }) as unknown as Element;

  const notifyAll = async () => {
    for (const callback of callbacks.values())
      callback();
    await Promise.resolve();
  };

  setupDependencies(pane);
  expect(stageAnalysis.disabled).toBe(false);
  expect(authorsTeam.disabled).toBe(false);
  expect(authorsBody.inert).toBe(false);
  expect(authorsTab.dataset.subsystemOff).toBe("false");

  prefs["timeline.showStats"] = false;
  await notifyAll();
  expect(stageAnalysis.disabled).toBe(true);
  expect(authorsTeam.disabled).toBe(true);

  prefs["timeline.showStats"] = true;
  prefs["subsystem.authors"] = false;
  await notifyAll();
  expect(stageAnalysis.disabled).toBe(false);
  expect(authorsTeam.disabled).toBe(true);
  expect(authorsBody.inert).toBe(true);
  expect(authorsTab.dataset.subsystemOff).toBe("true");

  prefs["subsystem.authors"] = true;
  prefs["subsystem.timeline"] = false;
  await notifyAll();
  expect(stageAnalysis.disabled).toBe(true);
  expect(authorsTeam.disabled).toBe(true);
  expect(authorsBody.inert).toBe(false);
  expect(authorsTab.dataset.subsystemOff).toBe("false");

  prefs["subsystem.timeline"] = true;
  await notifyAll();
  expect(stageAnalysis.disabled).toBe(false);
  expect(authorsTeam.disabled).toBe(false);
});
