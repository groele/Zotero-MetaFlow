import { afterEach, describe, expect, it, vi } from "vitest";
import { PluginKernel } from "../../kernel/plugin-kernel";
import { ReviewDuplicatesDomainModule } from "./module";

const mockRefreshDuplicateStats = vi.fn().mockResolvedValue(undefined);
const mockInvalidateDuplicateStats = vi.fn();

vi.mock("./duplicate-stats", () => ({
  invalidateDuplicateStats: () => mockInvalidateDuplicateStats(),
  refreshDuplicateStats: () => mockRefreshDuplicateStats(),
  registerDuplicateStats: vi.fn(),
  unregisterDuplicateStats: vi.fn(),
}));
vi.mock("./native-duplicate-pane", () => ({
  registerNativeDuplicatePane: vi.fn(),
  unregisterNativeDuplicatePane: vi.fn(),
}));
vi.mock("./duplicate-settings", () => ({
  setupDuplicateSettings: vi.fn(),
}));
vi.mock("../../utils/duplicate-search-cache", () => ({
  clearDuplicateSearchCache: vi.fn(),
}));
vi.mock("../../utils/logger", () => ({
  logger: { debug() {}, warn() {}, error() {} },
  createLogger: () => ({ debug() {}, warn() {}, error() {} }),
}));

describe("reviewDuplicatesDomainModule", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("debounces duplicate stats refresh and collection redraw after item invalidation", async () => {
    vi.useFakeTimers();
    const trigger = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("Zotero", { Notifier: { trigger }, getMainWindows: () => [] });

    const kernel = new PluginKernel({
      prefAdapter: {
        get: () => undefined,
        set: vi.fn(),
        clear: vi.fn(),
        registerObserver: () => Symbol("obs"),
        unregisterObserver: vi.fn(),
      },
    });
    const mod = new ReviewDuplicatesDomainModule(kernel);
    mod.start();

    await kernel.notifier.dispatch({ event: "modify", type: "item", ids: [1] });
    await kernel.notifier.dispatch({ event: "modify", type: "item", ids: [2] });
    expect(mockInvalidateDuplicateStats).toHaveBeenCalledTimes(2);
    expect(mockRefreshDuplicateStats).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(800);
    expect(mockRefreshDuplicateStats).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveBeenCalledWith("redraw", "collection", []);

    mod.stop();
  });
});
