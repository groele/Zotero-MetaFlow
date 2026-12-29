import type { MetadataDecision } from "./review-policy";
import { afterEach, expect, it, vi } from "vitest";
import { LintRunner } from "../lint/runner";
import { createRelatedVersion } from "./review-apply";

vi.mock("../../utils/locale", () => ({ getString: (id: string) => id }));

function heldRead(stage: "search" | "items") {
  let start!: () => void;
  let finish!: () => void;
  let fail!: (error: Error) => void;
  const started = new Promise<void>(resolve => start = resolve);
  const pending = new Promise<void>((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });
  const wait = async () => {
    start();
    await pending;
  };
  const search = vi.fn(async () => {
    if (stage === "search")
      await wait();
    return [2];
  });
  const getAsync = vi.fn(async (): Promise<Zotero.Item[]> => {
    if (stage === "items")
      await wait();
    return [];
  });
  const transaction = vi.fn();
  const constructItem = vi.fn();
  vi.stubGlobal("addon", { data: { alive: true } });
  vi.stubGlobal("Zotero", {
    Search: class {
      addCondition = vi.fn();
      search = search;
    },
    getMainWindow: () => ({ AbortController }),
    Items: { getAsync },
    Item: constructItem,
    DB: { executeTransaction: transaction },
  });
  const original = { title: "Preprint fixture" };
  const item = {
    id: 1,
    libraryID: 1,
    isEditable: () => true,
    hasChanged: () => false,
    toJSON: () => original,
  } as unknown as Zotero.Item;
  const decision: MetadataDecision = {
    proposal: {
      itemID: 1,
      original,
      candidate: { DOI: "10.1234/example", itemType: "journalArticle" },
      identifier: { kind: "arXiv", value: "2610.65432", source: "test" },
      source: "test",
      changes: [],
      conflicts: [],
      blocked: false,
    },
    fields: new Set(),
    action: "related",
    acknowledged: true,
  };
  return {
    run: (signal?: AbortSignal) => createRelatedVersion(item, decision, signal),
    started,
    finish,
    fail,
    search,
    getAsync,
    transaction,
    constructItem,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

for (const stage of ["search", "items"] as const) {
  for (const reason of ["abort", "deadline"] as const) {
    it(`releases a stalled publication ${stage} on ${reason} and discards late results`, async () => {
      vi.useFakeTimers();
      const read = heldRead(stage);
      const owner = new AbortController();
      const task = read.run(reason === "abort" ? owner.signal : undefined);
      const rejected = expect(task).rejects.toThrow(reason === "abort" ? "Cancelled by owner" : "review-publication-lookup-timeout");
      await read.started;
      if (reason === "abort")
        owner.abort(new Error("Cancelled by owner"));
      else
        await vi.advanceTimersByTimeAsync(15_000);
      await rejected;
      expect(vi.getTimerCount()).toBe(0);
      read.finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(read.getAsync).toHaveBeenCalledTimes(stage === "search" ? 0 : 1);
      expect(read.constructItem).not.toHaveBeenCalled();
      expect(read.transaction).not.toHaveBeenCalled();
    });
  }
}

it("does not start a publication search for an already cancelled operation", async () => {
  const read = heldRead("search");
  await expect(read.run(AbortSignal.abort(new Error("Already cancelled")))).rejects.toThrow("Already cancelled");
  expect(read.search).not.toHaveBeenCalled();
  expect(read.transaction).not.toHaveBeenCalled();
});

it("releases the runner's exclusive queue before an abandoned search settles", async () => {
  const read = heldRead("search");
  const runner = new LintRunner();
  const waiting = runner.exclusive(read.run);
  await read.started;
  const next = runner.exclusive(async signal => signal.aborted ? "cancelled" : "ready");
  runner.cancel();
  await expect(waiting).rejects.toThrow("Batch cancelled");
  await expect(next).resolves.toBe("ready");
  read.finish();
  await runner.stop();
  expect(read.getAsync).not.toHaveBeenCalled();
  expect(read.transaction).not.toHaveBeenCalled();
});

it("observes late host errors without cancelling another read or writing data", async () => {
  const read = heldRead("search");
  const first = new AbortController();
  const second = new AbortController();
  const waiting = read.run(first.signal);
  await read.started;
  read.search.mockRejectedValueOnce(new Error("Independent lookup failed"));
  const independent = read.run(second.signal);
  first.abort(new Error("First lookup cancelled"));
  await expect(waiting).rejects.toThrow("First lookup cancelled");
  await expect(independent).rejects.toThrow("Independent lookup failed");
  read.fail(new Error("Late host rejection"));
  await Promise.resolve();
  expect(second.signal.aborted).toBe(false);
  expect(read.getAsync).not.toHaveBeenCalled();
  expect(read.transaction).not.toHaveBeenCalled();
});

it("keeps a started write transaction inside the queue until rollback completes", async () => {
  vi.useFakeTimers();
  const read = heldRead("search");
  read.search.mockResolvedValueOnce([2]);
  read.getAsync.mockResolvedValueOnce([{
    id: 2,
    itemType: "journalArticle",
    isRegularItem: () => true,
    isEditable: () => true,
    hasChanged: () => false,
    toJSON: () => ({}),
  } as unknown as Zotero.Item]);
  let enter!: () => void;
  let rollback!: () => void;
  const began = new Promise<void>(resolve => enter = resolve);
  const held = new Promise<void>(resolve => rollback = resolve);
  read.transaction.mockImplementationOnce(async () => {
    enter();
    await held;
    throw new Error("Rolled back");
  });
  const runner = new LintRunner();
  const current = runner.exclusive(read.run);
  await began;
  const next = vi.fn(async () => "ready");
  const following = runner.exclusive(next);
  runner.cancel();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(next).not.toHaveBeenCalled();
  rollback();
  await expect(current).rejects.toThrow("Rolled back");
  await expect(following).resolves.toBe("ready");
});
