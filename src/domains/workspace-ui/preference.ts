import { homepage } from "../../../package.json";
import { resolveAddonHost } from "../../kernel/host-globals";
import { dedupeAndRegisterPreferencePane, unregisterPluginPreferencePanes } from "../../services/host";
import { setupBatchFeedback } from "../../services/lint/batch-feedback";
import { releasePreferenceListeners } from "../../services/preferences/preference-listeners";
import { watchPreferencePane } from "../../services/preferences/preference-window";
import { getString } from "../../utils/locale";
import { setupAuthorSettings } from "./author-settings";
import { setupCreatorDisambiguationSettings } from "./creator-disambiguation-settings";
import { setupCustomDataFiles } from "./custom-data-settings";
import { setupDiagnosticActions } from "./diagnostic-ui";
import { setupGovernanceProfilesSettings } from "./governance-profiles-settings";
import { setupJournalDatabases, setupJournalShareSettings } from "./journal-database-settings";
import { setupAbbreviationSettings, setupIntegrationStatus } from "./settings-abbrev";
import { setupFunctionCards } from "./settings-cards";
import { setupDependencies } from "./settings-dependencies";
import { setupEasyScholarConnectionTest, setupEasyScholarSettings } from "./settings-easyscholar";
import { setupMenuSettings } from "./settings-menu";
import { setupSettingsPanel } from "./settings-panel";
import { setupShortcutInputs } from "./settings-shortcuts";
import { setupTimelineSettings } from "./timeline-settings";
import { setupToolCenter } from "./tool-center";
import { setupWorkflowSettings } from "./workflow-settings";

const initializedPanes = new WeakSet<Element>();
const preferenceWindows = new Map<Window, () => void>();
let preferenceRegistration: Promise<string> | undefined;

export async function registerPrefs() {
  if (preferenceRegistration)
    return preferenceRegistration;
  const src = `${rootURI}content/preferences.xhtml`;
  preferenceRegistration = dedupeAndRegisterPreferencePane({
    id: "metaref-settings",
    pluginID: addon.data.config.addonID,
    src,
    scripts: [`${rootURI}content/scripts/preferences.js`],
    label: getString("prefs-title"),
    image: `${rootURI}content/icons/metaref-96.png`,
    stylesheets: [`${rootURI}content/preferences.css`],
    helpURL: homepage,
    isAlive: () => Boolean(addon?.data?.alive),
  });
  try {
    return await preferenceRegistration;
  }
  catch (error) {
    preferenceRegistration = undefined;
    throw error;
  }
}

export function registerPrefsWindow(win: Window) {
  if (preferenceWindows.has(win) || !addon.data.alive)
    return;
  const stopWatching = watchPreferencePane(win, addon.data.config.addonRef, registerPrefsScripts);
  const cleanup = () => {
    stopWatching();
    releasePreferenceListeners(win.document);
    win.removeEventListener("unload", cleanup);
    preferenceWindows.delete(win);
    if (addon.data.prefs?.window === win)
      addon.data.prefs = undefined;
  };
  win.addEventListener("unload", cleanup, { once: true });
  preferenceWindows.set(win, cleanup);
}

export function unregisterPrefsWindows() {
  for (const cleanup of preferenceWindows.values())
    cleanup();
  releasePreferenceListeners();
  preferenceRegistration = undefined;
  unregisterPluginPreferencePanes(addon.data.config.addonID);
}

export function registerPrefsScripts(_window: Window) {
  if (!addon.data.alive)
    return;
  if (!addon.data.prefs) {
    addon.data.prefs = {
      window: _window,
    };
  }
  else {
    addon.data.prefs.window = _window;
  }

  const pane = _window.document.getElementById(addon.data.config.addonRef);
  if (!pane || initializedPanes.has(pane))
    return;
  initializedPanes.add(pane);

  // 1. 各功能与业务设置卡片排布与组装
  setupAbbreviationSettings(pane);
  setupMenuSettings(pane);
  setupEasyScholarSettings(pane);
  setupCreatorDisambiguationSettings(pane);
  setupAuthorSettings(pane);
  setupGovernanceProfilesSettings(pane);
  setupTimelineSettings(pane);
  setupWorkflowSettings(pane);
  setupToolCenter(pane);
  resolveAddonHost()?.kernel?.ports?.get?.("review-duplicates")?.setupSettingsPane?.(pane);
  setupFunctionCards(pane);
  resolveAddonHost()?.kernel?.ports?.get("data-maintenance")?.setupSettingsPane(pane);
  setupCustomDataFiles(pane);
  setupJournalDatabases(pane);
  setupJournalShareSettings(pane);
  setupDependencies(pane);
  setupEasyScholarConnectionTest(pane);
  setupShortcutInputs(pane);
  setupSettingsPanel(pane);
  setupBatchFeedback(pane);
  setupDiagnosticActions(pane);
  setupIntegrationStatus(pane);
}
