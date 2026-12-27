import { observeHostPrefs } from "../../kernel/pref-service";
import { preferenceLifetime, preferenceListeners } from "../../services/preferences/preference-listeners";
import { getPref } from "../../services/preferences/prefs";
import { SUBSYSTEM_TAB_BINDINGS, syncBridgeFlowBanners } from "./settings-bridgeflow-ui";

const tasks = Object.fromEntries(SUBSYSTEM_TAB_BINDINGS.map(({ tabId, subsystem }) => [tabId, subsystem]));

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
  const importSteps = controls.filter(control => ["workflow.formatOnAdded", "lint.onGroup", "metadata.autoUpdateOnAdded", "easyscholar.autoUpdateOnAdded"].includes(key(control)));
  const tldrParent = controls.find(control => key(control) === "workflow.tldrEnabled");
  const tldrChild = controls.find(control => key(control) === "workflow.tldrShowInInfoPane");
  const actionsPaneParent = controls.find(control => key(control) === "workflow.showActionsPane");
  const actionsPanePositionSelect = typeof pane.querySelector === "function"
    ? pane.querySelector<HTMLSelectElement>("#metaref-actions-pane-position")
    : null;
  const actionsPanePositionRow = typeof pane.querySelector === "function"
    ? pane.querySelector<HTMLElement>("#metaref-actions-pane-position-row")
    : null;
  const sidebarReport = controls.find(control => key(control) === "workflow.actionsPane.showBatchReport");
  const itemHistory = controls.find(control => key(control) === "workflow.actionsPane.showItemHistory");
  const quickChipsParent = controls.find(control => key(control) === "workflow.actionsPane.showQuickChips");
  const quickChipChildren = controls.filter(control => key(control).startsWith("workflow.actionsPane.chip."));
  const quickChipsBox = typeof pane.querySelector === "function"
    ? pane.querySelector<HTMLElement>("#metaref-actions-pane-chips-options")
    : null;
  const abbrParent = controls.find(control => key(control) === "rule.require-journal-abbr");
  const abbrSelects = typeof pane.querySelectorAll === "function"
    ? [...pane.querySelectorAll<HTMLSelectElement>("select[data-abbr-option]")]
    : [];
  const creatorStyleParent = controls.find(control => key(control) === "rule.correct-creators-name-style");
  const creatorStyleBox = typeof pane.querySelector === "function"
    ? pane.querySelector<HTMLElement>("#metaref-creator-storage-format-options")
    : null;
  const hygieneRolesParent = controls.find(control => key(control) === "duplicates.hygiene.classifyRoles");
  const hygieneRenameParent = controls.find(control => key(control) === "duplicates.hygiene.classifyRoles.renameFiles");
  const hygieneTemplateInput = controls.find(control => key(control) === "duplicates.hygiene.classifyRoles.filenameTemplate");
  const hygieneRoleTagsParent = controls.find(control => key(control) === "duplicates.hygiene.classifyRoles.addRoleTags");
  const hygieneFormatTagChild = controls.find(control => key(control) === "duplicates.hygiene.classifyRoles.addFormatTag");
  const hygieneTagTargetSelect = typeof pane.querySelector === "function"
    ? pane.querySelector<HTMLSelectElement>("#metaref-hygiene-tag-target")
    : null;
  const hygieneTagTargetRow = typeof pane.querySelector === "function"
    ? pane.querySelector<HTMLElement>("#metaref-hygiene-tag-target-row")
    : null;
  const timelineStatsParent = controls.find(control => key(control) === "timeline.showStats");
  const timelineStageChild = controls.find(control => key(control) === "timeline.stageAnalysis");
  const works = controls.find(control => key(control) === "authors.works.enabled");
  const onlineWorks = controls.find(control => key(control) === "authors.onlineWorks.enabled");
  const worksKey = controls.find(control => key(control) === "authors.openAlexApiKey");
  const itemCard = controls.find(control => key(control) === "authors.showItemCard");
  const authorsTeamChild = controls.find(control => key(control) === "authors.team.enabled");
  const update = () => {
    if (signal.aborted || !pane.isConnected || !addon.data.alive)
      return;
    for (const { control, parents } of dependencies) {
      if (parents.length)
        control.disabled = parents.some(parent => !parent.control.checked);
    }
    const tracking = controls.find(control => key(control) === "maintenance.tracking");
    for (const control of controls) {
      if (["maintenance.background", "maintenance.integrity"].includes(key(control)))
        control.disabled = !tracking?.checked || getPref("subsystem.enrichment", true) === false;
    }
    if (abbrParent) {
      for (const select of abbrSelects) {
        select.disabled = !abbrParent.checked;
        select.closest(".subordinate-row")?.classList.toggle("is-disabled", select.disabled);
      }
    }
    if (auto) {
      const stepSubsystems: Record<string, string> = {
        "workflow.formatOnAdded": "normalization",
        "metadata.autoUpdateOnAdded": "enrichment",
        "easyscholar.autoUpdateOnAdded": "journals",
      };
      for (const step of importSteps) {
        const sub = stepSubsystems[key(step)];
        const subOff = Boolean(sub && getPref((`subsystem.${sub}`) as any) === false);
        step.disabled = !auto.checked || subOff;
      }
    }
    if (tldrParent && tldrChild)
      tldrChild.disabled = !tldrParent.checked;
    if (actionsPaneParent && actionsPanePositionSelect) {
      actionsPanePositionSelect.disabled = !actionsPaneParent.checked;
      actionsPanePositionRow?.classList.toggle("is-disabled", !actionsPaneParent.checked);
    }
    if (actionsPaneParent && sidebarReport)
      sidebarReport.disabled = !actionsPaneParent.checked;
    if (itemHistory)
      itemHistory.disabled = !actionsPaneParent?.checked || !sidebarReport?.checked;
    if (actionsPaneParent && quickChipsParent) {
      quickChipsParent.disabled = !actionsPaneParent.checked;
      if (quickChipsBox)
        quickChipsBox.dataset.disabled = String(!actionsPaneParent.checked);
    }
    const chipsOff = Boolean(
      (actionsPaneParent && !actionsPaneParent.checked)
      || (quickChipsParent && !quickChipsParent.checked),
    );
    for (const child of quickChipChildren)
      child.disabled = chipsOff;
    if (creatorStyleParent && creatorStyleBox) {
      const off = !creatorStyleParent.checked;
      creatorStyleBox.inert = off;
      creatorStyleBox.dataset.disabled = String(off);
    }
    const hygieneRolesEnabled = !hygieneRolesParent || hygieneRolesParent.checked;
    if (hygieneTemplateInput && hygieneRenameParent)
      hygieneTemplateInput.disabled = !hygieneRolesEnabled || !hygieneRenameParent.checked;
    if (hygieneRoleTagsParent) {
      const tagsOff = !hygieneRolesEnabled || !hygieneRoleTagsParent.checked;
      if (hygieneFormatTagChild)
        hygieneFormatTagChild.disabled = tagsOff;
      if (hygieneTagTargetSelect)
        hygieneTagTargetSelect.disabled = tagsOff;
      hygieneTagTargetRow?.classList.toggle("is-disabled", tagsOff);
    }
    const timelineSubOff = getPref("subsystem.timeline", true) === false;
    const authorsSubOff = getPref("subsystem.authors", true) === false;
    const statsOff = timelineSubOff
      || (timelineStatsParent ? !timelineStatsParent.checked : getPref("timeline.showStats", true) === false);
    if (timelineStageChild)
      timelineStageChild.disabled = statsOff;
    if (works)
      works.disabled = authorsSubOff;
    if (onlineWorks)
      onlineWorks.disabled = authorsSubOff || !works?.checked;
    if (worksKey)
      worksKey.disabled = authorsSubOff || !works?.checked || !onlineWorks?.checked;
    if (itemCard)
      itemCard.disabled = authorsSubOff || actionsPaneParent?.checked === false;
    if (authorsTeamChild)
      authorsTeamChild.disabled = authorsSubOff || statsOff;
    for (const button of pane.querySelectorAll<HTMLButtonElement>("hbox button")) {
      if (button.closest("[data-busy='true']")) {
        button.disabled = true;
        continue;
      }
      const input = button.parentElement?.querySelector("input[preference]") as HTMLInputElement | null;
      if (input)
        button.disabled = input.disabled || (button.dataset.resetPath === "true" && !getPref(key(input) as any));
    }
    for (const body of pane.querySelectorAll<HTMLElement>("details[data-task] > :is(groupbox, .metaref-card-body)")) {
      const task = body.parentElement!.dataset.task!;
      const subsystem = tasks[task];
      if (subsystem) {
        const off = getPref((`subsystem.${subsystem}`) as any) === false;
        body.inert = off;
        body.dataset.disabled = String(off);
      }
    }
    for (const tabBtn of pane.querySelectorAll<HTMLElement>("[data-metaref-tab]")) {
      const tabId = tabBtn.getAttribute("data-metaref-tab") || "";
      const subsystem = tasks[tabId];
      if (subsystem) {
        const off = getPref((`subsystem.${subsystem}`) as any) === false;
        tabBtn.dataset.subsystemOff = String(off);
      }
    }
    syncBridgeFlowBanners(pane);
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
    "backup.directory",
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
    "duplicates.hygiene.classifyRoles.tagTarget",
    "creators.disambiguation.format",
    "creators.disambiguation.apiProfile",
    "creators.format.western",
    "creators.format.pinyin",
    "creators.format.cjk",
    "workflow.styleProfile",
    "tags.governance.caseMode",
    "workflow.preprintUpgradeMode",
    "preprint.pdfReplacement.mode",
    "supplementary.download.includeRelatedDatasets",
    "supplementary.download.maxFiles",
    "subsystem.timeline",
    "subsystem.authors",
    "timeline.showStats",
    "timeline.concurrency",
    "timeline.fallbackColumnFormat",
  ];
  const keys = [...new Set([...controls.map(key), ...manualPrefKeys])];
  observeHostPrefs(keys, syncPreferences, signal);
  update();
}
