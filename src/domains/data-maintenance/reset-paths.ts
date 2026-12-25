import { preferenceListeners } from "../../services/preferences/preference-listeners";
import { getPref, setPref } from "../../services/preferences/prefs";
import { switchCacheDirectory } from "../../services/storage/cache-directory-migration";
import { metaflowCacheDirectory } from "../../services/storage/cache-paths";
import { builtinAbbreviationPath } from "../../utils/builtin-abbreviation-file";
import { getString } from "../../utils/locale";
import { cacheDirectoryErrorMessage, refreshCacheUsage, syncCachePathDisplay } from "./cache-settings";

export function setupCustomDataReset(pane: Element) {
  const listen = preferenceListeners(pane);
  for (const input of pane.querySelectorAll<HTMLInputElement>("input[readonly][preference]")) {
    const button = input.ownerDocument.createElementNS("http://www.w3.org/1999/xhtml", "button") as HTMLButtonElement;
    button.type = "button";
    input.ownerDocument.l10n!.setAttributes(button, "metaref-settings-custom-data-reset");
    button.dataset.resetPath = "true";
    if (!input.closest("[data-journal-database]")) {
      const handleReset = () => {
        if (input.parentElement!.hasAttribute("data-busy"))
          return;
        const status = input.parentElement!.querySelector(".metaref-custom-data-status");
        if (status)
          status.textContent = "";
        const key = input.getAttribute("preference")!.replace(`${addon.data.config.prefsPrefix}.`, "");
        if (key !== "cache.customDirectory") {
          input.value = "";
          const win = input.ownerDocument.defaultView as Window & typeof globalThis;
          input.dispatchEvent(new win.Event("change", { bubbles: true }));
        }
        if (key === "rule.require-journal-abbr.customDataPath") {
          input.value = builtinAbbreviationPath();
          setPref(key as any, input.value);
          setPref("rule.require-journal-abbr.sourceMode", "auto");
          const source = pane.querySelector<HTMLSelectElement>("select[data-abbr-option='sourceMode']");
          if (source)
            source.value = "auto";
        }
        else if (key === "cache.customDirectory") {
          const row = input.parentElement as HTMLElement;
          const buttons = [...row.querySelectorAll<HTMLButtonElement>("button")];
          row.setAttribute("data-busy", "true");
          row.setAttribute("aria-busy", "true");
          buttons.forEach(btn => btn.disabled = true);
          if (status)
            status.textContent = getString("settings-file-working");
          void switchCacheDirectory("").then(async ({ auditSaved }) => {
            syncCachePathDisplay(pane);
            if (status)
              status.textContent = getString("cache-directory-default-ready", { args: { path: metaflowCacheDirectory() } });
            if (status && !auditSaved)
              status.textContent += ` ${getString("cache-directory-audit-failed")}`;
            await refreshCacheUsage(pane);
          }).catch((error) => {
            syncCachePathDisplay(pane);
            if (status)
              status.textContent = cacheDirectoryErrorMessage(error);
          }).finally(() => {
            row.removeAttribute("data-busy");
            row.removeAttribute("aria-busy");
            buttons.forEach(btn => btn.disabled = input.disabled || (btn.dataset.resetPath === "true" && !getPref("cache.customDirectory")));
          });
        }
        else { setPref(key as any, ""); }
      };
      listen(button, "click", handleReset);
      listen(button, "command", handleReset);
    }
    input.parentElement!.appendChild(button);
  }
}
