import { afterEach, describe, expect, it, vi } from "vitest";
import { openReportTabs, reportWindow } from "./report-tabs";

describe("report review in independent library tabs", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("partitions a snapshot by library, omits deleted records and measures partial selection", async () => {
    const addLibraryTab = vi.fn(({ state }) => state.collections[0]);
    const waitForLibraryView = vi.fn(async (id: string) => ({
      isConnected: id === "L1",
      itemsView: { getSelectedObjects: () => [{ id: 1 }, { id: 55 }] },
    }));
    const win = { Zotero_Tabs: { addLibraryTab }, ZoteroPane: { waitForLibraryView } };
    vi.stubGlobal("Zotero", {
      getMainWindow: () => win,
      Items: { get: (id: number) => id === 6 ? null : { id, libraryID: id < 3 ? 1 : 2, deleted: id === 4 } },
    });
    expect(reportWindow()).toBe(win);
    expect(await openReportTabs(win, [1, 2, 3, 1, 4, 6])).toEqual({ selected: 1, total: 5 });
    expect(addLibraryTab.mock.calls).toEqual([
      [{ state: { collections: ["L1"], items: [1, 2] } }],
      [{ state: { collections: ["L2"], items: [3] } }],
    ]);
  });
  it("does not offer a new tab with only the legacy pane", () => {
    vi.stubGlobal("Zotero", { getMainWindow: () => ({ ZoteroPane: {} }) });
    expect(reportWindow()).toBeUndefined();
  });
});
