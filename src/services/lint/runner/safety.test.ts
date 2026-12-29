import type { ApplyContext } from "../rule-base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LintRunner } from "../runner";

vi.mock("../../storage/runtime-data-storage", () => ({ recordRuntimeResult: vi.fn() }));
vi.mock("../rule-registry", () => ({ Rules: {} }));
vi.mock("../reporter", () => ({ ProgressUI: class { async init() {} close() {} updateProgress() {} showFinished() {} } }));
vi.mock("../../../utils/logger", () => ({ createLogger: () => ({ debug() {}, warn() {}, error() {} }) }));
vi.mock("../../../utils/locale", () => ({ getString: (id: string) => id }));

function fixture() {
  const state = { title: "Original", extra: "User note", itemType: "journalArticle" };
  const item = {
    id: 1,
    itemType: "journalArticle",
    itemTypeID: 1,
    deleted: false,
    inTrash: false,
    editable: true,
    fields: { ...state },
    persisted: { ...state },
    isRegularItem: () => true,
    isEditable() { return this.editable; },
    getDisplayTitle() { return this.fields.title; },
    getField(key: string) { return (this.fields as any)[key] || ""; },
    setField(key: string, value: string) { (this.fields as any)[key] = value; },
    toJSON() { return { ...this.fields }; },
    fromJSON(fields: typeof state) { this.fields = { ...fields }; },
    hasChanged() { return JSON.stringify(this.fields) !== JSON.stringify(this.persisted); },
    save: vi.fn(async function (this: typeof item) { this.persisted = { ...this.fields }; }),
  };
  return item;
}

beforeEach(() => {
  vi.stubGlobal("addon", { data: { alive: true } });
  vi.stubGlobal("Zotero", { Prefs: { get: () => undefined }, getMainWindow: () => ({ AbortController }), DB: { executeTransaction: async (fn: () => Promise<void>) => fn() } });
});
afterEach(() => vi.unstubAllGlobals());

describe("runner write eligibility at asynchronous boundaries", () => {
  it("plans only prepared rules once and keeps no-prepare options isolated by rule", async () => {
    const runner = new LintRunner();
    const run = vi.spyOn(runner, "lintItem");
    const skip = vi.fn(() => false);
    const forbidden = vi.fn();
    const first = vi.fn<(ctx: ApplyContext) => void>();
    const second = vi.fn<(ctx: ApplyContext) => void>();
    const items = Array.from({ length: 5 }, (_, index) => ({ ...fixture(), id: index + 101 }));
    const rules = [
      { id: "not-supported", scope: "item", targetItemTypes: ["book"], apply: forbidden },
      { id: "disabled", scope: "item", prepare: skip, apply: forbidden },
      { id: "first", scope: "item", apply: first },
      { id: "second", scope: "item", apply: second },
    ];
    const result = await runner.add({ items, rules, silent: true } as any);
    expect(result).toMatchObject({ processed: 5, failed: 0, saved: 0, notApplicable: 0 });
    expect(skip).toHaveBeenCalledTimes(1);
    expect(forbidden).not.toHaveBeenCalled();
    expect(first).toHaveBeenCalledTimes(items.length);
    expect(second).toHaveBeenCalledTimes(items.length);
    expect(first.mock.calls[0][0].options).not.toBe(second.mock.calls[0][0].options);
    for (const [, active] of run.mock.calls) {
      expect(active).toBe(run.mock.calls[0][1]);
      expect(active).toEqual(rules.slice(2));
    }
  });

  for (const boundary of ["deleted", "inTrash", "editable"] as const) {
    it(`rejects a late rule mutation after ${boundary} changes`, async () => {
      const item = fixture();
      const runner = new LintRunner();
      const result = await runner.add({ items: [item as unknown as Zotero.Item], silent: true, rules: [{ id: "local", scope: "item", async apply({ item: guarded }: ApplyContext) {
        await Promise.resolve();
        item[boundary] = boundary !== "editable";
        guarded.setField("title", "Late write");
      } }] as any });
      expect(item.fields.title).toBe("Original");
      expect(item.save).not.toHaveBeenCalled();
      expect(result?.failed).toBe(1);
    });

    it(`rechecks ${boundary} after waiting to enter the save transaction`, async () => {
      const item = fixture();
      const runner = new LintRunner();
      (Zotero.DB as any).executeTransaction = async (fn: () => Promise<void>) => {
        item[boundary] = boundary !== "editable";
        item.fields.extra = "Concurrent user note";
        await fn();
      };
      const result = await runner.add({ items: [item as unknown as Zotero.Item], silent: true, rules: [{ id: "local", scope: "item", apply({ item }: ApplyContext) {
        item.setField("title", "Formatted");
      } }] as any });
      expect(item.save).not.toHaveBeenCalled();
      expect(item.fields).toMatchObject({ title: "Original", extra: "Concurrent user note" });
      expect(result).toMatchObject({ saved: 0, failed: 1 });
    });
  }

  const changeTitle = { id: "format", scope: "item", apply({ item }: ApplyContext) {
    item.setField("title", "Formatted");
  } } as any;

  for (const field of ["title", "extra"] as const) {
    it(`protects another editor's unsaved ${field} while a later row fails and triggers retry`, async () => {
      const first = fixture();
      const next = { ...fixture(), id: 2 };
      const original = { ...first.persisted };
      const saveTx = vi.fn(async () => {
        first.persisted = { ...first.fields };
      });
      Object.assign(first, {
        saveTx,
        async reload() {
          first.fields = { ...original };
        },
      });
      Object.assign(next, { async reload() {}, async saveTx() {} });
      next.save.mockImplementationOnce(async () => {
        first.fields[field] = "Another editor's draft";
        throw new Error("Later row failed");
      });
      await new LintRunner().add({ items: [first, next] as unknown as Zotero.Item[], silent: true, rules: changeTitle });
      expect(first.fields[field]).toBe("Another editor's draft");
      expect(first.persisted[field]).not.toBe("Another editor's draft");
      if (field === "title")
        expect(saveTx).not.toHaveBeenCalled();
    });
  }

  it("does not save a manual edit left behind by a failed rule", async () => {
    const item = fixture();
    const result = await new LintRunner().add({ items: item as unknown as Zotero.Item, silent: true, rules: [{
      ...changeTitle,
      apply(context: ApplyContext) {
        changeTitle.apply(context);
        item.fields.extra = "Uncommitted note";
        throw new Error("Failed");
      },
    }] });
    expect(item.fields).toMatchObject({ title: "Original", extra: "Uncommitted note" });
    expect(item.save).not.toHaveBeenCalled();
    expect(result).toMatchObject({ saved: 0, failed: 1 });
  });

  it("marks only the last write as saved when several rules revisit the same value", async () => {
    const item = fixture();
    const rules = ["Formatted", "Intermediate", "Formatted"].map((value, i) => ({
      id: `rule-${i}`,
      scope: "item",
      apply({ item }: ApplyContext) { item.setField("title", value); },
    }));
    const result = await new LintRunner().add({ items: item as unknown as Zotero.Item, silent: true, rules: rules as any });
    expect(result?.changes.map(c => c.status)).toEqual(["intermediate", "intermediate", "saved"]);
  });

  it("stops pending writes and restores only unsaved plugin fields when cancelled inside a chunk", async () => {
    const runner = new LintRunner();
    const items = Array.from({ length: 105 }, (_, i) => ({ ...fixture(), id: i + 1 }));
    items[0].save.mockImplementationOnce(async () => {
      items[0].persisted = { ...items[0].fields };
      items[1].fields.extra = "Edited while saving";
      items[101].fields.title = "Manual title";
      runner.cancel();
    });
    const result = await runner.add({ items: items as unknown as Zotero.Item[], silent: true, rules: changeTitle });
    expect(result).toMatchObject({ saved: 1, cancelled: true });
    expect(items[0].fields.title).toBe("Formatted");
    expect(items[1].fields).toMatchObject({ title: "Original", extra: "Edited while saving" });
    expect(items[101].fields.title).toBe("Manual title");
    expect(items[104].fields.title).toBe("Original");
    expect(result?.changes.filter(change => change.status === "unsaved")).toHaveLength(104);
  });

  it("does not start a write after shutdown while waiting for the transaction", async () => {
    const item = fixture();
    (Zotero.DB as any).executeTransaction = async (fn: () => Promise<void>) => {
      addon.data.alive = false;
      await fn();
    };
    const result = await new LintRunner().add({ items: item as unknown as Zotero.Item, silent: true, rules: changeTitle });
    expect(result).toMatchObject({ saved: 0, cancelled: true });
    expect(item.fields.title).toBe("Original");
    expect(item.save).not.toHaveBeenCalled();
  });

  it("does not retry a save after cancellation during the transaction reload", async () => {
    const runner = new LintRunner();
    const item = fixture();
    const saveTx = vi.fn();
    Object.assign(item, { saveTx, async reload() {
      item.fields = { ...item.persisted, extra: "Newly committed note" };
      runner.cancel();
    } });
    (Zotero.DB as any).executeTransaction = async () => {
      throw new Error("Transaction refused");
    };
    const result = await runner.add({ items: item as unknown as Zotero.Item, silent: true, rules: changeTitle });
    expect(result).toMatchObject({ saved: 0, cancelled: true });
    expect(item.fields).toMatchObject({ title: "Original", extra: "Newly committed note" });
    expect(saveTx).not.toHaveBeenCalled();
  });

  for (const boundary of ["cancellation", "conflict"]) {
    it(`retains an independent draft across a forced reload followed by ${boundary}`, async () => {
      const runner = new LintRunner();
      const item = fixture();
      const saveTx = vi.fn();
      Object.assign(item, { saveTx, async reload() {
        item.fields = { ...item.persisted };
        if (boundary === "cancellation")
          runner.cancel();
        else
          item.fields.title = "Newly committed title";
      } });
      (Zotero.DB as any).executeTransaction = async () => {
        item.fields.extra = "Unsaved draft";
        throw new Error("Transaction refused");
      };
      const result = await runner.add({ items: item as unknown as Zotero.Item, silent: true, rules: changeTitle });
      expect(result).toMatchObject({ saved: 0, cancelled: boundary === "cancellation" });
      expect(item.fields).toMatchObject({ title: boundary === "cancellation" ? "Original" : "Newly committed title", extra: "Unsaved draft" });
      expect(item.persisted.extra).toBe("User note");
      expect(saveTx).not.toHaveBeenCalled();
    });
  }

  it("excludes inTrash items even when the deleted flag has not caught up", async () => {
    const item = fixture();
    item.inTrash = true;
    const apply = vi.fn();
    const result = await new LintRunner().add({ items: [item as unknown as Zotero.Item], silent: true, rules: [{ id: "local", scope: "item", apply }] as any });
    expect(apply).not.toHaveBeenCalled();
    expect(result?.total).toBe(0);
  });
});
