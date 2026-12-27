import type { HostPrefsAdapter } from "./pref-service";
import type { AsyncDisposable, BridgeModule, DomainId, DomainModule, NotifierEventPayload, PluginInfo } from "./types";
import { CommandRegistry } from "./command-registry";
import { AsyncDisposableStack } from "./disposable";
import { DomainPortRegistry } from "./domain-ports";
import { TypedEventBus } from "./event-bus";
import { resolveZoteroHost } from "./host-globals";
import { NativeRuntime } from "./native-runtime";
import { UnifiedNotifierHub } from "./notifier-hub";
import { UnifiedPrefService } from "./pref-service";
import { WindowSessions } from "./window-sessions";

export interface PluginKernelOptions {
  prefPrefix?: string | (() => string);
  prefDefaults?: Record<string, unknown>;
  prefAdapter?: HostPrefsAdapter;
  onHostNotify?: (payload: NotifierEventPayload) => void | Promise<void>;
  onError?: (scope: string, error: unknown) => void;
}

export class PluginKernel {
  public info: PluginInfo = { id: "metaflow@groele", version: "", rootURI: "" };
  public readonly bus: TypedEventBus;
  public readonly commands: CommandRegistry;
  public readonly ports = new DomainPortRegistry();
  public readonly prefs: UnifiedPrefService;
  public readonly runtime = new NativeRuntime();
  public readonly notifier: UnifiedNotifierHub;
  public readonly disposables = new AsyncDisposableStack(action => this.invoke(action));

  private readonly onError?: (scope: string, error: unknown) => void;
  private readonly domains = new Map<DomainId, DomainModule>();
  private readonly bridges: BridgeModule[] = [];
  private readonly activeBridges = new Set<BridgeModule>();
  private readonly windows = new WindowSessions(
    () => !this.disposed,
    action => this.invoke(action),
    (scope, error) => this.reportError(scope, error),
  );

  private invoking = false;
  private startup: Promise<void> | null = null;
  private initialized = false;
  private started = false;
  private disposed = false;
  private generation = 0;
  private syncQueue: Promise<void> = Promise.resolve();
  private scheduledSync?: Promise<void>;
  private shutdownPromise: Promise<void> | null = null;

  constructor(options: PluginKernelOptions = {}) {
    this.onError = options.onError;
    this.bus = new TypedEventBus((event, error) => this.reportError(`bus:${event}`, error));
    this.commands = new CommandRegistry((id, error) => this.reportError(`command:${id}`, error));
    this.prefs = new UnifiedPrefService({
      prefix: options.prefPrefix,
      defaults: options.prefDefaults,
      bus: this.bus,
      adapter: options.prefAdapter,
    });
    this.notifier = new UnifiedNotifierHub(this.bus, {
      isAlive: () => !this.disposed,
      onHostNotify: options.onHostNotify,
      onError: error => this.reportError("notifier", error),
    });
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  get isStarted(): boolean {
    return this.started;
  }

  private reportError(scope: string, error: unknown): void {
    try {
      this.onError?.(scope, error);
    }
    catch {
      // A deactivated host logger cannot prevent the remaining cleanup.
    }
  }

  // A hook returning shutdown() must not wait on its own completion.
  private invoke(action: AsyncDisposable) {
    const previous = this.invoking;
    this.invoking = true;
    try {
      return action();
    }
    finally {
      this.invoking = previous;
    }
  }

  init(info: PluginInfo): void {
    if (this.initialized || this.disposed)
      return;
    this.info = { ...info };
    this.initialized = true;
  }

  async revive(): Promise<void> {
    if (this.invoking)
      return;
    if (this.shutdownPromise)
      await this.shutdownPromise;
    if (!this.disposed)
      return;
    this.disposed = false;
    this.disposables.reopen();
  }

  registerDomain(domain: DomainModule): void {
    this.domains.set(domain.id, domain);
  }

  registerBridge(bridge: BridgeModule): void {
    this.bridges.push(bridge);
  }

  isBridgeActive(id: string): boolean {
    for (const bridge of this.activeBridges) {
      if (bridge.id === id)
        return true;
    }
    return false;
  }

  start(): Promise<void> {
    if (this.disposed)
      return Promise.resolve();
    if (this.startup)
      return this.invoking ? Promise.resolve() : this.startup;
    const gen = this.generation;
    this.started = true;
    this.startup = Promise.resolve().then(() => this.runStartup(gen)).catch(async (error) => {
      if (this.generation === gen)
        await this.shutdown();
      throw error;
    });
    return this.startup;
  }

  private async runStartup(gen: number) {
    if (this.disposed || gen !== this.generation)
      return;
    this.notifier.start();

    const watchedKeys = [
      ...new Set(
        [...this.domains.values()]
          .map(domain => domain.enabledPref)
          .filter((key): key is string => Boolean(key)),
      ),
    ];
    if (watchedKeys.length > 0) {
      this.disposables.add(
        this.prefs.observeKeys(watchedKeys, () => {
          void this.syncDomainStates().catch(error => this.reportError("domain:sync", error));
        }),
      );
    }

    await this.syncDomainStates();
    if (this.disposed || gen !== this.generation)
      return;

    const zot = resolveZoteroHost();
    const existing = zot?.getMainWindows?.() as Window[] | undefined;
    if (Array.isArray(existing) && existing.length > 0) {
      for (const win of existing) {
        if (this.disposed || gen !== this.generation)
          return;
        await this.onMainWindowLoad(win);
      }
    }
    else {
      const mainWin = zot?.getMainWindow?.() as Window | undefined;
      if (mainWin && !this.disposed && gen === this.generation)
        await this.onMainWindowLoad(mainWin);
    }
  }

  syncDomainStates(): Promise<void> {
    if (this.disposed)
      return Promise.resolve();
    if (this.scheduledSync)
      return this.invoking ? Promise.resolve() : this.scheduledSync;
    const gen = this.generation;
    const next = this.syncQueue.then(() => {
      this.scheduledSync = undefined;
      return this.runSyncDomainStates(gen);
    });
    this.scheduledSync = next;
    this.syncQueue = next.catch(() => {});
    return this.invoking ? Promise.resolve() : next;
  }

  private shouldBridgeBeActive(bridge: BridgeModule): boolean {
    if (!this.started || this.disposed)
      return false;
    if (!bridge.requires?.length)
      return true;
    return bridge.requires.every(id => Boolean(this.domains.get(id)?.isActive()));
  }

  private syncBridgeStates(): void {
    for (const bridge of [...this.bridges].reverse()) {
      if (this.activeBridges.has(bridge) && !this.shouldBridgeBeActive(bridge)) {
        this.activeBridges.delete(bridge);
        try {
          this.invoke(() => bridge.stop());
        }
        catch (error) {
          this.reportError(`bridge:stop:${bridge.id}`, error);
        }
      }
    }
    for (const bridge of this.bridges) {
      if (!this.activeBridges.has(bridge) && this.shouldBridgeBeActive(bridge)) {
        try {
          this.invoke(() => bridge.start());
          this.activeBridges.add(bridge);
        }
        catch (error) {
          this.reportError(`bridge:${bridge.id}`, error);
          try {
            this.invoke(() => bridge.stop());
          }
          catch (stopError) {
            this.reportError(`bridge:stop:${bridge.id}`, stopError);
          }
        }
      }
    }
  }

  private async runSyncDomainStates(gen: number): Promise<void> {
    for (const domain of this.domains.values()) {
      if (this.disposed || gen !== this.generation)
        return;
      const shouldEnable = domain.enabledPref
        ? Boolean(this.prefs.get(domain.enabledPref))
        : true;
      const currentlyActive = domain.isActive();
      if (shouldEnable && !currentlyActive) {
        this.windows.block(domain);
        try {
          await this.invoke(() => domain.start());
          if (this.disposed || gen !== this.generation)
            return;
          await this.windows.setEnabled(domain, true);
        }
        catch (error) {
          this.reportError(`domain:start:${domain.id}`, error);
          try {
            await this.windows.setEnabled(domain, false);
            await this.invoke(() => domain.stop());
          }
          catch (stopError) {
            this.reportError(`domain:stop:${domain.id}`, stopError);
          }
        }
      }
      else if (!shouldEnable && currentlyActive) {
        try {
          await this.windows.setEnabled(domain, false);
          await this.invoke(() => domain.stop());
        }
        catch (error) {
          this.reportError(`domain:stop:${domain.id}`, error);
        }
      }
    }
    if (!this.disposed && gen === this.generation)
      this.syncBridgeStates();
  }

  onMainWindowLoad(win: Window): Promise<void> {
    return this.windows.open(win, this.domains.values());
  }

  onMainWindowUnload(win: Window): Promise<void> {
    return this.windows.close(win);
  }

  shutdown(): Promise<void> {
    if (!this.disposed) {
      this.generation++;
      this.disposed = true;
      this.shutdownPromise = Promise.resolve().then(() => this.runShutdown()).finally(() => {
        this.shutdownPromise = null;
      });
    }
    return this.invoking ? Promise.resolve() : this.shutdownPromise ?? Promise.resolve();
  }

  private async runShutdown(): Promise<void> {
    for (const bridge of [...this.bridges].reverse()) {
      if (!this.activeBridges.has(bridge))
        continue;
      this.activeBridges.delete(bridge);
      try {
        this.invoke(() => bridge.stop());
      }
      catch (error) {
        this.reportError(`bridge:stop:${bridge.id}`, error);
      }
    }
    await this.syncQueue;
    await this.windows.closeAll();
    for (const domain of [...this.domains.values()].reverse()) {
      try {
        if (domain.isActive())
          await this.invoke(() => domain.stop());
      }
      catch (error) {
        this.reportError(`domain:stop:${domain.id}`, error);
      }
    }
    this.notifier.dispose();
    await this.disposables.disposeAll(error => this.reportError("dispose", error));
    this.runtime.unregisterAll(error => this.reportError("runtime", error));
    this.prefs.dispose();
    this.commands.clear();
    this.ports.clear();
    this.bus.clear();
    this.startup = null;
    this.started = false;
    this.initialized = false;
  }
}
