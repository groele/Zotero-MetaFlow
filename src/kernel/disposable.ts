import type { AsyncDisposable, Disposable } from "./types";

/**
 * LIFO resource disposer stack.
 * Guarantees idempotent cleanup and isolates per-disposer failures.
 */
export class DisposableStack {
  private readonly items = new Set<Disposable>();
  private disposed = false;

  add(disposer: Disposable | null | undefined): Disposable {
    if (!disposer)
      return () => {};
    if (this.disposed) {
      try {
        disposer();
      }
      catch {
        // ignore late dispose error
      }
      return () => {};
    }
    let active = true;
    const wrapped: Disposable = () => {
      if (!active)
        return;
      active = false;
      this.items.delete(wrapped);
      disposer();
    };
    this.items.add(wrapped);
    return wrapped;
  }

  get size(): number {
    return this.items.size;
  }

  disposeAll(onError?: (error: unknown) => void): void {
    if (this.disposed)
      return;
    this.disposed = true;
    for (const fn of [...this.items].reverse()) {
      try {
        fn();
      }
      catch (error) {
        onError?.(error);
      }
    }
  }

  reset(onError?: (error: unknown) => void): void {
    this.disposeAll(onError);
    this.disposed = false;
  }

  reopen(): void {
    this.disposed = false;
  }
}

/**
 * Async LIFO resource disposer stack.
 * Awaits each disposer sequentially in reverse registration order with error isolation.
 */
export class AsyncDisposableStack {
  private readonly items = new Set<AsyncDisposable>();
  private disposed = false;
  private disposingPromise: Promise<void> | null = null;
  private invoking = false;

  constructor(private readonly invoke: (action: AsyncDisposable) => ReturnType<AsyncDisposable> = action => action()) {}

  private run(action: AsyncDisposable) {
    const previous = this.invoking;
    this.invoking = true;
    try {
      return this.invoke(action);
    }
    finally {
      this.invoking = previous;
    }
  }

  add(disposer: AsyncDisposable | null | undefined): AsyncDisposable {
    if (!disposer)
      return async () => {};
    if (this.disposed) {
      try {
        const result = this.run(disposer);
        if (result && typeof (result as Promise<void>).catch === "function") {
          (result as Promise<void>).catch(() => {
            // ignore late async dispose error
          });
        }
      }
      catch {
        // ignore late sync dispose error
      }
      return async () => {};
    }
    let active = true;
    const wrapped: AsyncDisposable = async () => {
      if (!active)
        return;
      active = false;
      this.items.delete(wrapped);
      await this.run(disposer);
    };
    this.items.add(wrapped);
    return wrapped;
  }

  get size(): number {
    return this.items.size;
  }

  disposeAll(onError?: (error: unknown) => void): Promise<void> {
    if (this.disposingPromise)
      return this.invoking ? Promise.resolve() : this.disposingPromise;
    if (this.disposed)
      return Promise.resolve();
    this.disposed = true;
    const drain = async () => {
      for (const fn of [...this.items].reverse()) {
        try {
          await fn();
        }
        catch (error) {
          onError?.(error);
        }
      }
    };
    this.disposingPromise = drain().finally(() => {
      this.disposingPromise = null;
    });
    return this.disposingPromise;
  }

  async reset(onError?: (error: unknown) => void): Promise<void> {
    await this.disposeAll(onError);
    this.reopen();
  }

  reopen(): void {
    if (!this.disposingPromise)
      this.disposed = false;
  }
}
