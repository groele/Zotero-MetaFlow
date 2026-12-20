import type { SubsystemId } from "../../services/preferences/subsystems";
import { preferenceLifetime, preferenceListeners } from "../../services/preferences/preference-listeners";
import { getPref, setPref } from "../../services/preferences/prefs";
import { getString } from "../../utils/locale";

const HTML_NS = "http://www.w3.org/1999/xhtml";
const savedResetTimers = new WeakMap<HTMLElement, { timerId: number; signal: AbortSignal; win: Window & typeof globalThis }>();

export interface SubsystemTabBinding {
  tabId: string;
  subsystem: SubsystemId;
  l10nId: string;
}

export const SUBSYSTEM_TAB_BINDINGS: readonly SubsystemTabBinding[] = [
  { tabId: "rules", subsystem: "normalization", l10nId: "metaref-subsystem-normalization" },
  { tabId: "online", subsystem: "enrichment", l10nId: "metaref-subsystem-enrichment" },
  { tabId: "journals", subsystem: "journals", l10nId: "metaref-subsystem-journals" },
  { tabId: "duplicates", subsystem: "duplicates", l10nId: "metaref-subsystem-duplicates" },
  { tabId: "timeline", subsystem: "timeline", l10nId: "metaref-subsystem-timeline" },
  { tabId: "authors", subsystem: "authors", l10nId: "metaref-subsystem-authors" },
  { tabId: "tools", subsystem: "tools", l10nId: "metaref-subsystem-tools" },
] as const;

function localizeText(key: string): string {
  try {
    return getString(key as Parameters<typeof getString>[0]);
  }
  catch {
    return key;
  }
}

function createEl<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs?: Record<string, string>,
): HTMLElementTagNameMap[K] {
  const el = doc.createElementNS(HTML_NS, tag) as HTMLElementTagNameMap[K];
  if (attrs) {
    for (const [key, val] of Object.entries(attrs))
      el.setAttribute(key, val);
  }
  return el;
}

export function buildOverviewBanner(
  doc: Document,
  onJump: (tabId: string) => void,
  listen: ReturnType<typeof preferenceListeners>,
): HTMLElement {
  const banner = createEl(doc, "div", {
    id: "metaref-overview-banner",
    class: "metaref-banner",
  });
  const title = createEl(doc, "div", {
    "class": "metaref-banner-title",
    "data-l10n-id": "metaref-settings-banner-title",
  });
  title.textContent = localizeText("settings-banner-title");

  const desc = createEl(doc, "div", {
    "class": "metaref-banner-desc",
    "data-l10n-id": "metaref-settings-banner-desc",
  });
  desc.textContent = localizeText("settings-banner-desc");

  const steps = createEl(doc, "div", { class: "metaref-steps" });
  for (const item of SUBSYSTEM_TAB_BINDINGS) {
    const pill = createEl(doc, "button", {
      "type": "button",
      "class": "metaref-step",
      "data-metaref-jump": item.tabId,
      "data-metaref-subsystem": item.subsystem,
      "data-l10n-id": item.l10nId,
    });
    pill.textContent = localizeText(item.l10nId.replace(/^metaref-/, ""));
    listen(pill, "click", () => onJump(item.tabId));
    steps.append(pill);
  }

  banner.append(title, desc, steps);
  return banner;
}

export function buildDisabledSubsystemBanner(
  doc: Document,
  listen: ReturnType<typeof preferenceListeners>,
  onEnabled: () => void,
): HTMLElement {
  const banner = createEl(doc, "div", {
    id: "metaref-disabled-subsystem-banner",
    class: "metaref-disabled-banner",
    role: "status",
  });
  banner.hidden = true;

  const text = createEl(doc, "span", {
    "data-l10n-id": "metaref-settings-subsystem-off-notice",
  });
  text.textContent = localizeText("settings-subsystem-off-notice");

  const button = createEl(doc, "button", {
    "type": "button",
    "id": "metaref-enable-subsystem-btn",
    "class": "metaref-enable-sub-btn",
    "data-l10n-id": "metaref-settings-subsystem-enable-btn",
  });
  button.textContent = localizeText("settings-subsystem-enable-btn");

  listen(button, "click", () => {
    const sub = banner.dataset.subsystem;
    if (!sub)
      return;
    setPref(`subsystem.${sub}` as any, true);
    onEnabled();
  });

  banner.append(text, button);
  return banner;
}

export function buildSettingsFooter(doc: Document): HTMLElement {
  const footer = createEl(doc, "footer", {
    "id": "metaref-settings-footer",
    "class": "metaref-settings-footer",
    "data-l10n-id": "metaref-settings-footer-note",
  });
  footer.textContent = localizeText("settings-footer-note");
  return footer;
}

export function syncBridgeFlowBanners(pane: Element, activeTab?: string) {
  if (typeof pane.querySelector !== "function")
    return;
  const currentTab = activeTab || pane.getAttribute?.("data-active-tab") || "overview";

  const overviewBanner = pane.querySelector<HTMLElement>("#metaref-overview-banner");
  if (overviewBanner)
    overviewBanner.hidden = currentTab !== "overview";

  for (const pill of pane.querySelectorAll<HTMLElement>(".metaref-step[data-metaref-subsystem]")) {
    const sub = pill.getAttribute("data-metaref-subsystem");
    if (sub) {
      if (!pill.dataset)
        (pill as any).dataset = {};
      pill.dataset.subsystemOff = String(getPref(`subsystem.${sub}` as any, true) === false);
    }
  }

  const offBanner = pane.querySelector<HTMLElement>("#metaref-disabled-subsystem-banner");
  if (offBanner) {
    const binding = SUBSYSTEM_TAB_BINDINGS.find(item => item.tabId === currentTab);
    const isOff = Boolean(binding && getPref(`subsystem.${binding.subsystem}` as any, true) === false);
    offBanner.hidden = !isOff;
    if (!offBanner.dataset)
      (offBanner as any).dataset = {};
    if (binding && isOff)
      offBanner.dataset.subsystem = binding.subsystem;
    else
      delete offBanner.dataset.subsystem;
  }
}

export function flashSavedFeedback(pane: Element) {
  const statusPill = pane.querySelector<HTMLElement>("#metaref-prefs-status");
  if (!statusPill)
    return;
  const win = pane.ownerDocument?.defaultView as (Window & typeof globalThis) | null;
  statusPill.setAttribute("data-l10n-id", "metaref-settings-status-saved");
  statusPill.textContent = localizeText("settings-status-saved");
  statusPill.classList.add("is-saved");

  if (!win?.setTimeout)
    return;
  const signal = preferenceLifetime(pane);
  let state = savedResetTimers.get(statusPill);
  if (state?.signal === signal) {
    if (state.timerId && state.win.clearTimeout)
      state.win.clearTimeout(state.timerId);
  }
  else {
    if (state?.timerId && state.win.clearTimeout)
      state.win.clearTimeout(state.timerId);
    state = { timerId: 0, signal, win };
    savedResetTimers.set(statusPill, state);
    signal.addEventListener("abort", () => {
      const current = savedResetTimers.get(statusPill);
      if (current?.signal === signal && current.timerId) {
        current.win.clearTimeout?.(current.timerId);
        current.timerId = 0;
      }
      if (current?.signal === signal)
        savedResetTimers.delete(statusPill);
    }, { once: true });
  }
  const timerId = win.setTimeout(() => {
    if (signal.aborted || !statusPill.isConnected)
      return;
    statusPill.setAttribute("data-l10n-id", "metaref-settings-status-autosave");
    statusPill.textContent = localizeText("settings-status-autosave");
    statusPill.classList.remove("is-saved");
    delete statusPill.dataset.resetTimer;
    state.timerId = 0;
  }, 2400);
  state.timerId = timerId;
  statusPill.dataset.resetTimer = String(timerId);
}

export function setupSaveFeedback(pane: Element) {
  const listen = preferenceListeners(pane);
  const onMutate = (event: Event) => {
    const target = event.target as HTMLElement | null;
    if (!target || target.closest(".metaref-tabs, .metaref-banner, .metaref-disabled-banner"))
      return;
    if (target.matches("checkbox, input, select, menulist, radio, radiogroup") || target.closest("checkbox, radiogroup, menulist"))
      flashSavedFeedback(pane);
  };
  listen(pane, "command", onMutate);
  listen(pane, "change", onMutate);
}
