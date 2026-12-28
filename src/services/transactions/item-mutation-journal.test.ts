import { expect, it, vi } from "vitest";
import { ItemMutationJournal } from "./item-mutation-journal";

it("does not serialize unchanged text or a changed string while tracking a scalar write", () => {
  const data = { title: "Original", abstractNote: "Long abstract".repeat(2000), date: "2026" };
  const item = { toJSON: () => ({ ...data }), fromJSON: vi.fn() };
  const journal = new ItemMutationJournal(item as unknown as Pick<Zotero.Item, "toJSON" | "fromJSON">);
  const serialize = vi.spyOn(JSON, "stringify");
  try {
    journal.capture(() => {
      data.title = "New";
    });
    const changes = journal.changes();
    expect(serialize).not.toHaveBeenCalled();
    expect(changes).toEqual([{ field: "title", before: "Original", after: "New" }]);
  }
  finally {
    serialize.mockRestore();
  }
});

it("tracks nested edits from fresh snapshots and preserves intervening external writes on rollback", async () => {
  let data = { creators: [{ lastName: "First" }], tags: [{ tag: "original" }] };
  const item = {
    toJSON: () => structuredClone(data),
    fromJSON: (value: typeof data) => {
      data = structuredClone(value);
    },
  };
  const journal = new ItemMutationJournal(item as unknown as Pick<Zotero.Item, "toJSON" | "fromJSON">);
  journal.capture(() => {
    data.creators[0].lastName = "Rule";
  });
  expect(journal.changes().map(change => change.field)).toEqual(["creators"]);
  await Promise.resolve();
  data.creators[0].lastName = "Manual";
  journal.capture(() => {
    data.creators[0].lastName = "Rule again";
  });
  data.tags[0].tag = "user tag";
  journal.restore();
  expect(data).toEqual({ creators: [{ lastName: "Manual" }], tags: [{ tag: "user tag" }] });
});

it("avoids exporting items when a rule has made no writes", () => {
  const item = { toJSON: vi.fn(), fromJSON: vi.fn() };
  const journal = new ItemMutationJournal(item as unknown as Pick<Zotero.Item, "toJSON" | "fromJSON">);
  for (let i = 0; i < 1000; i++) {
    expect(journal.changes()).toEqual([]);
    journal.restore();
  }
  expect(item.toJSON).not.toHaveBeenCalled();
  expect(item.fromJSON).not.toHaveBeenCalled();
});

it("tracks writes and preserves subsequent external edits during rollback", () => {
  let data = { title: "Original", extra: "Note" };
  const item = { toJSON: () => ({ ...data }), fromJSON: (value: any) => {
    data = { ...value };
  } };
  const journal = new ItemMutationJournal(item as unknown as Pick<Zotero.Item, "toJSON" | "fromJSON">);
  journal.capture(() => {
    data.title = "Formatted";
  });
  expect(journal.changes()).toEqual([{ field: "title", before: "Original", after: "Formatted" }]);
  data.extra = "External note";
  journal.restore();
  expect(data).toEqual({ title: "Original", extra: "External note" });
  data.title = "Later edit";
  journal.restore();
  expect(data.title).toBe("Later edit");
});

it("reuses the previous after snapshot across consecutive captures and changes()", () => {
  const data = { title: "V0", volume: "1" };
  const toJSON = vi.fn(() => ({ ...data }));
  const item = { toJSON, fromJSON: vi.fn() };
  const journal = new ItemMutationJournal(item as unknown as Pick<Zotero.Item, "toJSON" | "fromJSON">);
  journal.capture(() => {
    data.title = "V1";
  });
  journal.capture(() => {
    data.volume = "2";
  });
  expect(journal.changes()).toEqual([
    { field: "title", before: "V0", after: "V1" },
    { field: "volume", before: "1", after: "2" },
  ]);
  // 1 initial before + 2 afters = 3 calls instead of 5
  expect(toJSON).toHaveBeenCalledTimes(3);
  journal.reset();
  expect(journal.changes()).toEqual([]);
});
