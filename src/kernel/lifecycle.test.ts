import type { DomainModule } from "./types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AsyncDisposableStack } from "./disposable";
import { TypedEventBus } from "./event-bus";
import { UnifiedNotifierHub } from "./notifier-hub";
import { PluginKernel } from "./plugin-kernel";
import { UnifiedPrefService } from "./pref-service";

function deferred() {
  let release!: () => void;
  const task = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { task, release };
}

function domain(overrides: Partial<DomainModule> = {}): DomainModule {
  let active = false;
  return {
    id: "workspace-ui",
    start: () => { active = true; },
    stop: () => { active = false; },
    isActive: () => active,
    ...overrides,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("kernel lifecycle boundaries", () => {
  it("shares startup readiness and waits for pending activation before restarting", async () => {
    const kernel = new PluginKernel();
    const entering = deferred();
    const wait = deferred();
    let active = false;
    const stop = vi.fn(() => {
      active = false;
    });
    kernel.registerDomain(domain({
      start: async () => {
        entering.release();
        await wait.task;
        active = true;
      },
      stop,
      isActive: () => active,
    }));
    const first = kernel.start();
    const second = kernel.start();
    await entering.task;
    const closing = kernel.shutdown();
    const reopening = kernel.revive();
    await Promise.resolve();
    await Promise.resolve();
    expect(kernel.isDisposed).toBe(true);
    wait.release();
    await Promise.all([first, second, closing, reopening]);
    expect(first).toBe(second);
    expect(stop).toHaveBeenCalledOnce();
    expect(active).toBe(false);
    await kernel.start();
    expect(active).toBe(true);
    await kernel.shutdown();
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it("rolls back a failed domain before starting dependent bridges, and retries", async () => {
    let active = false;
    let fail = true;
    const onError = vi.fn();
    const kernel = new PluginKernel({ onError });
    kernel.registerDomain(domain({
      start: () => {
        active = true;
        if (fail)
          throw new Error("incomplete setup");
      },
      isActive: () => active,
      stop: () => { active = false; },
    }));
    kernel.registerBridge({ requires: ["workspace-ui"], id: "test", start: vi.fn(), stop: vi.fn() });
    await kernel.start();
    expect(onError).toHaveBeenCalledWith("domain:start:workspace-ui", expect.any(Error));
    expect(active).toBe(false);
    expect(kernel.isBridgeActive("test")).toBe(false);
    fail = false;
    await kernel.syncDomainStates();
    expect(kernel.isBridgeActive("test")).toBe(true);
    await kernel.shutdown();
  });

  it("rolls back fatal host startup errors and allows a clean restart", async () => {
    const host = { getMainWindows: vi.fn().mockImplementationOnce(() => {
      throw new Error("host unavailable");
    }).mockReturnValue([]) };
    vi.stubGlobal("Zotero", host);
    const kernel = new PluginKernel();
    const mod = domain();
    kernel.registerDomain(mod);
    await expect(kernel.start()).rejects.toThrow("host unavailable");
    expect(kernel.isStarted).toBe(false);
    expect(mod.isActive()).toBe(false);
    await kernel.revive();
    await kernel.start();
    expect(mod.isActive()).toBe(true);
    await kernel.shutdown();
  });

  it("orders close then reopen per window, without unloading unmounted domains", async () => {
    const kernel = new PluginKernel();
    const a = {} as Window;
    const b = {} as Window;
    const gate = deferred();
    const order: string[] = [];
    const lateUnload = vi.fn();
    kernel.registerDomain(domain({
      onMainWindowLoad: async (win) => {
        if (win !== a)
          return;
        order.push("attach");
        await gate.task;
      },
      onMainWindowUnload: (win) => {
        if (win === a)
          order.push("detach");
      },
    }));
    kernel.registerDomain(domain({ id: "journal-insights", onMainWindowLoad: vi.fn(), onMainWindowUnload: lateUnload }));
    await kernel.start();
    const loading = kernel.onMainWindowLoad(a);
    const closing = kernel.onMainWindowUnload(a);
    const opening = kernel.onMainWindowLoad(a);
    await kernel.onMainWindowLoad(b);
    expect(order).toEqual(["attach"]);
    gate.release();
    await Promise.all([opening, loading, closing]);
    expect(order).toEqual(["attach", "detach", "attach"]);
    expect(lateUnload).not.toHaveBeenCalled();
    await kernel.shutdown();
    expect(lateUnload).toHaveBeenCalledTimes(2);
  });

  it("lets a window request its own close from the load hook without self-waiting", async () => {
    const kernel = new PluginKernel();
    const win = {} as Window;
    const detach = vi.fn();
    kernel.registerDomain(domain({
      onMainWindowLoad: current => kernel.onMainWindowUnload(current),
      onMainWindowUnload: detach,
    }));
    await kernel.start();
    await kernel.onMainWindowLoad(win);
    await kernel.onMainWindowUnload(win);
    expect(detach).toHaveBeenCalledOnce();
    await kernel.shutdown();
  });

  it("holds shutdown behind a window that is already closing", async () => {
    const kernel = new PluginKernel();
    const win = {} as Window;
    const pending = deferred();
    const entered = deferred();
    const mod = domain({
      onMainWindowLoad: vi.fn(),
      onMainWindowUnload: async () => {
        entered.release();
        await pending.task;
      },
    });
    kernel.registerDomain(mod);
    await kernel.start();
    await kernel.onMainWindowLoad(win);
    const closing = kernel.onMainWindowUnload(win);
    await entered.task;
    const stopping = kernel.shutdown();
    await Promise.resolve();
    expect(mod.isActive()).toBe(true);
    pending.release();
    await Promise.all([closing, stopping]);
    expect(mod.isActive()).toBe(false);
  });
});

describe("observer and disposal generations", () => {
  it("publishes collection membership separately from item ingest", async () => {
    const capture = vi.fn((_observer: { notify: (event: string, type: string, ids: string[]) => void }) => "observer");
    const unregisterObserver = vi.fn();
    vi.stubGlobal("Zotero", { Notifier: { registerObserver: capture, unregisterObserver } });
    const bus = new TypedEventBus();
    const onHostNotify = vi.fn();
    const item = vi.fn();
    const changes: string[] = [];
    bus.on("notifier:event", p => void changes.push(p.type));
    const hub = new UnifiedNotifierHub(bus, { onHostNotify });
    hub.subscribe(["item"], item);
    hub.start();
    const observer = capture.mock.calls[0][0];
    observer.notify("add", "collection-item", ["4-12"]);
    observer.notify("delete", "collection", ["4"]);
    await Promise.resolve();
    expect(changes).toEqual(["collection-item", "collection"]);
    expect(item).not.toHaveBeenCalled();
    expect(onHostNotify).not.toHaveBeenCalled();
    vi.stubGlobal("Zotero", {});
    hub.dispose();
    expect(unregisterObserver).toHaveBeenCalledWith("observer");
  });

  it("joins concurrent shutdown while permitting a direct recursive shutdown hook", async () => {
    const kernel = new PluginKernel();
    kernel.registerDomain(domain({ stop: () => kernel.shutdown() }));
    const cleanup = vi.fn();
    kernel.disposables.add(cleanup);
    kernel.disposables.add(() => kernel.shutdown());
    kernel.disposables.add(() => kernel.disposables.disposeAll());
    await kernel.start();
    const stopping = kernel.shutdown();
    expect(kernel.shutdown()).toBe(stopping);
    await stopping;
    expect(cleanup).toHaveBeenCalledOnce();
    expect(kernel.disposables.size).toBe(0);
  });

  it("isolates late host freezes and logger failures from other cleanup", async () => {
    const kernel = new PluginKernel({
      onError() {
        throw new Error("logger closed");
      },
    });
    const fn = () => "original";
    const normal = { fn };
    const frozen = { fn };
    const patched = () => () => "patched";
    kernel.runtime.patch(normal, "fn", "live", patched);
    kernel.runtime.patch(frozen, "fn", "closed", patched);
    Object.freeze(frozen);
    kernel.bus.on("prefs:changed", vi.fn());
    await kernel.shutdown();
    expect(frozen.fn()).toBe("original");
    expect(normal.fn).toBe(fn);
    expect(kernel.runtime.pendingPatchCount).toBe(0);
    expect(kernel.bus.listenerCount()).toBe(0);
  });

  it("merges simultaneous sync requests and never mounts a half-started domain", async () => {
    let active = false;
    const kernel = new PluginKernel();
    const gate = deferred();
    const entered = deferred();
    const mount = vi.fn();
    kernel.registerDomain(domain({
      isActive: () => active,
      start: async () => {
        active = true;
        entered.release();
        await gate.task;
      },
      onMainWindowLoad: mount,
    }));
    const startup = kernel.start();
    await entered.task;
    const first = kernel.syncDomainStates();
    const second = kernel.syncDomainStates();
    await kernel.onMainWindowLoad({} as Window);
    expect(mount).not.toHaveBeenCalled();
    gate.release();
    await Promise.all([first, second, startup]);
    expect(first).toBe(second);
    expect(mount).toHaveBeenCalledOnce();
    await kernel.shutdown();
  });

  it("reopens an initially empty stack without discarding the next resources", async () => {
    const stack = new AsyncDisposableStack();
    await stack.disposeAll();
    stack.reopen();
    const disposed = vi.fn();
    stack.add(disposed);
    expect(disposed).not.toHaveBeenCalled();
    await stack.disposeAll();
    expect(disposed).toHaveBeenCalledOnce();
  });

  it("does not let stale unsubscribe handles unbind later listeners", () => {
    const bus = new TypedEventBus();
    const old = bus.on("tldr:updated", vi.fn());
    bus.clear();
    const current = vi.fn();
    bus.on("tldr:updated", current);
    old();
    bus.emit("tldr:updated", { itemIDs: [1] });
    expect(current).toHaveBeenCalledOnce();
  });

  it("drops queued and late host notifications from a previous registration", async () => {
    const notify: Array<() => void> = [];
    vi.stubGlobal("Zotero", { Notifier: {
      registerObserver(observer: { notify: (event: string, type: string, ids: number[]) => void }) {
        notify.push(() => observer.notify("modify", "item", [1]));
        return notify.length;
      },
      unregisterObserver: vi.fn(),
    } });
    const onHostNotify = vi.fn();
    const hub = new UnifiedNotifierHub(new TypedEventBus(), { onHostNotify });
    hub.start();
    notify[0]();
    hub.restart();
    notify[0]();
    notify[1]();
    await Promise.resolve();
    expect(onHostNotify).toHaveBeenCalledOnce();
    hub.dispose();
  });

  it("ignores callbacks retained by an old preference adapter even if tokens repeat", () => {
    const callbacks: Array<() => void> = [];
    const replace = () => {
      vi.stubGlobal("Zotero", { Prefs: {
        get: () => true,
        registerObserver(_key: string, callback: () => void) {
          callbacks.push(callback);
          return 1;
        },
        unregisterObserver: vi.fn(),
      } });
    };
    replace();
    const prefs = new UnifiedPrefService();
    const changed = vi.fn();
    prefs.observeKeys(["demo"], changed);
    replace();
    prefs.get("demo");
    callbacks[0]();
    callbacks[1]();
    expect(changed).toHaveBeenCalledOnce();
    prefs.dispose();
  });
});
