import { afterEach, expect, it, vi } from "vitest";
import { createZToolkit } from "./ztoolkit";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("leaves no keyboard hooks on the host after repeated toolkit teardown", () => {
  const plugins = new Set<unknown>();
  const windows = new Set<unknown>();
  const readers = new Map<unknown, string>();
  vi.stubGlobal("__env__", "production");
  vi.stubGlobal("rootURI", "resource://mock/");
  vi.stubGlobal("Services", {
    wm: {
      addListener: (handler: unknown) => windows.add(handler),
      removeListener: (handler: unknown) => windows.delete(handler),
    },
  });
  vi.stubGlobal("Zotero", {
    getMainWindows: () => [],
    Utilities: { randomString: () => "test" },
    Plugins: {
      addObserver: (handler: unknown) => plugins.add(handler),
      removeObserver: (handler: unknown) => plugins.delete(handler),
    },
    Reader: {
      _readers: [],
      registerEventListener: (_type: string, handler: unknown, id: string) => readers.set(handler, id),
      unregisterEventListener: (_type: string, handler: unknown) => readers.delete(handler),
    },
  });

  for (let pass = 0; pass < 3; pass++) {
    const toolkit = createZToolkit();
    toolkit.unregisterAll();
    // Zotero also clears reader hooks that match the disabled plugin ID.
    for (const [handler, id] of readers) {
      if (id === toolkit.basicOptions.api.pluginID)
        readers.delete(handler);
    }
  }
  expect({ plugins: plugins.size, readers: readers.size, windows: windows.size })
    .toEqual({ plugins: 0, readers: 0, windows: 0 });
});
