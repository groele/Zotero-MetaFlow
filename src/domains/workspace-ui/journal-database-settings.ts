import type { JournalDatasetKind } from "../../services/journals/journal-datasets";
import { resolveAddonHost } from "../../kernel/host-globals";
import { observeHostPrefs } from "../../kernel/pref-service";
import { journalDatabaseErrorMessage } from "../../services/journals/journal-database-error";
import {
  builtinJournalDatabasePath,
  exportJournalDatabase,
  validateJournalDatabase,
  writeBuiltinJournalDatabaseFile,
} from "../../services/journals/journal-database-file";
import { preferenceLifetime, preferenceListeners } from "../../services/preferences/preference-listeners";
import { getPref, setPref } from "../../services/preferences/prefs";
import { getString } from "../../utils/locale";

async function triggerJournalInsightsRefresh() {
  const kernel = resolveAddonHost()?.kernel;
  const port = kernel?.ports?.get?.("journal-insights");
  if (port?.refreshInsights) {
    await port.refreshInsights();
    return;
  }
  if (kernel?.bus?.emit)
    kernel.bus.emit("journal:refresh-requested", { reloadInsights: true });
}

export function setupJournalDatabases(pane: Element) {
  const listen = preferenceListeners(pane);
  const signal = preferenceLifetime(pane);
  const syncIndexSelects = () => {
    for (const select of pane.querySelectorAll<HTMLSelectElement>("select[data-index-policy]")) {
      const key = `insights.${select.dataset.indexPolicy}SourcePriority`;
      select.value = String(getPref(key as any, "local-only"));
    }
  };
  for (const select of pane.querySelectorAll<HTMLSelectElement>("select[data-index-policy]")) {
    const key = `insights.${select.dataset.indexPolicy}SourcePriority`;
    select.value = String(getPref(key as any, "local-only"));
    listen(select, "change", () => setPref(key as any, select.value));
  }
  listen(pane, "metaref-preferences-synced", syncIndexSelects);
  for (const kind of ["esi", "nature"] as JournalDatasetKind[]) {
    const key = kind === "esi" ? "insights.esiCustomDataPath" : "insights.natureCustomDataPath";
    const group = pane.querySelector(`[data-journal-database='${kind}']`)!;
    const status = group.querySelector<HTMLElement>(".journal-database-status")!;
    const buttons = [...group.querySelectorAll<HTMLButtonElement>("button")];
    const pathInput = group.querySelector<HTMLInputElement>("input[readonly]")!;
    const effectiveSourceLabel = (customPath: string) => customPath || `${getString("journal-database-builtin")} (${builtinJournalDatabasePath(kind)})`;
    const syncPathInput = () => {
      const customPath = String(getPref(key) || "");
      const displayPath = customPath || builtinJournalDatabasePath(kind);
      pathInput.value = displayPath;
      pathInput.title = displayPath;
    };
    syncPathInput();
    void writeBuiltinJournalDatabaseFile(kind).then(() => {
      if (!signal.aborted && pane.isConnected && addon.data.alive)
        syncPathInput();
    }).catch(() => {});
    listen(pathInput, "syncfrompreference", () => {
      void Promise.resolve().then(() => {
        if (!signal.aborted && pane.isConnected && addon.data.alive)
          syncPathInput();
      });
    });
    listen(pane, "metaref-preferences-synced", syncPathInput);
    observeHostPrefs([key], syncPathInput, signal);

    let busy = false;
    for (const action of ["choose", "validate", "export", "reload", "reset"] as const) {
      const button = action === "reset"
        ? group.querySelector("[data-l10n-id='metaref-settings-custom-data-reset']")!
        : group.querySelector(`#metaref-${kind}-${action}-custom-data-button`)!;
      const handleAction = async () => {
        if (busy)
          return;
        busy = true;
        group.setAttribute("data-busy", "true");
        group.setAttribute("aria-busy", "true");
        buttons.forEach(button => button.disabled = true);
        status.textContent = getString("journal-database-working");
        try {
          if (action === "reset") {
            const result = await validateJournalDatabase(kind, "");
            await writeBuiltinJournalDatabaseFile(kind);
            setPref(key, "");
            if (pane.isConnected && addon.data.alive)
              syncPathInput();
            await triggerJournalInsightsRefresh();
            if (pane.isConnected && addon.data.alive)
              status.textContent = getString("journal-database-valid", { args: { count: result.journals, source: effectiveSourceLabel("") } });
          }
          else if (action === "export") {
            const path = await new ztoolkit.FilePicker(getString("journal-database-export-title"), "save", [["JSON", "*.json"]], `metaref-${kind}-journals.json`, pane.ownerDocument?.defaultView ?? undefined).open();
            if (!path) {
              if (pane.isConnected && addon.data.alive)
                status.textContent = "";
              return;
            }
            await exportJournalDatabase(kind, path);
            if (pane.isConnected && addon.data.alive)
              status.textContent = getString("journal-database-exported", { args: { path } });
          }
          else {
            let path = getPref(key);
            if (action === "choose") {
              const selected = await new ztoolkit.FilePicker(getString("journal-database-choose-title"), "open", [["JSON", "*.json"], ["CSV", "*.csv"]], `metaref-${kind}-journals.json`, pane.ownerDocument?.defaultView ?? undefined).open();
              if (!selected) {
                if (pane.isConnected && addon.data.alive)
                  status.textContent = "";
                return;
              }
              path = selected;
            }
            const result = await validateJournalDatabase(kind, path);
            if (action === "choose") {
              setPref(key, path);
              if (pane.isConnected && addon.data.alive)
                syncPathInput();
            }
            await triggerJournalInsightsRefresh();
            if (pane.isConnected && addon.data.alive)
              status.textContent = getString("journal-database-valid", { args: { count: result.journals, source: effectiveSourceLabel(path) } });
          }
        }
        catch (error) {
          if (pane.isConnected && addon.data.alive)
            status.textContent = getString("journal-database-error", { args: { error: journalDatabaseErrorMessage(error) } });
          if (action !== "choose" && action !== "export")
            await triggerJournalInsightsRefresh().catch(refreshError => ztoolkit.log(refreshError));
        }
        finally {
          busy = false;
          if (pane.isConnected) {
            group.removeAttribute("data-busy");
            group.removeAttribute("aria-busy");
            buttons.forEach(button => button.disabled = pathInput.disabled || (button.dataset.resetPath === "true" && !getPref(key)));
          }
        }
      };
      listen(button, "command", handleAction);
      if (action === "reset")
        listen(button, "click", handleAction);
    }
  }
}

export function setupJournalShareSettings(pane: Element) {
  const listen = preferenceListeners(pane);
  const modeSelect = pane.querySelector<HTMLSelectElement>("#metaref-insights-share-mode");
  const formatSelect = pane.querySelector<HTMLSelectElement>("#metaref-insights-share-format");
  const formatRow = pane.querySelector<HTMLElement>("#metaref-insights-share-format-row");

  if (modeSelect) {
    modeSelect.value = String(getPref("insights.shareMode" as any, "silent"));
    const formatDesc = pane.querySelector<HTMLElement>("[data-l10n-id='metaref-insights-share-format-desc']");
    const updateFormatVisibility = () => {
      const isModal = modeSelect.value === "modal";
      if (formatSelect)
        formatSelect.disabled = isModal;
      if (formatRow)
        formatRow.hidden = isModal;
      if (formatDesc)
        formatDesc.hidden = isModal;
    };
    updateFormatVisibility();
    listen(modeSelect, "change", () => {
      setPref("insights.shareMode" as any, modeSelect.value);
      updateFormatVisibility();
    });
  }

  if (formatSelect) {
    formatSelect.value = String(getPref("insights.shareSilentFormat" as any, "image"));
    listen(formatSelect, "change", () => {
      setPref("insights.shareSilentFormat" as any, formatSelect.value);
    });
  }
  listen(pane, "metaref-preferences-synced", () => {
    if (modeSelect) {
      modeSelect.value = String(getPref("insights.shareMode" as any, "silent"));
      const isModal = modeSelect.value === "modal";
      if (formatSelect)
        formatSelect.disabled = isModal;
      if (formatRow)
        formatRow.hidden = isModal;
    }
    if (formatSelect)
      formatSelect.value = String(getPref("insights.shareSilentFormat" as any, "image"));
  });
}
