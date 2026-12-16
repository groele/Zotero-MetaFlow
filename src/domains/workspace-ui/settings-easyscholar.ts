import { resolveAddonHost } from "../../kernel/host-globals";
import {
  EASYSCHOLAR_DEFAULT_FIELDS,
  EASYSCHOLAR_FIELD_DEFINITIONS,
  getEasyScholarFieldMessageID,
  testEasyScholarConnection,
} from "../../services/journals/easyscholar";
import { preferenceListeners } from "../../services/preferences/preference-listeners";
import { getPref, setPref } from "../../services/preferences/prefs";
import { getString } from "../../utils/locale";
import { createLogger } from "../../utils/logger";

const logger = createLogger("settings-easyscholar");

export function setupEasyScholarSettings(pane: Element) {
  const listen = preferenceListeners(pane);
  const doc = pane.ownerDocument!;
  const fieldHost = pane.querySelector<HTMLElement>("#metaref-easyscholar-university-fields");
  const customHost = pane.querySelector<HTMLElement>("#metaref-easyscholar-custom-fields");
  const supplementalHost = pane.querySelector<HTMLElement>("#metaref-easyscholar-supplemental-fields");
  if (!fieldHost || !customHost)
    return;

  const makeFieldControl = (field: (typeof EASYSCHOLAR_FIELD_DEFINITIONS)[number]) => {
    const pref = `easyscholar.fields.${field.key}`;
    const defaultEnabled = EASYSCHOLAR_DEFAULT_FIELDS.has(field.key);
    const label = makeCheckbox(pref, `metaref-${getEasyScholarFieldMessageID(field.key)}`, defaultEnabled);
    label.classList.add("metaref-metric-item");
    label.setAttribute("data-metric", field.key);
    return label;
  };

  function makeCheckbox(pref: string, l10nID: string, fallback: boolean): HTMLLabelElement {
    const label = doc.createElementNS("http://www.w3.org/1999/xhtml", "label") as HTMLLabelElement;
    label.className = "metaref-check-option";
    const control = doc.createElementNS("http://www.w3.org/1999/xhtml", "input") as HTMLInputElement;
    control.type = "checkbox";
    control.id = `metaref-check-${pref.replaceAll(".", "-")}`;
    control.setAttribute("preference", `${addon.data.config.prefsPrefix}.${pref}`);
    control.checked = getPref(pref as any, fallback) === true;
    const caption = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
    caption.id = `${control.id}-label`;
    caption.textContent = getString(l10nID.replace(/^metaref-/, "") as any);
    control.setAttribute("aria-labelledby", caption.id);
    label.append(control, caption);
    const update = () => {
      setPref(pref as any, control.checked as any);
      if (pref === "duplicates.showStats")
        void Zotero.Notifier.trigger("redraw", "collection", [], {}, true).catch(error => logger.error(error));
      if (pref.startsWith("easyscholar.fields.") || pref === "insights.natureEnabled")
        resolveAddonHost()?.kernel?.ports?.get?.("journal-insights")?.syncExtraColumns();
    };
    listen(control, "change", update);
    listen(control, "command", update);
    return label;
  }

  const metricLabelsByPref = new Map<string, HTMLElement>();
  for (const original of pane.querySelectorAll("checkbox[preference]")) {
    const pref = original.getAttribute("preference")!.replace(`${addon.data.config.prefsPrefix}.`, "");
    const fallback = (original as any).checked === true || original.getAttribute("checked") === "true" || pref.startsWith("menu.");
    const replacement = makeCheckbox(pref, original.getAttribute("data-l10n-id")!, getPref(pref as any, fallback) !== false);
    if (original.id)
      replacement.querySelector("input")!.id = original.id;
    original.replaceWith(replacement);
    if (pref.startsWith("easyscholar.fields.") || pref === "insights.natureEnabled")
      metricLabelsByPref.set(pref, replacement);
  }

  for (const group of pane.querySelectorAll(".metaref-field-groups > groupbox")) {
    const choices = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
    choices.className = "metaref-choice-grid metaref-metric-grid";
    choices.append(...group.querySelectorAll(":scope > .metaref-check-option"));
    if (choices.childElementCount)
      group.append(choices);
  }
  for (const host of [fieldHost, customHost, supplementalHost])
    host?.classList.add("metaref-choice-grid", "metaref-metric-grid");

  const fieldFrag = doc.createDocumentFragment();
  const customFrag = doc.createDocumentFragment();
  const supplementalFrag = doc.createDocumentFragment();
  for (const field of EASYSCHOLAR_FIELD_DEFINITIONS) {
    if ("group" in field && field.group === "university") {
      fieldFrag.appendChild(makeFieldControl(field));
    }
    else if (field.source === "custom") {
      customFrag.appendChild(makeFieldControl(field));
    }
    else if (field.source === "supplemental") {
      supplementalFrag.appendChild(makeFieldControl(field));
    }
    else {
      const label = metricLabelsByPref.get(`easyscholar.fields.${field.key}`);
      if (label) {
        label.classList.add("metaref-metric-item");
        label.setAttribute("data-metric", field.key);
      }
    }
  }
  fieldHost.appendChild(fieldFrag);
  customHost.appendChild(customFrag);
  supplementalHost?.appendChild(supplementalFrag);

  const natureLabel = metricLabelsByPref.get("insights.natureEnabled");
  if (natureLabel) {
    natureLabel.classList.add("metaref-metric-item");
    natureLabel.setAttribute("data-metric", "natureIndex");
  }

  const groups = pane.querySelector(".metaref-field-groups")!;
  const filter = doc.createElementNS("http://www.w3.org/1999/xhtml", "input") as HTMLInputElement;
  filter.type = "search";
  filter.id = "metaref-metric-search";
  filter.className = "metaref-metric-search-input";
  doc.l10n!.setAttributes(filter, "metaref-metric-search");
  groups.before(filter);

  const cardGroups = [...pane.querySelectorAll<Element>(".metaref-field-groups > groupbox, #metaref-easyscholar-settings > groupbox")];
  for (const group of cardGroups) {
    const heading = group.querySelector(":scope > label");
    if (!heading)
      continue;
    const card = doc.createElementNS("http://www.w3.org/1999/xhtml", "section");
    card.className = "metaref-setting-card metaref-static-card";
    const summary = doc.createElementNS("http://www.w3.org/1999/xhtml", "header");
    summary.className = "metaref-card-heading";
    const count = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
    count.className = "metaref-card-hint";
    const choices = [...group.querySelectorAll("input[type='checkbox']")] as HTMLInputElement[];
    const updateCount = () => {
      doc.l10n!.setAttributes(count, "metaref-settings-group-count", {
        selected: choices.filter(choice => choice.checked).length,
        total: choices.length,
      });
    };
    group.before(card);
    summary.append(heading);
    if (choices.length)
      summary.append(count);
    card.append(summary, group);
    listen(card, "change", updateCount);
    listen(card, "command", updateCount);
    listen(pane, "metaref-preferences-synced", updateCount);
    updateCount();
  }

  const metricCardIndex = [...pane.querySelectorAll<HTMLElement>(".metaref-setting-card")]
    .map(card => ({
      card,
      items: ([...card.querySelectorAll(".metaref-metric-item")] as HTMLElement[]).map(el => ({
        el,
        text: `${el.getAttribute("data-metric") || ""} ${el.textContent || ""}`.toLowerCase(),
      })),
    }))
    .filter(entry => entry.items.length > 0);

  let filterFrame = 0;
  const applyFilter = () => {
    filterFrame = 0;
    const query = filter.value.trim().toLowerCase();
    for (const { card, items } of metricCardIndex) {
      let visibleCount = 0;
      for (const item of items) {
        const hidden = Boolean(query) && !item.text.includes(query);
        item.el.hidden = hidden;
        if (!hidden)
          visibleCount++;
      }
      card.hidden = Boolean(query) && visibleCount === 0;
    }
  };
  listen(filter, "input", () => {
    const view = doc.defaultView;
    if (typeof view?.requestAnimationFrame === "function") {
      if (!filterFrame)
        filterFrame = view.requestAnimationFrame(applyFilter);
    }
    else {
      applyFilter();
    }
  });
}

export function setupEasyScholarConnectionTest(pane: Element) {
  const listen = preferenceListeners(pane);
  const input = pane.querySelector<HTMLInputElement>("#metaref-easyscholar-key");
  const button = pane.querySelector<HTMLButtonElement>("#metaref-easyscholar-test");
  const status = pane.querySelector<HTMLElement>("#metaref-easyscholar-test-status");
  const container = button?.parentElement;
  if (!input || !button || !status || !container)
    return;

  listen(button, "command", async () => {
    if (container.getAttribute("data-busy") === "true")
      return;
    container.setAttribute("data-busy", "true");
    button.disabled = true;
    status.textContent = "";
    try {
      const result = await testEasyScholarConnection(input.value);
      if (!pane.isConnected || !addon.data.alive)
        return;
      status.textContent = result.status === "success"
        ? getString("easyscholar-test-success")
        : result.status === "unconfigured"
          ? getString("easyscholar-test-empty")
          : getString("easyscholar-test-failed", { args: { error: result.message } });
    }
    finally {
      if (pane.isConnected) {
        container.removeAttribute("data-busy");
        button.disabled = input.disabled;
      }
    }
  });
}
