import type { TypedEventBus } from "./event-bus";
import type { Disposable, NotifierEventPayload } from "./types";
import { resolveZoteroHost } from "./host-globals";

type NotifierCallback = (payload: NotifierEventPayload) => void | Promise<void>;

export interface UnifiedNotifierHubOptions {
  observerID?: string;
  priority?: number;
  isAlive?: () => boolean;
  onHostNotify?: (payload: NotifierEventPayload) => void | Promise<void>;
  onError?: (error: unknown) => void;
}

/**
 * Single global Zotero.Notifier registration shared across domains.
 */
export class UnifiedNotifierHub {
  private readonly bus: TypedEventBus;
  private readonly observerID: string;
  private readonly priority: number;
  private readonly isAlive?: () => boolean;
  private readonly onHostNotify?: (payload: NotifierEventPayload) => void | Promise<void>;
  private readonly onError?: (error: unknown) => void;
  private readonly listeners = new Map<string, Set<NotifierCallback>>();
  private started = false;
  private generation = 0;
  private unregister?: () => void;

  constructor(bus: TypedEventBus, options: UnifiedNotifierHubOptions = {}) {
    this.bus = bus;
    this.observerID = options.observerID ?? "metaref";
    this.priority = options.priority ?? 666;
    this.isAlive = options.isAlive;
    this.onHostNotify = options.onHostNotify;
    this.onError = options.onError;
  }

  get isStarted(): boolean {
    return this.started;
  }

  start(): void {
    if (this.started)
      return;
    const notifier = resolveZoteroHost()?.Notifier;
    if (!notifier?.registerObserver)
      return;
    const generation = ++this.generation;
    const current = () => generation === this.generation && this.started && (!this.isAlive || this.isAlive());
    const id = notifier.registerObserver(
      {
        notify: (
          event: string,
          type: string,
          ids: Array<string | number>,
          extraData?: Record<string, unknown>,
        ) => {
          if (!this.started || generation !== this.generation)
            return;
          if (!current()) {
            this.stop();
            return;
          }
          const payload: NotifierEventPayload = {
            event,
            type,
            ids: Array.isArray(ids) ? [...ids] : [],
            extraData,
          };
          // Collection mutations only invalidate local snapshots. They must not
          // flush the item import workflow or trigger metadata lookup.
          const task = this.onHostNotify && type === "item"
            ? Promise.resolve().then(() => current() ? this.onHostNotify!(payload) : undefined)
            : this.dispatch(payload);
          void task.catch((error) => {
            this.onError?.(error);
          });
        },
      },
      ["item", "collection-item", "collection"],
      this.observerID,
      this.priority,
    );
    this.unregister = () => notifier.unregisterObserver?.(id ?? this.observerID);
    this.started = true;
  }

  subscribe(types: readonly string[], callback: NotifierCallback): Disposable {
    const entries = new Map<string, Set<NotifierCallback>>();
    for (const type of types) {
      let set = this.listeners.get(type);
      if (!set) {
        set = new Set();
        this.listeners.set(type, set);
      }
      set.add(callback);
      entries.set(type, set);
    }
    let active = true;
    return () => {
      if (!active)
        return;
      active = false;
      for (const [type, set] of entries) {
        set.delete(callback);
        if (set.size === 0 && this.listeners.get(type) === set)
          this.listeners.delete(type);
      }
    };
  }

  async dispatch(payload: NotifierEventPayload): Promise<void> {
    const generation = this.generation;
    if (this.isAlive && !this.isAlive())
      return;
    this.bus.emit("notifier:event", payload);
    if (generation !== this.generation)
      return;
    const set = this.listeners.get(payload.type);
    if (!set || set.size === 0)
      return;
    await Promise.all(
      [...set].map(async (cb) => {
        if (generation !== this.generation || !set.has(cb))
          return;
        try {
          await cb(payload);
        }
        catch (error) {
          this.onError?.(error);
        }
      }),
    );
  }

  stop(): void {
    this.generation++;
    this.started = false;
    const unregister = this.unregister;
    this.unregister = undefined;
    try {
      unregister?.();
    }
    catch {
      // The old generation is already inert even if the host is gone.
    }
  }

  restart(): void {
    this.stop();
    this.start();
  }

  dispose(): void {
    this.stop();
    this.listeners.clear();
  }
}
