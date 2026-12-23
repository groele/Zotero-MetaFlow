import { assert } from "chai";
import { openReportTabs, reportWindow } from "../../../src/services/host/report-tabs";

describe("native report tabs", function () {
  this.timeout(45000);

  it("restores only flagged IDs without changing the original library selection", async function () {
    const win = reportWindow();
    if (!win)
      return this.skip();
    const host = Zotero.getMainWindow() as any;
    const tabs = host.Zotero_Tabs;
    const original = host.ZoteroPane.libraryView;
    const created: number[] = [];
    const previous = new Set(host.ZoteroPane.libraryViews.map((v: any) => v.tabID));
    try {
      for (const name of ["Original", "Flagged A", "Flagged B"]) {
        const item = new Zotero.Item("journalArticle");
        item.setField("title", name);
        await item.saveTx();
        created.push(item.id);
      }
      await original.selectItems([created[0]]);
      const snapshot = original.captureLibraryTabState();
      assert.deepEqual(snapshot.items, [created[0]]);
      const result = await openReportTabs(win, created.slice(1));
      assert.deepEqual(result, { selected: 2, total: 2 });
      assert.notEqual(tabs.selectedID, original.tabID);
      const after = original.captureLibraryTabState();
      assert.deepEqual(after.items, snapshot.items);
      assert.deepEqual(after.collections, snapshot.collections);
      assert.equal(after.quickSearch, snapshot.quickSearch);
    }
    finally {
      for (const view of [...host.ZoteroPane.libraryViews]) {
        if (!previous.has(view.tabID))
          tabs.close(view.tabID);
      }
      for (const id of created) {
        const item = Zotero.Items.get(id);
        if (item)
          await item.eraseTx();
      }
    }
  });
});
