import type { BatchResult } from "../../../services/lint/runner";
import { observeHostPrefs } from "../../../kernel/pref-service";
import { EASYSCHOLAR_FIELD_DEFINITIONS } from "../../../services/journals/easyscholar";
import { cachedJournalInsights, clearJournalInsights, getJournalInsights, loadJournalInsights } from "../../../services/journals/journal-insights";
import { hasEnabledJournalMetrics, isJournalIndexEnabled } from "../../../services/journals/journal-permissions";
import { journalRankingRows } from "../../../services/journals/journal-ranking-rows";
import { getEnabledEasyScholarFields } from "../../../services/metadata/easyscholar-rule";
import {
  supportsRankings,
  supportsSection,
} from "../../../services/metadata/preprint-status";
import { isWritableItem } from "../../../services/transactions/item-write-policy";
import { cleanupResourcesSync } from "../../../utils/cleanup";
import { redrawItemValues } from "../../../utils/item-value-refresh";
import { getLocaleID, getString } from "../../../utils/locale";
import { createLogger } from "../../../utils/logger";
import { NavigationQueryCache } from "../../../utils/navigation-query-cache";
import { registerExtraColumns } from "../item-tree";
import { renderJournalPaneCard } from "./cards";
import { clearJournalPaneFragmentCache } from "./fragment-cache";
import { applyJournalMessages, rememberMessages } from "./messages";
import { journalPaneItem } from "./section-context";
import { ensureJournalPaneStyles } from "./styles";

export {
  extractArxivID,
  extractPreprintDOI,
  isUnconvertedArxivPreprint,
  isUnconvertedBiorxivPreprint,
  isUnrevivedSnapshot,
  supportsRankings,
  supportsSection,
} from "../../../services/metadata/preprint-status";
export { clearJournalPaneFragmentCache, getJournalPaneFragmentCacheStats } from "./fragment-cache";
export { createCheckSvgIcon, createShareSvgIcon } from "./icons";
export { ensureJournalPaneStyles } from "./styles";

let sectionID: string | undefined;
let stopPrefObserver: (() => void) | undefined;
const refreshers = new Map<HTMLElement, () => Promise<void>>();
const sectionItems = new WeakMap<HTMLElement, number>();
const renders = new WeakMap<HTMLElement, object>();
const queryMessages = new Map<number, { level?: string; message: string }[]>();
const navigationListeners = new Map<Document, EventListener>();
const updating = new Map<number, symbol>();
const summaryFrames = new Map<HTMLElement, () => void>();
const navigationQueries = new NavigationQueryCache();
let settingsRefreshPending = false;
let settingsRevision = 0;
function navigationQueryKey(item: Zotero.Item) {
  return JSON.stringify([
    settingsRevision,
    item.itemType,
    ...["publicationTitle", "conferenceName", "ISSN", "extra"].map(field => item.getField(field as _ZoteroTypes.Item.ItemField)),
  ]);
}
const logger = createLogger("journal-pane");

export function registerJournalPane() {
  if (sectionID)
    return;
  const icon = `${rootURI}content/icons/metaref.svg`;
  const id = Zotero.ItemPaneManager.registerSection({
    paneID: "metaref-journal-insights",
    pluginID: addon.data.config.addonID,
    header: { icon, l10nID: getLocaleID("journal-insights-heading")! },
    sidenav: { icon, l10nID: getLocaleID("journal-insights-heading")! },
    onInit({ body, doc, refresh, setEnabled }) {
      ensureJournalPaneStyles(doc || body.ownerDocument);
      const hideSummary = () => {
        const summary = (body.closest("collapsible-section") || body.parentElement)?.querySelector<HTMLElement>(".head .title-box .summary, .summary");
        if (summary && !summary.textContent?.trim())
          summary.style.display = "none";
      };
      hideSummary();
      const win = (doc || body.ownerDocument)?.defaultView;
      summaryFrames.get(body)?.();
      if (typeof win?.requestAnimationFrame === "function") {
        let frame: number;
        const cancel = () => {
          summaryFrames.delete(body);
          win.cancelAnimationFrame?.(frame);
        };
        summaryFrames.set(body, cancel);
        frame = win.requestAnimationFrame(() => {
          if (summaryFrames.get(body) === cancel) {
            summaryFrames.delete(body);
            hideSummary();
          }
        });
      }
      if (!navigationListeners.has(doc)) {
        const listener: EventListener = (event) => {
          const mouse = event as MouseEvent;
          if (mouse.button !== 0 || mouse.detail > 1)
            return;
          const button = (event.target as Element)?.closest?.("item-pane-sidenav .btn[data-pane]");
          if (!button || button.getAttribute("data-pane") !== sectionID || button.hasAttribute("disabled"))
            return;
          const sidenav = button.closest("item-pane-sidenav") as Element & { container?: Element };
          const activeBody = [...refreshers.keys()].find(node => node.ownerDocument === doc && sidenav.container?.contains(node));
          const item = activeBody && journalPaneItem(activeBody);
          if (item && isWritableItem(item) && supportsRankings(item) && !updating.has(item.id))
            void completeFromNavigation(item).catch(error => logger.error(error));
        };
        doc.addEventListener("click", listener);
        navigationListeners.set(doc, listener);
      }
      refreshers.set(body, async () => {
        const item = journalPaneItem(body);
        setEnabled(supportsSection(item));
        await refresh();
      });
    },
    onDestroy({ body }) {
      summaryFrames.get(body)?.();
      refreshers.delete(body);
      sectionItems.delete(body);
      renders.delete(body);
      const doc = body.ownerDocument;
      if (doc && ![...refreshers.keys()].some(node => node.ownerDocument === doc)) {
        const listener = navigationListeners.get(doc);
        if (listener)
          doc.removeEventListener("click", listener);
        navigationListeners.delete(doc);
      }
    },
    onItemChange({ item, body, setEnabled }) {
      const enabled = supportsSection(item);
      // Zotero may set the same item again and then skip both render hooks.
      if (!enabled || !item?.id || sectionItems.get(body) !== item.id) {
        renders.delete(body);
        body.replaceChildren();
        sectionItems.delete(body);
      }
      body.style.cssText = "padding:0;margin:0;box-sizing:border-box;";
      setEnabled(enabled);
      ensureJournalPaneStyles(body.ownerDocument);
      const summary = (body.closest("collapsible-section") || body.parentElement)?.querySelector<HTMLElement>(".head .title-box .summary, .summary");
      if (summary && !summary.textContent?.trim())
        summary.style.display = "none";
    },
    onRender({ body, item, setEnabled }) {
      renders.delete(body);
      const enabled = supportsSection(item);
      setEnabled(enabled);
      const doc = body.ownerDocument || Zotero.getMainWindow()?.document;
      ensureJournalPaneStyles(doc);
      body.style.cssText = "padding:0;margin:0;box-sizing:border-box;";
      const summary = (body.closest("collapsible-section") || body.parentElement)?.querySelector<HTMLElement>(".head .title-box .summary, .summary");
      if (summary && !summary.textContent?.trim())
        summary.style.display = "none";
      if (!enabled) {
        body.replaceChildren();
        return;
      }
      sectionItems.set(body, item.id);
      if (body.firstElementChild?.classList?.contains("metaref-journal-pane-wrap") && item && cachedJournalInsights(item))
        return;
      if (doc) {
        const loading = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
        loading.className = "metaref-journal-pane-wrap";
        loading.textContent = getString("journal-insights-loading");
        body.replaceChildren(loading);
      }
      else {
        body.textContent = getString("journal-insights-loading");
      }
    },
    onToggle(context) {
      const { body, item } = context;
      if (!body.closest("collapsible-section")?.hasAttribute("open") || body.firstElementChild || !item || !supportsSection(item))
        return;
      sectionItems.set(body, item.id);
      void renderJournalPaneCard(context, { queryMessages, renders, refreshJournalPane }).catch(error => logger.error(error));
    },
    onAsyncRender: (context) => {
      return renderJournalPaneCard(context, {
        queryMessages,
        renders,
        refreshJournalPane,
      });
    },
  });
  if (id)
    sectionID = id;
  stopPrefObserver?.();
  stopPrefObserver = observeHostPrefs(
    [
      "insights.showPane",
      "timeline.showInPane",
      "timeline.showStats",
      "insights.esiCustomDataPath",
      "insights.esiFormat",
      "insights.natureCustomDataPath",
      "insights.esiSourcePriority",
      "insights.natureSourcePriority",
      "insights.natureDatasetUUID",
      "easyscholar.secretKey",
      "easyscholar.showFieldProvenance",
      "insights.natureEnabled",
      ...EASYSCHOLAR_FIELD_DEFINITIONS.map(field => `easyscholar.fields.${field.key}`),
    ],
    (pref) => {
      if (pref === "insights.showPane" || pref === "timeline.showInPane" || pref === "timeline.showStats" || pref === "easyscholar.showFieldProvenance") {
        void refreshJournalPane().catch(error => logger.error(error));
        return;
      }
      if (pref.endsWith("DataPath"))
        clearJournalInsights();
      refreshData();
    },
  );
}

async function completeFromNavigation(item: Zotero.Item) {
  if (!addon?.data?.alive || !item || !isWritableItem(item))
    return;
  if (!hasEnabledJournalMetrics() || navigationQueries.has(item.id, navigationQueryKey(item)))
    return;
  if (Zotero.Prefs?.get?.(`${addon.data.config.prefsPrefix}.insights.queryOnNavigation`, true) !== true)
    return;
  const ticket = Symbol("journal-pane-refresh");
  updating.set(item.id, ticket);
  const current = () => updating.get(item.id) === ticket && addon.data.alive;
  try {
    const insights = await getJournalInsights(item);
    if (!current())
      return;
    const saved = new Set(journalRankingRows(String(item.getField("extra") || ""), item).map(row => row.key));
    const enabled = getEnabledEasyScholarFields();
    const secretKey = typeof Zotero !== "undefined" && Zotero.Prefs?.get
      ? String(Zotero.Prefs.get(`${addon.data.config.prefsPrefix}.easyscholar.secretKey`, true) || "").trim()
      : "";
    const missingRankings = Boolean(secretKey) && EASYSCHOLAR_FIELD_DEFINITIONS.some(field => enabled.has(field.key) && !saved.has(field.key));
    const missingIndexes = Boolean(secretKey) && item.itemType === "journalArticle" && ((isJournalIndexEnabled("esi") && (!insights.categories.length || insights.esiAPIWarning)) || (isJournalIndexEnabled("nature") && (insights.natureIndex === undefined || insights.natureAPIWarning)));
    if (!missingRankings && !missingIndexes) {
      navigationQueries.remember(item.id, navigationQueryKey(item), false);
      return;
    }
    rememberMessages(queryMessages, item.id, [{ message: getString("journal-insights-loading") }]);
    await refreshJournalPane([item.id]);
    if (!current())
      return;
    const result = await addon.hooks.onRefreshJournal(item) as BatchResult | undefined;
    if (current() && !result?.cancelled) {
      const hasHardFailure = Boolean(result?.failed || result?.records.some(record => record.level === "error"));
      navigationQueries.remember(item.id, navigationQueryKey(item), hasHardFailure);
    }
  }
  catch (error) {
    if (!current())
      return;
    navigationQueries.remember(item.id, navigationQueryKey(item), true);
    rememberMessages(queryMessages, item.id, [{ level: "error", message: getString("journal-rankings-refresh-failed") }]);
    await refreshJournalPane([item.id]);
    throw error;
  }
  finally {
    if (updating.get(item.id) === ticket)
      updating.delete(item.id);
  }
}

function refreshData() {
  settingsRevision++;
  clearJournalPaneFragmentCache();
  if (settingsRefreshPending)
    return;
  settingsRefreshPending = true;
  let renderedRevision = settingsRevision;
  void Promise.resolve().then(async () => {
    renderedRevision = settingsRevision;
    if (!addon.data.alive)
      return;
    // Zotero emits an itemtree refresh per column. Coalesce the notifications
    // so concurrent React rebuilds cannot restore an obsolete selection.
    if (Zotero.DB?.executeTransaction) {
      await Zotero.DB.executeTransaction(async () => {
        if (addon.data.alive)
          registerExtraColumns();
        await Promise.resolve();
      });
    }
    else {
      registerExtraColumns();
    }
    await loadJournalInsights();
    if (addon.data.alive) {
      await redrawItemValues();
      await Promise.all([...refreshers.values()].map(refresh => refresh()));
    }
  }).catch(error => logger.error(error)).finally(() => {
    settingsRefreshPending = false;
    if (addon.data.alive && renderedRevision !== settingsRevision)
      refreshData();
  });
}

export async function refreshJournalInsights() {
  navigationQueries.clear();
  clearJournalPaneFragmentCache();
  clearJournalInsights();
  await loadJournalInsights();
  if (!addon.data.alive)
    return;
  await redrawItemValues();
  await Promise.all([...refreshers.values()].map(refresh => refresh()));
}

export async function refreshJournalPane(itemIDs?: number[]) {
  if (!addon.data.alive)
    return;
  await Promise.all([...refreshers].filter(([body]) => {
    const item = journalPaneItem(body);
    return !itemIDs || (item && itemIDs.includes(item.id));
  }).map(([, refresh]) => refresh()));
}

export function setJournalUpdateResult(itemIDs: number[], result?: BatchResult) {
  applyJournalMessages(queryMessages, itemIDs, result);
}

export function unregisterJournalPane() {
  const id = sectionID;
  sectionID = undefined;
  refreshers.clear();
  for (const cancel of summaryFrames.values())
    cancel();
  queryMessages.clear();
  clearJournalPaneFragmentCache();
  for (const [doc, listener] of navigationListeners)
    doc.removeEventListener("click", listener);
  navigationListeners.clear();
  updating.clear();
  navigationQueries.clear();
  cleanupResourcesSync([
    () => {
      stopPrefObserver?.();
      stopPrefObserver = undefined;
    },
    () => id && Zotero.ItemPaneManager.unregisterSection(id),
    clearJournalInsights,
  ], error => logger.error("Journal pane cleanup failed:", error));
}
