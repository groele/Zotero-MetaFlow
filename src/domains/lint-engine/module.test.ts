import { afterEach, describe, expect, it, vi } from "vitest";
import { PluginKernel } from "../../kernel/plugin-kernel";
import { ServiceContainer } from "../../services/service-container";
import { LintEngineDomainModule } from "./module";

vi.mock("./batch-dispatch", () => ({ onLintInBatch: vi.fn(async () => undefined) }));
vi.mock("./core-workflow", () => ({ stopCoreWorkflows: vi.fn(async () => undefined) }));
vi.mock("./rules", () => ({ Rules: { getByID: vi.fn() } }));

const PREF_PREFIX = "extensions.zotero.metaref";

function addedItem(id: number) {
  return {
    id,
    deleted: false,
    isFeedItem: false,
    itemType: "journalArticle",
    libraryID: 1,
    isRegularItem: () => true,
    isEditable: () => true,
    getField: (field: string) => (field === "title" ? "Sample Paper" : ""),
  };
}

describe("automatic ingest searchTitle preference", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([false, true])("passes getPref workflow.searchTitle=%s into runReview", async (searchTitle) => {
    const prefs = new Map<string, unknown>([
      [`${PREF_PREFIX}.lint.onAdded`, true],
      [`${PREF_PREFIX}.lint.delayOnAdded`, 500],
      [`${PREF_PREFIX}.metadata.autoUpdateOnAdded`, true],
      [`${PREF_PREFIX}.workflow.searchTitle`, searchTitle],
    ]);
    const runReview = vi.fn(async () => undefined);
    const kernel = new PluginKernel();
    kernel.ports.register("review-duplicates", {
      runReview,
      processImportedDuplicates: async () => {},
      invalidateStats: () => {},
      refreshStats: async () => {},
    });
    const lint = new LintEngineDomainModule(kernel, new ServiceContainer(kernel));
    vi.stubGlobal("Zotero", {
      debug: vi.fn(),
      Prefs: { get: (key: string) => prefs.get(key) },
      Items: { get: (ids: number[]) => ids.map(addedItem) },
      Libraries: { get: () => ({ libraryType: "user" }) },
    });
    vi.stubGlobal("addon", {
      data: { alive: true, config: { prefsPrefix: PREF_PREFIX } },
      kernel,
      hooks: {},
      runner: { stop: vi.fn() },
    });

    vi.useFakeTimers();
    try {
      lint.start();
      const pending = kernel.ports.get("lint-engine")!.enqueueAddedItems([7]);
      await vi.advanceTimersByTimeAsync(600);
      await pending;
      expect(runReview).toHaveBeenCalledTimes(1);
      expect(runReview).toHaveBeenCalledWith(
        "tool-review-metadata",
        expect.any(Array),
        false,
        expect.objectContaining({ searchTitle, scanPDF: false }),
      );
    }
    finally {
      vi.useRealTimers();
      await lint.stop();
    }
  });
});
