import type { NumericKey } from "../../services/preferences/numeric-policy";
import { numericBounds, parseNumericSetting } from "../../services/preferences/numeric-policy";
import { preferenceListeners } from "../../services/preferences/preference-listeners";
import { readIntPref, setPref } from "../../services/preferences/prefs";

export function setupSettingsPanel(pane: Element) {
  setupInputLabels(pane);
  for (const key of Object.keys(numericBounds) as NumericKey[]) {
    // Cache controls also audit changes and update the live inventory.
    if (!key.startsWith("cache."))
      setupNumberInput(pane, key);
  }
}

function setupInputLabels(pane: Element) {
  for (const [index, input] of [...pane.querySelectorAll<HTMLElement>("input[preference], radiogroup[preference]")].entries()) {
    if (input.closest(".metaref-check-option"))
      continue;
    input.id ||= `metaref-setting-input-${index}`;
    const label = input.parentElement?.querySelector(":scope > label") || input.parentElement?.previousElementSibling;
    if (label?.localName === "label") {
      label.id ||= `${input.id}-label`;
      label.setAttribute("control", input.id);
      input.setAttribute("aria-labelledby", label.id);
    }
    const description = input.closest("hbox, vbox")?.querySelector("description") || input.closest("hbox, vbox")?.nextElementSibling;
    if (description?.localName === "description") {
      description.id ||= `${input.id}-description`;
      input.setAttribute("aria-describedby", [input.getAttribute("aria-describedby"), description.id].filter(Boolean).join(" "));
    }
  }
}

function setupNumberInput(pane: Element, key: NumericKey) {
  const listen = preferenceListeners(pane);
  const input = pane.querySelector<HTMLInputElement>(`input[preference='${addon.data.config.prefsPrefix}.${key}']`);
  if (!input)
    return;
  const [min, max] = numericBounds[key];
  const doc = pane.ownerDocument!;
  const status = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  status.id = key === "lint.numConcurrent" ? "metaref-concurrency-status" : `${input.id}-status`;
  status.className = "metaref-input-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  input.parentElement!.appendChild(status);
  input.setAttribute("aria-describedby", `${input.getAttribute("aria-describedby") || ""} ${status.id}`.trim());
  const clear = () => {
    input.removeAttribute("aria-invalid");
    status.removeAttribute("data-l10n-id");
    status.removeAttribute("data-l10n-args");
    status.textContent = "";
  };
  const sync = () => {
    const value = readIntPref(key);
    input.value = String(value);
    clear();
    return value;
  };
  let saved = sync();
  listen(pane, "metaref-preferences-synced", () => {
    if (readIntPref(key) !== saved)
      saved = sync();
  });
  const validate = (event: Event) => {
    const value = parseNumericSetting(key, input.value);
    if (value === null) {
      event.stopImmediatePropagation();
      input.setAttribute("aria-invalid", "true");
      doc.l10n!.setAttributes(status, "metaref-settings-number-invalid", { min, max });
    }
    else {
      clear();
      if (event.type === "change" || key === "lint.numConcurrent") {
        setPref(key, value);
        saved = value;
      }
    }
  };
  listen(input, "input", validate, true);
  listen(input, "change", validate, true);
  listen(input, "blur", () => {
    if (input.hasAttribute("aria-invalid")) {
      saved = sync();
      doc.l10n!.setAttributes(status, "metaref-settings-number-restored");
    }
  });
}
