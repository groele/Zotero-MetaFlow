interface Waiting {
  origin: string;
  start: () => void;
  cancel: (reason: Error) => void;
}

// One bounded queue per plugin. Scan past a saturated origin so independent
// providers can proceed. Keep FIFO order among eligible requests.
export class NetworkAdmission {
  private readonly active = new Map<string, number>();
  private readonly pending = new Set<Waiting>();
  private running = 0;

  constructor(
    private readonly total = 12,
    private readonly perOrigin = 4,
    private readonly queueLimit = 128,
    private readonly perOriginQueue = 32,
  ) {}

  private available(origin: string) {
    return this.running < this.total && (this.active.get(origin) ?? 0) < this.perOrigin;
  }

  private drain() {
    for (const job of this.pending) {
      if (this.running >= this.total)
        break;
      if (this.available(job.origin)) {
        this.pending.delete(job);
        job.start();
      }
    }
  }

  clear(reason: Error) {
    for (const job of [...this.pending])
      job.cancel(reason);
  }

  run<T>(origin: string, send: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      signal?.throwIfAborted();
      let job: Waiting;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const abort = () => job.cancel(signal!.reason);
      const cleanup = () => {
        if (timer !== undefined) {
          clearTimeout(timer);
          signal?.removeEventListener("abort", abort);
        }
      };
      const start = () => {
        cleanup();
        this.running++;
        this.active.set(origin, (this.active.get(origin) ?? 0) + 1);
        const execute = async () => {
          try {
            signal?.throwIfAborted();
            resolve(await send());
          }
          catch (error) { reject(error); }
          finally {
            this.running--;
            const count = this.active.get(origin)! - 1;
            if (count)
              this.active.set(origin, count);
            else
              this.active.delete(origin);
            this.drain();
          }
        };
        void execute();
      };
      const cancel = (reason: Error) => {
        if (!this.pending.delete(job))
          return;
        cleanup();
        reject(reason);
      };
      job = { origin, start, cancel };
      if (this.available(origin)) {
        start();
        return;
      }
      let count = 0;
      for (const entry of this.pending) {
        if (entry.origin === origin)
          count++;
      }
      if (this.pending.size >= this.queueLimit || count >= this.perOriginQueue) {
        reject(new Error("Network queue full"));
        return;
      }
      this.pending.add(job);
      timer = setTimeout(() => cancel(new Error("Network queue timed out")), 15000);
      signal?.addEventListener("abort", abort, { once: true });
    });
  }
}

export const networkAdmission = new NetworkAdmission();
