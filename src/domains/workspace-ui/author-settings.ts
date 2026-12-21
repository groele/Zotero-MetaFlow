import { resolveAddonHost } from "../../kernel/host-globals";
import { preferenceListeners } from "../../services/preferences/preference-listeners";
import { getPref, setPref } from "../../services/preferences/prefs";
import { selectedCollections, selectedLibraryIDs } from "../../utils/selection";
import { flashSavedFeedback } from "./settings-bridgeflow-ui";

const VALID_FORMATS = new Set(["full", "last-name", "cjk-compact"]);
const VALID_PROVIDERS = new Set(["scholar", "openalex", "orcid", "cnki"]);
const VALID_SECONDARY = new Set(["", "scholar", "openalex", "orcid", "cnki"]);
const VALID_MIN_PAPERS = new Set(["1", "2", "3"]);

export function setupAuthorSettings(pane: Element) {
  const listen = preferenceListeners(pane);
  const colsToggle = pane.querySelector<HTMLInputElement & { checked?: boolean }>("#metaref-authors-columns-enabled");
  const showCountToggle = pane.querySelector<HTMLInputElement & { disabled?: boolean }>("#metaref-authors-columns-show-count");
  const advisorToggle = pane.querySelector<HTMLInputElement & { disabled?: boolean }>("#metaref-authors-columns-include-advisor");
  const formatSelect = pane.querySelector<HTMLSelectElement>("#metaref-authors-columns-format");
  const primarySelect = pane.querySelector<HTMLSelectElement>("#metaref-authors-lookup-provider");
  const secondarySelect = pane.querySelector<HTMLSelectElement>("#metaref-authors-lookup-secondary");
  const minPapersSelect = pane.querySelector<HTMLSelectElement>("#metaref-authors-stats-min-papers");
  const teamToggle = pane.querySelector<HTMLInputElement & { disabled?: boolean }>("#metaref-authors-team-enabled");
  const openDashboardBtn = pane.querySelector<HTMLElement>("#metaref-authors-open-dashboard");
  const subBox = pane.querySelector<HTMLElement>("#metaref-author-columns-options");

  const updateDependencies = () => {
    const enabled = getPref("authors.columns.enabled", true) !== false;
    if (subBox)
      subBox.setAttribute("data-disabled", String(!enabled));
    if (showCountToggle)
      showCountToggle.disabled = !enabled;
    if (advisorToggle)
      advisorToggle.disabled = !enabled;
    if (formatSelect)
      formatSelect.disabled = !enabled;
    if (teamToggle) {
      const teamOff = getPref("subsystem.authors", true) === false
        || getPref("subsystem.timeline", true) === false
        || getPref("timeline.showStats", true) === false;
      teamToggle.disabled = teamOff;
    }
  };

  const sync = () => {
    if (formatSelect) {
      const val = String(getPref("authors.columns.format" as any, "full") || "full");
      formatSelect.value = VALID_FORMATS.has(val) ? val : "full";
    }
    if (primarySelect) {
      const val = String(getPref("authors.lookup.provider" as any, "scholar") || "scholar");
      primarySelect.value = VALID_PROVIDERS.has(val) ? val : "scholar";
    }
    if (secondarySelect) {
      const val = String(getPref("authors.lookup.secondary" as any, "openalex") ?? "openalex");
      secondarySelect.value = VALID_SECONDARY.has(val) ? val : "openalex";
    }
    if (minPapersSelect) {
      const val = String(getPref("authors.stats.minPapers" as any, 1) ?? 1);
      minPapersSelect.value = VALID_MIN_PAPERS.has(val) ? val : "1";
    }
    updateDependencies();
  };

  const bindSelect = (el: HTMLSelectElement | null, pref: string, valid: Set<string>, asNumber = false) => {
    if (!el)
      return;
    listen(el, "change", () => {
      if (valid.has(el.value)) {
        setPref(pref as any, asNumber ? Number(el.value) : el.value);
        flashSavedFeedback(pane);
      }
    });
  };

  bindSelect(formatSelect, "authors.columns.format", VALID_FORMATS);
  bindSelect(primarySelect, "authors.lookup.provider", VALID_PROVIDERS);
  bindSelect(secondarySelect, "authors.lookup.secondary", VALID_SECONDARY);
  bindSelect(minPapersSelect, "authors.stats.minPapers", VALID_MIN_PAPERS, true);
  if (colsToggle)
    listen(colsToggle, "command", updateDependencies);
  if (openDashboardBtn) {
    listen(openDashboardBtn, "command", () => {
      const mainWin = Zotero.getMainWindow?.();
      const libID = selectedLibraryIDs(mainWin?.ZoteroPane)[0] ?? Zotero.Libraries.userLibraryID;
      const collectionID = selectedCollections(mainWin?.ZoteroPane)[0]?.id ?? null;
      resolveAddonHost()?.kernel?.bus?.emit("timeline:open-stats", { libraryID: libID, journal: "", tab: "authors", collectionID, window: mainWin || undefined });
      mainWin?.focus?.();
    });
  }
  listen(pane, "metaref-preferences-synced", sync);
  sync();
}
