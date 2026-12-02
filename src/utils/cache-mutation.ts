let tail = Promise.resolve();

/** Serialize state changes with folder migration. Nested I/O stays inside its caller's turn. */
export function cacheMutation<Args extends unknown[], Result>(operation: (...args: Args) => Promise<Result>) {
  return (...args: Args): Promise<Result> => {
    const pending = tail.then(() => operation(...args));
    tail = pending.then(() => {}, () => {});
    return pending;
  };
}
