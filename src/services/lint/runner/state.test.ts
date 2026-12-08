import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LintRunner } from "../runner";

vi.mock("../../../utils/runtime-data-storage", () => ({ recordRuntimeResult: vi.fn() }));
vi.mock("../rule-registry", () => ({ Rules: {} }));
vi.mock("../reporter", () => ({ createReporter: vi.fn(async () => {}), ProgressUI: class { async init() {} close() {} updateProgress() {} showFinished() {} } }));
vi.mock("../../../utils/logger", () => ({ createLogger: () => ({ debug() {}, warn() {}, error() {} }), logger: { debug() {} } }));
vi.mock("../../../utils/locale", () => ({ getString: (id: string) => id }));

function createItem(id: number) {
  return {
    id,
    itemType: "journalArticle",
    itemTypeID: 1,
    deleted: false,
    isRegularItem: () => true,
    isEditable: () => true,
    getField: () => "Title",
    setField: vi.fn(),
    getDisplayTitle: () => "Title",
    hasChanged: () => false,
    toJSON: () => ({ title: "Title", itemType: "journalArticle" }),
    fromJSON: vi.fn(),
  } as unknown as Zotero.Item;
}

describe("runnerState finish event", () => {
  beforeEach(() => {
    vi.stubGlobal("Zotero", { Prefs: { get: () => undefined }, getMainWindow: () => ({ AbortController }) });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("emits runner:batch-finished after resetting phase to idle in finish()", async () => {
    const emit = vi.fn();
    vi.stubGlobal("addon", { data: { alive: true }, kernel: { bus: { emit } } });
    const runner = new LintRunner();
    const observedPhases: string[] = [];
    emit.mockImplementation(() => {
      observedPhases.push((runner as any).stats.phase);
    });

    await runner.add({
      items: [createItem(10), createItem(20)],
      silent: true,
      rules: [{ id: "noop", scope: "item", apply() {} }] as any,
    });

    expect(emit).toHaveBeenCalledWith("runner:batch-finished", { itemIDs: [10, 20] });
    expect(observedPhases).toEqual(["idle"]);
  });
});
