import { createAbortController, waitForOperation } from "../../utils/rule-execution";

interface RecordValue<T> { value: T; expires: number; bytes: number }
interface Shared<T> { controller: AbortController; promise: Promise<T>; users: number }

/**
 * Separate pending work from the byte-bounded LRU. A wave of misses cannot
 * evict useful data until cacheable responses actually arrive.
 */
export class RequestPool<T> {
  private readonly ready = new Map<string, RecordValue<T>>();
  private readonly pending = new Map<string, Shared<T>>();
  private bytes = 0;
  private earliest = Infinity;

  constructor(private readonly limit: number, private readonly budget: number) {}

  get size() {
    this.prune(Date.now());
    return this.pending.size + this.ready.size;
  }

  private drop(key: string) {
    const entry = this.ready.get(key);
    if (entry) {
      this.ready.delete(key);
      this.bytes -= entry.bytes;
    }
  }

  private prune(now: number) {
    if (this.earliest > now)
      return;
    this.earliest = Infinity;
    for (const [key, record] of this.ready) {
      if (record.expires <= now)
        this.drop(key);
      else
        this.earliest = Math.min(this.earliest, record.expires);
    }
  }

  private keep(key: string, record: RecordValue<T>) {
    const now = Date.now();
    if (!(record.expires > now) || record.bytes > this.budget)
      return;
    this.prune(now);
    this.ready.set(key, record);
    this.bytes += record.bytes;
    this.earliest = Math.min(this.earliest, record.expires);
    while (this.ready.size > this.limit || this.bytes > this.budget)
      this.drop(this.ready.keys().next().value!);
  }

  peek(key: string): T | undefined {
    const record = this.ready.get(key);
    if (record && record.expires > Date.now())
      return record.value;
    if (record)
      this.drop(key);
    return undefined;
  }

  has(key: string) {
    return this.pending.has(key) || this.peek(key) !== undefined;
  }

  invalidate(key: string, reason: Error) {
    this.drop(key);
    const task = this.pending.get(key);
    if (task) {
      this.pending.delete(key);
      task.controller.abort(reason);
    }
  }

  clear(reason: Error, prefix = "") {
    // Remove all old entries before notifying listeners. An abort callback
    // may start a fresh request synchronously under the same key.
    const stop: AbortController[] = [];
    for (const [key, task] of this.pending) {
      if (key.startsWith(prefix)) {
        this.pending.delete(key);
        stop.push(task.controller);
      }
    }
    if (prefix) {
      for (const key of this.ready.keys()) {
        if (key.startsWith(prefix))
          this.drop(key);
      }
    }
    else {
      this.ready.clear();
      this.earliest = Infinity;
      this.bytes = 0;
    }
    for (const controller of stop)
      controller.abort(reason);
  }

  private start(key: string, load: (signal: AbortSignal) => Promise<RecordValue<T>>) {
    const controller = createAbortController();
    const { signal } = controller;
    const result = Promise.withResolvers<RecordValue<T>>();
    const abort = () => result.reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    const promise = result.promise.then((record) => {
      signal.throwIfAborted();
      this.keep(key, record);
      return record.value;
    }).finally(() => {
      signal.removeEventListener("abort", abort);
      if (this.pending.get(key)?.controller === controller)
        this.pending.delete(key);
    });
    // A subscriber may abort before waitForOperation attaches to the promise.
    void promise.catch(() => {});
    const task = { controller, promise, users: 0 };
    // A loader can synchronously publish a cache event or invalidate this key.
    // Register first and keep cancellation independent of transport settlement.
    this.pending.set(key, task);
    try {
      void load(signal).then(result.resolve, result.reject);
    }
    catch (error) {
      result.reject(error);
    }
    return task;
  }

  async get(key: string, load: (signal: AbortSignal) => Promise<RecordValue<T>>, signal?: AbortSignal): Promise<T> {
    signal?.throwIfAborted();
    const hit = this.ready.get(key);
    if (hit) {
      if (hit.expires > Date.now()) {
        this.ready.delete(key);
        this.ready.set(key, hit);
        return signal ? waitForOperation(() => hit.value, signal) : hit.value;
      }
      this.drop(key);
    }
    const task = this.pending.get(key) ?? this.start(key, load);
    task.users++;
    try {
      return await (signal ? waitForOperation(() => task.promise, signal) : task.promise);
    }
    finally {
      task.users--;
      if (task.users === 0 && this.pending.get(key) === task)
        this.invalidate(key, new Error("All request subscribers cancelled"));
    }
  }
}
