import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const source = readFileSync("addon/bootstrap.js", "utf8").replaceAll("__addonInstance__", "MetaRef");

function harness() {
  let release!: () => void;
  const pending = new Promise<void>(resolve => release = resolve);
  const host: { MetaRef?: { data: { alive: boolean }; hooks: { onStartup: () => void; onShutdown: () => unknown } } } = {};
  const old = {
    data: { alive: true },
    hooks: {
      onStartup: vi.fn(),
      onShutdown: vi.fn(async () => {
        old.data.alive = false;
        await pending;
        delete host.MetaRef;
      }),
    },
  };
  const next = {
    data: { alive: true },
    hooks: { onStartup: vi.fn(), onShutdown: vi.fn() },
  };
  host.MetaRef = old;
  const contexts: { addon?: unknown }[] = [];
  const load = vi.fn((uri: string, ctx: { addon?: unknown }) => {
    if (uri.endsWith("prefs.js"))
      return;
    // The production entry creates an instance only when the host slot is empty.
    host.MetaRef ??= next;
    ctx.addon = host.MetaRef;
    contexts.push(ctx);
  });
  const bootstrap = runInNewContext(`${source}\n({ startup, shutdown })`, {
    APP_SHUTDOWN: 2,
    Zotero: host,
    Services: {
      prefs: { getDefaultBranch: () => ({}) },
      scriptloader: { loadSubScript: load },
    },
  });
  const params = { rootURI: "resource://mock/" };
  return {
    start: () => bootstrap.startup(params, 3),
    stop: () => bootstrap.shutdown(params, 4),
    release,
    load,
    contexts,
    host,
    old,
    next,
  };
}

describe("bootstrap in a reused Zotero sandbox", () => {
  it("unlinks the script context after cleanup without detaching the next instance", async () => {
    const h = harness();
    await h.start();
    const closing = h.stop();
    expect(h.contexts[0].addon).toBe(h.old);
    const reopening = h.start();
    h.release();
    await Promise.all([closing, reopening]);
    expect(h.contexts[0]).not.toHaveProperty("addon");
    expect(h.contexts[1].addon).toBe(h.next);
  });

  it("keeps a cancelled startup's bindings until the delayed hook has finished", async () => {
    const h = harness();
    let resume!: () => void;
    h.old.hooks.onStartup.mockImplementation(() => new Promise<void>((resolve) => {
      resume = resolve;
    }));
    const first = h.start();
    const closing = h.stop();
    h.release();
    await closing;
    await h.start();
    expect(h.contexts[0].addon).toBe(h.old);
    resume();
    await first;
    expect(h.contexts[0]).not.toHaveProperty("addon");
    expect(h.contexts[1].addon).toBe(h.next);
  });

  it("releases a failed startup's context", async () => {
    const h = harness();
    h.old.hooks.onStartup.mockRejectedValue(new Error("startup failed"));
    await expect(h.start()).rejects.toThrow("startup failed");
    expect(h.contexts[0]).not.toHaveProperty("addon");
  });

  it("waits for shutdown before loading a new runtime when re-enabled immediately", async () => {
    const h = harness();
    const closing = h.stop();
    const opening = h.start();
    expect(h.load).not.toHaveBeenCalled();
    h.release();
    await Promise.all([closing, opening]);
    expect(h.old.hooks.onStartup).not.toHaveBeenCalled();
    expect(h.host.MetaRef).toBe(h.next);
    expect(h.next.hooks.onStartup).toHaveBeenCalledOnce();
  });

  it("drops a superseded enable and does not run a second cleanup", async () => {
    const h = harness();
    const operations = [h.stop(), h.start(), h.stop()];
    h.release();
    await Promise.all(operations);
    expect(h.old.hooks.onShutdown).toHaveBeenCalledOnce();
    expect(h.host.MetaRef).toBeUndefined();
    expect(h.load).not.toHaveBeenCalled();
    await h.start();
    expect(h.next.hooks.onStartup).toHaveBeenCalledOnce();
  });
});
