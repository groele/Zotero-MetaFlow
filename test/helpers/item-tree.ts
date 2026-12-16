/** Column fixtures must finish the host's React rebuild before selecting rows. */
export async function waitForItemTree(win: _ZoteroTypes.MainWindow | (Window & typeof globalThis)) {
  await Promise.resolve();
  // Column registration schedules a native refresh. Forcing another refresh
  // while React is unmounting the old view can leave the notifier unresolved.
  await Zotero.Promise.delay(100);
  const deadline = Date.now() + 12_000;
  while (Date.now() < deadline) {
    const view = win.ZoteroPane.itemsView as any;
    const update = (Zotero.ItemTreeManager as any).customColumnUpdateID;
    // A view replaced during column registration may never fire its load event.
    const loaded = await Promise.race([
      view.waitForLoad().then(() => true),
      Zotero.Promise.delay(500).then(() => false),
    ]);
    if (!loaded)
      continue;
    // Zotero restores the cached selection in a React callback after load.
    // Wait for that callback and a quiet interval before selecting the next row.
    await Zotero.Promise.delay(350);
    if (view === win.ZoteroPane.itemsView && view.tree && !view.selection?.selectEventsSuppressed && update === (Zotero.ItemTreeManager as any).customColumnUpdateID)
      return;
  }
  throw new Error(`Native item tree did not finish the column-fixture rebuild, suppressed=${(win.ZoteroPane.itemsView as any).selection?.selectEventsSuppressed}`);
}
