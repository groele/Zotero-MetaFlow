interface ReportView {
  isConnected: boolean;
  itemsView?: { getSelectedObjects: () => { id: number }[] };
}

export interface ReportWindow {
  closed?: boolean;
  Zotero_Tabs: {
    addLibraryTab: (options: { state: { collections: string[]; items: number[] } }) => string;
  };
  ZoteroPane: { waitForLibraryView: (id: string) => Promise<ReportView | null> };
}

export function reportWindow(): ReportWindow | undefined {
  const win = Zotero.getMainWindow?.() as unknown as ReportWindow | undefined;
  if (!win?.closed && typeof win?.Zotero_Tabs?.addLibraryTab === "function"
    && typeof win.ZoteroPane?.waitForLibraryView === "function") {
    return win;
  }
}

export async function openReportTabs(win: ReportWindow, ids: number[]) {
  const groups = new Map<number, number[]>();
  const unique = new Set(ids);
  for (const id of unique) {
    const item = Zotero.Items.get(id);
    if (!item || item.deleted || !Number.isSafeInteger(item.libraryID) || item.libraryID <= 0)
      continue;
    const group = groups.get(item.libraryID) ?? [];
    group.push(id);
    groups.set(item.libraryID, group);
  }

  // Restore selection in the new view itself. Never redirect delayed work to the active pane.
  const results = await Promise.allSettled([...groups].map(async ([library, items]) => {
    if (win.closed)
      return 0;
    const tabID = win.Zotero_Tabs.addLibraryTab({ state: { collections: [`L${library}`], items } });
    const view = await win.ZoteroPane.waitForLibraryView(tabID);
    if (!view?.isConnected)
      return 0;
    const selected = new Set(view.itemsView?.getSelectedObjects().map(item => item.id));
    return items.filter(id => selected.has(id)).length;
  }));
  return {
    selected: results.reduce((n, result) => n + (result.status === "fulfilled" ? result.value : 0), 0),
    total: unique.size,
  };
}
