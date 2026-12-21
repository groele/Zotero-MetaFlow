import { resolveAddonHost } from "../../kernel/host-globals";
import { observeHostPrefs } from "../../kernel/pref-service";
import { getPref } from "../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../services/preferences/subsystems";
import { t } from "../../services/publication-timeline/timeline-view";
import { selectedCollections, selectedLibraryIDs } from "../../utils/selection";
import { mountDashboard } from "./timeline-dashboard";

export function bindStatisticsTab(win: Window) {
  const doc = win.document;
  const tabs = win.Zotero_Tabs;
  let current: { id: string; container: HTMLElement } | undefined;
  let button: HTMLElement | undefined;
  let tabStyle: HTMLStyleElement | undefined;
  let timer: number | undefined;
  let attempts = 0;
  const iconUrl = `${rootURI}content/icons/timeline-statistics.svg`;
  const allowed = () => isSubsystemEnabled("timeline") && getPref("timeline.showStats" as any, true) !== false;
  function ensureTabIconStyle(tabID?: string) {
    let style = (tabStyle?.isConnected ? tabStyle : doc.getElementById("metaflow-statistics-tab-style")) as HTMLStyleElement | null;
    if (!style) {
      style = doc.createElementNS("http://www.w3.org/1999/xhtml", "style") as HTMLStyleElement;
      style.id = "metaflow-statistics-tab-style";
      (doc.head || doc.documentElement)?.append(style);
      tabStyle = style;
    }
    const idSel = tabID ? `.tab[data-id="${CSS.escape ? CSS.escape(tabID) : tabID.replace(/"/g, "\\\"")}"]` : "";
    const selectors = [
      idSel && `${idSel} .tab-icon.icon-css`,
      idSel && `${idSel} .tab-icon`,
      `tab[type="metaflow-statistics"] .tab-icon`,
      `.tab[type="metaflow-statistics"] .tab-icon`,
    ].filter(Boolean).join(",\n");
    style.textContent = `
      ${selectors} {
        background: url("${iconUrl}") no-repeat center / 16px 16px !important;
        list-style-image: url("${iconUrl}") !important;
        mask-image: none !important;
        -webkit-mask-image: none !important;
        -moz-context-properties: none !important;
        width: 16px !important;
        height: 16px !important;
      }
    `;
  }
  function open(target?: { libraryID: number; journal: string; tab?: "overview" | "compare" | "audit" | "authors" | "coauthors"; collectionID?: number | null }) {
    if (!allowed())
      return;
    const pane = win.ZoteroPane;
    const item = pane.getSelectedItems()?.[0];
    const parent = item?.parentItem || item;
    const library = target?.libraryID ?? parent?.libraryID ?? selectedLibraryIDs(pane)[0] ?? Zotero.Libraries.userLibraryID;
    const collectionID = target && "collectionID" in target ? (target.collectionID ?? null) : (selectedCollections(pane)[0]?.id ?? null);
    const journal = target ? target.journal : (parent?.itemType === "journalArticle" ? String(parent.getField("publicationTitle") || "") : "");
    if (current?.container.isConnected) {
      tabs.select(current.id);
      if (target) {
        const host = doc.createElementNS("http://www.w3.org/1999/xhtml", "div") as HTMLElement;
        host.id = "metaflow-statistics-page";
        host.style.cssText = "display:block;flex:1;min-width:0;min-height:0;width:100%;height:100%;overflow:auto";
        current.container.replaceChildren(host);
        mountDashboard(host, win, library, journal, target.tab, collectionID);
      }
      return;
    }
    const tab = tabs.add({
      type: "metaflow-statistics",
      title: t("panel"),
      select: true,
      data: {},
      onClose: () => {
        if (current?.id === tab.id)
          current = undefined;
      },
    });
    current = tab;
    ensureTabIconStyle(tab.id);
    const host = doc.createElementNS("http://www.w3.org/1999/xhtml", "div") as HTMLElement;
    host.id = "metaflow-statistics-page";
    host.style.cssText = "display:block;flex:1;min-width:0;min-height:0;width:100%;height:100%;overflow:auto";
    tab.container.style.overflow = "hidden";
    tab.container.append(host);
    mountDashboard(host, win, library, journal, target?.tab, collectionID);
  }
  function remove() {
    win.clearTimeout?.(timer);
    button?.remove();
    button = undefined;
    tabStyle?.remove();
    tabStyle = undefined;
    if (current?.container.isConnected)
      tabs.close(current.id);
    current = undefined;
  }
  function sync() {
    if (!allowed()) {
      remove();
      return;
    }
    const bar = doc.getElementById?.("zotero-item-toolbar") || doc.getElementById?.("zotero-items-toolbar") || doc.getElementById?.("zotero-tb");
    if (!bar) {
      if (attempts++ < 5 && win.setTimeout)
        timer = win.setTimeout(sync, 400);
      return;
    }
    if (button?.isConnected || doc.getElementById("metaflow-statistics-button"))
      return;
    ensureTabIconStyle();
    const btn = (doc as any).createXULElement("toolbarbutton") as HTMLElement;
    btn.id = "metaflow-statistics-button";
    btn.className = "zotero-tb-button toolbarbutton-1 chromeclass-toolbar-additional";
    btn.setAttribute("tooltiptext", `Zotero MetaFlow · ${t("panel")}`);
    btn.setAttribute("aria-label", t("panel"));
    btn.setAttribute("image", iconUrl);
    btn.style.cssText = "cursor:pointer;min-width:28px;width:28px;height:28px;padding:4px;margin-inline:2px";
    btn.addEventListener("command", () => open());
    const before = [...bar.children].find(el => el.localName === "toolbarspring" || (el.localName === "spacer" && Number(el.getAttribute("flex")) > 0) || el.id.startsWith("zotero-tb-search") || el.classList.contains("search-box"));
    bar.insertBefore(btn, before || null);
    button = btn;
  }
  const stop = observeHostPrefs(["timeline.showStats", "subsystem.timeline", "subsystem.authors"], sync);
  const stopBus = resolveAddonHost()?.kernel?.bus?.on("timeline:open-stats", (payload: { libraryID: number; journal: string; tab?: "overview" | "compare" | "audit" | "authors" | "coauthors"; collectionID?: number | null; window?: Window }) => {
    if (payload.window && payload.window !== win)
      return;
    open({ libraryID: payload.libraryID, journal: payload.journal, tab: payload.tab, collectionID: payload.collectionID });
  });
  sync();
  return () => {
    stopBus?.();
    stop();
    remove();
  };
}
