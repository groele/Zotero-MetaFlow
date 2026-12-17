import { isHygieneTagTarget } from "../../services/duplicates/attachment-hygiene-roles";
import { isPdfReplacementMode } from "../../services/metadata/published-pdf-replacement";
import { isTagCaseMode } from "../../services/metadata/tag-governance";
import { preferenceListeners } from "../../services/preferences/preference-listeners";
import { getPref, setPref } from "../../services/preferences/prefs";
import {
  applyStyleProfile,
  getActiveStyleProfile,
  isComplianceStyleProfileId,
} from "../../services/preferences/style-profiles";
import { getString } from "../../utils/locale";
import { flashSavedFeedback } from "./settings-bridgeflow-ui";

export function setupGovernanceProfilesSettings(pane: Element) {
  const listen = preferenceListeners(pane);
  const profileSelect = pane.querySelector<HTMLSelectElement>("#metaref-style-profile-select");
  const applyButton = pane.querySelector<HTMLButtonElement>("#metaref-apply-style-profile");
  const statusEl = pane.querySelector<HTMLElement>("#metaref-style-profile-status");
  const tagCaseSelect = pane.querySelector<HTMLSelectElement>("#metaref-tag-case-mode");
  const pdfModeSelect = pane.querySelector<HTMLSelectElement>("#metaref-published-pdf-mode");
  const hygieneTagTargetSelect = pane.querySelector<HTMLSelectElement>("#metaref-hygiene-tag-target");

  const sync = () => {
    if (profileSelect)
      profileSelect.value = getActiveStyleProfile();
    if (tagCaseSelect) {
      const current = getPref("tags.governance.caseMode" as any, "title-case");
      tagCaseSelect.value = isTagCaseMode(current) ? current : "title-case";
    }
    if (pdfModeSelect) {
      const current = getPref("preprint.pdfReplacement.mode" as any, "side-by-side");
      pdfModeSelect.value = isPdfReplacementMode(current) ? current : "side-by-side";
    }
    if (hygieneTagTargetSelect) {
      const current = getPref("duplicates.hygiene.classifyRoles.tagTarget" as any, "attachment");
      hygieneTagTargetSelect.value = isHygieneTagTarget(current) ? current : "attachment";
    }
  };

  if (profileSelect) {
    listen(profileSelect, "change", () => {
      if (isComplianceStyleProfileId(profileSelect.value))
        setPref("workflow.styleProfile" as any, profileSelect.value);
    });
  }

  if (applyButton && profileSelect) {
    const onApply = () => {
      if (!isComplianceStyleProfileId(profileSelect.value))
        return;
      const count = applyStyleProfile(profileSelect.value);
      const prefix = typeof addon !== "undefined" && addon?.data?.config?.prefsPrefix
        ? `${addon.data.config.prefsPrefix}.`
        : "extensions.zotero.metaflow.";
      for (const control of pane.querySelectorAll<HTMLInputElement>("input[type='checkbox'][preference]")) {
        const key = (control.getAttribute("preference") || "").replace(prefix, "");
        const val = getPref(key as any);
        if (typeof val === "boolean")
          control.checked = val;
      }
      const EventCtor = (pane.ownerDocument?.defaultView as (Window & typeof globalThis) | null)?.Event;
      if (EventCtor) {
        pane.dispatchEvent(new EventCtor("metaref-preferences-synced"));
        pane.dispatchEvent(new EventCtor("command", { bubbles: true }));
      }
      if (statusEl) {
        try {
          statusEl.textContent = getString("style-profile-applied-status" as any, { args: { count } });
        }
        catch {
          statusEl.textContent = `Applied ${count} settings`;
        }
      }
      flashSavedFeedback(pane);
    };
    listen(applyButton, "command", onApply);
    listen(applyButton, "click", onApply);
  }

  if (tagCaseSelect) {
    listen(tagCaseSelect, "change", () => {
      if (isTagCaseMode(tagCaseSelect.value))
        setPref("tags.governance.caseMode" as any, tagCaseSelect.value);
    });
  }
  if (pdfModeSelect) {
    listen(pdfModeSelect, "change", () => {
      if (isPdfReplacementMode(pdfModeSelect.value))
        setPref("preprint.pdfReplacement.mode" as any, pdfModeSelect.value);
    });
  }
  if (hygieneTagTargetSelect) {
    listen(hygieneTagTargetSelect, "change", () => {
      if (isHygieneTagTarget(hygieneTagTargetSelect.value))
        setPref("duplicates.hygiene.classifyRoles.tagTarget" as any, hygieneTagTargetSelect.value);
    });
  }

  listen(pane, "metaref-preferences-synced", sync);
  sync();
}
