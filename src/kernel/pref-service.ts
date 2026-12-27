import type { TypedEventBus } from "./event-bus";
import type { Disposable } from "./types";
import { resolveAddonHost, resolveZoteroHost } from "./host-globals";

export interface HostPrefsAdapter {
  get: (key: string, global?: boolean) => unknown;
  set?: (key: string, value: unknown, global?: boolean) => void;
  clear?: (key: string, global?: boolean) => void;
  registerObserver?: (key: string, handler: () => void, global?: boolean) => symbol | string | number;
  unregisterObserver?: (id: symbol | string | number) => void;
}

export interface UnifiedPrefServiceOptions {
  prefix?: string | (() => string);
  defaults?: Record<string, unknown>;
  bus?: TypedEventBus;
  adapter?: HostPrefsAdapter;
}

type ObserverToken = symbol | string | number;

const UNSET_PREF = Symbol("unset-pref");

function resolveHostAdapter(): HostPrefsAdapter | null {
  const host = resolveZoteroHost()?.Prefs;
  return host && typeof host.get === "function" ? host : null;
}

export class UnifiedPrefService {
  private readonly cache = new Map<string, unknown>();
  private readonly hostObserverByKey = new Map<string, { token?: ObserverToken }>();
  private readonly keyListeners = new Map<string, Set<(value: unknown) => void>>();
  private readonly subscriptions = new Set<Disposable>();
  private readonly prefixOption?: string | (() => string);
  private readonly defaults: Record<string, unknown>;
  private readonly bus?: TypedEventBus;
  private readonly adapterOverride?: HostPrefsAdapter;
  private boundAdapter: HostPrefsAdapter | null = null;
  private writingKey: string | null = null;

  constructor(options: UnifiedPrefServiceOptions = {}) {
    this.prefixOption = options.prefix;
    this.defaults = options.defaults ?? {};
    this.bus = options.bus;
    this.adapterOverride = options.adapter;
  }

  private resolveBoundAdapter(): HostPrefsAdapter | null {
    const nextAdapter = this.adapterOverride ?? resolveHostAdapter();
    if (nextAdapter !== this.boundAdapter) {
      this.disconnect();
      this.boundAdapter = nextAdapter;
      for (const key of this.keyListeners.keys())
        this.ensureHostObserver(key, nextAdapter);
    }
    return nextAdapter;
  }

  private unregister(adapter: HostPrefsAdapter | null, token?: ObserverToken) {
    if (token === undefined)
      return;
    try {
      adapter?.unregisterObserver?.(token);
    }
    catch {
      // Callbacks have already lost their registration identity.
    }
  }

  private disconnect() {
    const previous = [...this.hostObserverByKey.values()];
    this.hostObserverByKey.clear();
    this.cache.clear();
    for (const binding of previous)
      this.unregister(this.boundAdapter, binding.token);
  }

  private resolvePrefix(): string {
    if (typeof this.prefixOption === "function")
      return this.prefixOption();
    if (typeof this.prefixOption === "string")
      return this.prefixOption;
    return resolveAddonHost()?.data?.config?.prefsPrefix || "extensions.zotero.metaflow";
  }

  fullKey(key: string): string {
    const raw = this.resolvePrefix();
    if (!raw)
      return key;
    const normalized = raw.endsWith(".") ? raw : `${raw}.`;
    return `${normalized}${key}`;
  }

  private ensureHostObserver(key: string, adapter: HostPrefsAdapter | null): void {
    if (this.hostObserverByKey.has(key) || !adapter?.registerObserver)
      return;
    const binding: { token?: ObserverToken } = {};
    this.hostObserverByKey.set(key, binding);
    try {
      const token = adapter.registerObserver(
        this.fullKey(key),
        () => {
          if (this.hostObserverByKey.get(key) !== binding)
            return;
          this.cache.delete(key);
          const listeners = this.keyListeners.get(key);
          const emitBus = Boolean(this.bus && this.writingKey !== key);
          if ((listeners && listeners.size > 0) || emitBus) {
            const next = this.get(key);
            if (this.hostObserverByKey.get(key) !== binding)
              return;
            if (emitBus)
              this.bus?.emit("prefs:changed", { key, value: next });
            if (listeners) {
              for (const fn of [...listeners]) {
                if (!listeners.has(fn) || this.hostObserverByKey.get(key) !== binding)
                  continue;
                try {
                  fn(next);
                }
                catch {
                  // isolate subscriber failures
                }
              }
            }
          }
        },
        true,
      );
      if (this.hostObserverByKey.get(key) === binding)
        binding.token = token;
      else
        this.unregister(adapter, token);
    }
    catch {
      if (this.hostObserverByKey.get(key) === binding)
        this.hostObserverByKey.delete(key);
    }
  }

  private releaseKeyObserverIfEmpty(key: string, adapter: HostPrefsAdapter | null): void {
    const set = this.keyListeners.get(key);
    if (set && set.size > 0)
      return;
    this.keyListeners.delete(key);
    const binding = this.hostObserverByKey.get(key);
    this.hostObserverByKey.delete(key);
    this.unregister(adapter, binding?.token);
    this.cache.delete(key);
  }

  observeKeys(
    keys: readonly string[],
    onChange: (key: string, value: unknown) => void,
    signal?: AbortSignal,
  ): Disposable {
    if (signal?.aborted)
      return () => {};
    const adapter = this.resolveBoundAdapter();
    const entries: Array<[string, (value: unknown) => void]> = [];
    for (const key of new Set(keys)) {
      const fn = (value: unknown) => onChange(key, value);
      let set = this.keyListeners.get(key);
      if (!set) {
        set = new Set();
        this.keyListeners.set(key, set);
      }
      set.add(fn);
      entries.push([key, fn]);
      this.ensureHostObserver(key, adapter);
    }

    let active = true;
    const cleanup = () => {
      if (!active)
        return;
      active = false;
      this.subscriptions.delete(cleanup);
      signal?.removeEventListener("abort", cleanup);
      const currentAdapter = this.boundAdapter;
      for (const [key, fn] of entries) {
        const set = this.keyListeners.get(key);
        set?.delete(fn);
        this.releaseKeyObserverIfEmpty(key, currentAdapter);
      }
    };

    this.subscriptions.add(cleanup);
    if (signal?.aborted)
      cleanup();
    else
      signal?.addEventListener("abort", cleanup, { once: true });

    return cleanup;
  }

  get<T = unknown>(key: string, fallback?: T): T {
    const adapter = this.resolveBoundAdapter();
    const observed = this.hostObserverByKey.has(key);
    if (observed && this.cache.has(key)) {
      const cached = this.cache.get(key);
      const raw = cached === UNSET_PREF ? undefined : cached;
      return (raw !== undefined ? raw : fallback !== undefined ? fallback : this.defaults[key]) as T;
    }

    let raw: unknown;
    try {
      raw = adapter?.get(this.fullKey(key), true);
    }
    catch {
      raw = undefined;
    }

    if (observed)
      this.cache.set(key, raw === undefined ? UNSET_PREF : raw);
    return (raw !== undefined ? raw : fallback !== undefined ? fallback : this.defaults[key]) as T;
  }

  set(key: string, value: unknown): void {
    const adapter = this.resolveBoundAdapter();
    const hadCache = this.cache.has(key);
    const prevCache = this.cache.get(key);
    if (this.hostObserverByKey.has(key))
      this.cache.set(key, value === undefined ? UNSET_PREF : value);
    const prevWriting = this.writingKey;
    this.writingKey = key;
    let persisted = true;
    try {
      adapter?.set?.(this.fullKey(key), value, true);
    }
    catch {
      persisted = false;
      if (hadCache)
        this.cache.set(key, prevCache);
      else
        this.cache.delete(key);
    }
    finally {
      this.writingKey = prevWriting;
    }
    if (persisted)
      this.bus?.emit("prefs:changed", { key, value });
  }

  clear(key: string): void {
    const adapter = this.resolveBoundAdapter();
    this.cache.delete(key);
    const prevWriting = this.writingKey;
    this.writingKey = key;
    try {
      adapter?.clear?.(this.fullKey(key), true);
    }
    catch {
      // ignore host clear error
    }
    finally {
      this.writingKey = prevWriting;
    }
    const next = this.get(key);
    this.bus?.emit("prefs:changed", { key, value: next });
  }

  invalidate(key?: string): void {
    if (key !== undefined)
      this.cache.delete(key);
    else
      this.cache.clear();
  }

  dispose(): void {
    this.disconnect();
    for (const cleanup of this.subscriptions)
      cleanup();
    this.keyListeners.clear();
    this.boundAdapter = null;
  }
}

const fallbackHostPrefService = new UnifiedPrefService({
  prefix: () => resolveAddonHost()?.data?.config?.prefsPrefix || "extensions.zotero.metaflow",
});

export function observeHostPrefs(
  keys: readonly string[],
  onChange: (key: string, value: unknown) => void,
  signal?: AbortSignal,
): Disposable {
  const kernelPrefs = resolveAddonHost()?.kernel?.prefs;
  if (kernelPrefs && typeof kernelPrefs.observeKeys === "function")
    return kernelPrefs.observeKeys(keys, onChange, signal);
  return fallbackHostPrefService.observeKeys(keys, onChange, signal);
}
