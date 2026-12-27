interface Ticket {
  keys: readonly string[];
  start: () => void;
}

const waiting = new Set<Ticket>();
const active = new Set<string>();

/** Reserve a complete batch atomically. Do not let a later overlapping batch overtake a waiter. */
function dispatch() {
  const reserved = new Set(active);
  for (const ticket of waiting) {
    const blocked = ticket.keys.some(key => reserved.has(key));
    for (const key of ticket.keys)
      reserved.add(key);
    if (blocked)
      continue;
    waiting.delete(ticket);
    for (const key of ticket.keys)
      active.add(key);
    ticket.start();
  }
}

/** Spans remote inspection, the host write queue and disk publication for the same item keys. */
export async function runTrackingBatch<T>(keys: readonly string[], signal: AbortSignal, work: () => Promise<T>) {
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const ticket: Ticket = {
      keys,
      start() {
        signal.removeEventListener("abort", cancel);
        resolve();
      },
    };
    function cancel() {
      waiting.delete(ticket);
      reject(signal.reason);
      dispatch();
    }
    signal.addEventListener("abort", cancel, { once: true });
    waiting.add(ticket);
    dispatch();
  });
  try {
    signal.throwIfAborted();
    return await work();
  }
  finally {
    for (const key of keys)
      active.delete(key);
    dispatch();
  }
}
