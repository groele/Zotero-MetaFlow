import { testSemanticScholarConnection } from "../../services/metadata/tool-update-metadata/services/semantic-scholar-service";
import { getPref, setPref } from "../../services/preferences/prefs";
import { getString } from "../../utils/locale";

export interface ProviderSettingsHandle {
  sync: () => void;
}

/**
 * Wires preprint upgrade mode selection and live Semantic Scholar API connection diagnostics in Preferences.
 */
export function setupProviderAndPreprintSettings(
  pane: Element,
  listen: (target: Element, type: string, listener: () => void) => void,
): ProviderSettingsHandle {
  const preprintSelect = pane.querySelector<HTMLSelectElement>("#metaref-preprint-mode-select");
  if (preprintSelect) {
    preprintSelect.value = String(getPref("workflow.preprintUpgradeMode" as any, "related"));
    listen(preprintSelect, "change", () => {
      setPref("workflow.preprintUpgradeMode" as any, preprintSelect.value === "in-place" ? "in-place" : "related");
    });
  }

  const s2Btn = pane.querySelector<HTMLButtonElement>("#metaref-s2-test-btn");
  const s2Status = pane.querySelector<HTMLElement>("#metaref-s2-test-status");
  if (s2Btn && s2Status) {
    let testing = false;
    const runTest = () => {
      if (testing)
        return;
      testing = true;
      s2Btn.disabled = true;
      s2Status.textContent = getString("metadata-s2-test-running");
      const tokenInput = pane.querySelector<HTMLInputElement>("input[preference$='semanticScholarToken']");
      const tokenValue = tokenInput ? tokenInput.value : undefined;
      void testSemanticScholarConnection(tokenValue)
        .then((res) => {
          s2Status.textContent = res.ok
            ? getString("metadata-s2-test-ok")
            : getString("metadata-s2-test-failed", { args: { reason: res.message || "Error" } });
        })
        .catch((err) => {
          s2Status.textContent = getString("metadata-s2-test-failed", {
            args: { reason: err instanceof Error ? err.message : String(err) },
          });
        })
        .finally(() => {
          testing = false;
          s2Btn.disabled = false;
        });
    };
    listen(s2Btn, "command", runTest);
    listen(s2Btn, "click", runTest);
  }

  return {
    sync() {
      if (preprintSelect)
        preprintSelect.value = String(getPref("workflow.preprintUpgradeMode" as any, "related"));
    },
  };
}
