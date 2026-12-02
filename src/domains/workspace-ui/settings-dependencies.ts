import { observeHostPrefs } from "../../kernel/pref-service";
import { builtinAbbreviationPath } from "../../utils/builtin-abbreviation-file";
import { flushCacheAudit, recordCacheAuditEvent, resetCacheAuditSession } from "../../utils/cache-audit";
import { metaflowCacheDirectory } from "../../utils/cache-paths";
import { flushJournalRankingIndex, resetJournalRankingIndex } from "../../utils/journal-ranking-index";
import { getString } from "../../utils/locale";
import { preferenceLifetime, preferenceListeners } from "../../utils/preference-listeners";
import { getPref, setPref } from "../../utils/prefs";
import { flushRuntimeData } from "../../utils/runtime-data-storage";
import { flushServiceCache, resetServiceCacheSession } from "../../utils/service-cache-storage";
import { refreshCacheUsage, syncCachePathDisplay } from "./cache-settings";

export function setupCustomDataReset(pane: Element) {
  const listen = preferenceListeners(pane);
  for (const input of pane.querySelectorAll<HTMLInputElement>("input[readonly][preference]")) {
    const button = input.ownerDocument.createXULElement("button");
    input.ownerDocument.l10n!.setAttributes(button, "metaref-settings-custom-data-reset");
    button.setAttribute("native", "true");
    button.dataset.resetPath = "true";
    if (!input.closest("[data-journal-database]")) {
      listen(button, "command", () => {
        if (input.parentElement!.hasAttribute("data-busy"))
          return;
        const status = input.parentElement!.querySelector(".metaref-custom-data-status");
        if (status)
          status.textContent = "";
        const key = input.getAttribute("preference")!.replace(`${addon.data.config.prefsPrefix}.`, "");
        input.value = "";
        const win = input.ownerDocument.defaultView as Window & typeof globalThis;
        input.dispatchEvent(new win.Event("change", { bubbles: true }));
        if (key === "rule.require-journal-abbr.customDataPath") {
          input.value = builtinAbbreviationPath();
          setPref(key as any, input.value);
          setPref("rule.require-journal-abbr.sourceMode", "auto");
          const source = pane.querySelector<HTMLSelectElement>("select[data-abbr-option='sourceMode']");
          if (source)
            source.value = "auto";
        }
        else if (key === "cache.customDirectory") {
          void Promise.allSettled([
            flushServiceCache(),
            flushRuntimeData(),
            flushJournalRankingIndex(),
            flushCacheAudit(),
          ]).then(async () => {
            setPref("cache.customDirectory", "");
            resetServiceCacheSession();
            resetJournalRankingIndex();
            resetCacheAuditSession();
            syncCachePathDisplay(pane);
            if (status)
              status.textContent = getString("cache-directory-default-ready", { args: { path: metaflowCacheDirectory() } });
            await recordCacheAuditEvent({
              category: "directory",
              action: "directory-reset",
              target: "directory",
              outcome: "ok",
              actor: "user",
              noteCode: "default-dir",
            });
            await refreshCacheUsage(pane);
          });
        }
        else { setPref(key as any, ""); }
      });
    }
    input.parentElement!.appendChild(button);
  }
}

export function setupDependencies(pane: Element) {
  const listen = preferenceListeners(pane);
  const signal = preferenceLifetime(pane);
  const prefix = `${addon.data.config.prefsPrefix}.`;
  const controls = [...pane.querySelectorAll<HTMLInputElement>("[preference]")];
  const key = (control: Element) => control.getAttribute("preference")!.replace(prefix, "");
  const parents = controls.filter(control => control.localName === "checkbox" || control.type === "checkbox")
    .map(control => ({ control, prefix: `${key(control)}.` }));
  const dependencies = controls.map(control => ({
    control,
    parents: parents.filter(parent => parent.control !== control && key(control).startsWith(parent.prefix)),
  }));
  const auto = controls.find(control => key(control) === "lint.onAdded");
  const importSteps = controls.filter(control => ["lint.onGroup", "metadata.autoUpdateOnAdded", "easyscholar.autoUpdateOnAdded"].includes(key(control)));
  const tldrParent = controls.find(control => key(control) === "workflow.tldrEnabled");
  const tldrChild = controls.find(control => key(control) === "workflow.tldrShowInInfoPane");
  const actionsPaneParent = controls.find(control => key(control) === "workflow.showActionsPane");
  const actionsPanePositionSelect = typeof pane.querySelector === "function"
    ? pane.querySelector<HTMLSelectElement>("#metaref-actions-pane-position")
    : null;
  const actionsPanePositionRow = typeof pane.querySelector === "function"
    ? pane.querySelector<HTMLElement>("#metaref-actions-pane-position-row")
    : null;
  const abbrParent = controls.find(control => key(control) === "rule.require-journal-abbr");
  const abbrSelects = typeof pane.querySelectorAll === "function"
    ? [...pane.querySelectorAll<HTMLSelectElement>("select[data-abbr-option]")]
    : [];
  const update = () => {
    if (signal.aborted || !pane.isConnected || !addon.data.alive)
      return;
    for (const { control, parents } of dependencies) {
      if (parents.length)
        control.disabled = parents.some(parent => !parent.control.checked);
    }
    if (abbrParent) {
      for (const select of abbrSelects) {
        select.disabled = !abbrParent.checked;
        select.closest(".subordinate-row")?.classList.toggle("is-disabled", select.disabled);
      }
    }
    if (auto) {
      for (const step of importSteps)
        step.disabled = !auto.checked;
    }
    if (tldrParent && tldrChild)
      tldrChild.disabled = !tldrParent.checked;
    if (actionsPaneParent && actionsPanePositionSelect) {
      actionsPanePositionSelect.disabled = !actionsPaneParent.checked;
      actionsPanePositionRow?.classList.toggle("is-disabled", !actionsPaneParent.checked);
    }
    for (const button of pane.querySelectorAll<HTMLButtonElement>("hbox button")) {
      if (button.closest("[data-busy='true']")) {
        button.disabled = true;
        continue;
      }
      const input = button.parentElement?.querySelector("input[preference]") as HTMLInputElement | null;
      if (input)
        button.disabled = input.disabled || (button.dataset.resetPath === "true" && !getPref(key(input) as any));
    }
    for (const control of controls)
      control.closest(".metaref-check-option, .subordinate-row")?.classList.toggle("is-disabled", control.disabled);
    for (const custom of pane.querySelectorAll<HTMLInputElement>(".metaref-check-option > input"))
      custom.closest(".metaref-check-option")?.classList.toggle("is-disabled", custom.disabled);
  };
  const schedule = () => {
    void Promise.resolve().then(update);
  };
  let syncQueued = false;
  const syncPreferences = () => {
    if (syncQueued)
      return;
    syncQueued = true;
    void Promise.resolve().then(() => {
      syncQueued = false;
      if (signal.aborted || !pane.isConnected || !addon.data.alive)
        return;
      // Host bindings may update checked after the preference observer callback.
      for (const control of controls) {
        if (control.localName === "checkbox" || control.type === "checkbox") {
          const current = getPref(key(control) as any);
          if (typeof current === "boolean")
            control.checked = current;
        }
      }
      const Event = (pane.ownerDocument!.defaultView as Window & typeof globalThis).Event;
      pane.dispatchEvent(new Event("metaref-preferences-synced"));
      update();
    });
  };
  listen(pane, "command", update);
  listen(pane, "change", update);
  listen(pane, "syncfrompreference", schedule, true);
  const manualPrefKeys = [
    "rule.require-journal-abbr.sourceMode",
    "rule.require-journal-abbr.profile",
    "rule.require-journal-abbr.matchMode",
    "rule.require-journal-abbr.existingPolicy",
    "rule.require-journal-abbr.letterCase",
    "workflow.tldrTarget",
    "workflow.actionsPanePosition",
    "insights.esiSourcePriority",
    "insights.natureSourcePriority",
    "insights.shareMode",
    "insights.shareSilentFormat",
    "duplicates.defaultAction",
    "duplicates.masterStrategy",
    "duplicates.concurrency",
  ];
  const keys = [...new Set([...controls.map(key), ...manualPrefKeys])];
  observeHostPrefs(keys, syncPreferences, signal);
  update();
}
