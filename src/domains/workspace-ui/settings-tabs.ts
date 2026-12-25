import { version } from "../../../package.json";
import { preferenceListeners } from "../../services/preferences/preference-listeners";
import { getString } from "../../utils/locale";
import {
  buildDisabledSubsystemBanner,
  buildOverviewBanner,
  buildSettingsFooter,
  flashSavedFeedback,
  setupSaveFeedback,
  syncBridgeFlowBanners,
} from "./settings-bridgeflow-ui";

const HTML_NS = "http://www.w3.org/1999/xhtml";

export type SettingsTabId = "overview" | "rules" | "online" | "journals" | "duplicates" | "timeline" | "authors" | "tools" | "maintenance";

export interface SettingsTabSpec {
  id: SettingsTabId;
  l10nId: string;
}

export const SETTINGS_TABS: readonly SettingsTabSpec[] = [
  {
    id: "overview",
    l10nId: "metaref-settings-tab-overview",
  },
  {
    id: "rules",
    l10nId: "metaref-settings-tab-rules",
  },
  {
    id: "online",
    l10nId: "metaref-settings-tab-online",
  },
  {
    id: "journals",
    l10nId: "metaref-settings-tab-journals",
  },
  {
    id: "duplicates",
    l10nId: "metaref-settings-tab-duplicates",
  },
  {
    id: "timeline",
    l10nId: "metaref-settings-tab-timeline",
  },
  {
    id: "authors",
    l10nId: "metaref-settings-tab-authors",
  },
  {
    id: "tools",
    l10nId: "metaref-settings-tab-tools",
  },
  {
    id: "maintenance",
    l10nId: "metaref-settings-tab-maintenance",
  },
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

function resolveCardTabId(card: Element): SettingsTabId {
  const explicit = SETTINGS_TABS.find(tab => tab.id === card.getAttribute("data-task"));
  if (!explicit)
    throw new Error(`Missing settings task for ${card.id}`);
  return explicit.id;
}

function buildHeader(doc: Document): HTMLElement {
  const header = createEl(doc, "header", { class: "metaref-header" });
  const titleRow = createEl(doc, "div", { class: "metaref-title-row" });
  const titleLeft = createEl(doc, "div", { class: "metaref-title-left" });

  const iconUrl = typeof rootURI === "string" && rootURI
    ? `${rootURI.replace(/\/?$/, "/")}content/icons/metaref-96.png`
    : "chrome://zoterometaflow/content/icons/metaref-96.png";
  const icon = createEl(doc, "img", {
    class: "metaref-brand-icon",
    src: iconUrl,
    width: "22",
    height: "22",
    alt: "",
  });

  const h1 = createEl(doc, "h1", { "id": "metaref-settings-title", "data-l10n-id": "metaref-settings-header-title" });
  h1.textContent = localizeText("settings-header-title");

  const badge = createEl(doc, "span", {
    id: "metaref-version-badge",
    class: "metaref-version-badge",
  });
  badge.textContent = `v${version}`;

  titleLeft.append(icon, h1, badge);

  const statusPill = createEl(doc, "div", {
    "id": "metaref-prefs-status",
    "class": "metaref-status-pill",
    "role": "status",
    "aria-live": "polite",
    "data-l10n-id": "metaref-settings-status-autosave",
  });
  statusPill.textContent = localizeText("settings-status-autosave");

  titleRow.append(titleLeft, statusPill);

  const subtitle = createEl(doc, "p", {
    "class": "metaref-subtitle",
    "data-l10n-id": "metaref-settings-header-subtitle",
  });
  subtitle.textContent = localizeText("settings-header-subtitle");

  header.append(titleRow, subtitle);
  return header;
}

function buildTablist(doc: Document): HTMLElement {
  const nav = createEl(doc, "nav", {
    "class": "metaref-tabs",
    "role": "tablist",
    "aria-labelledby": "metaref-settings-title",
  });
  for (const [index, tab] of SETTINGS_TABS.entries()) {
    const active = index === 0;
    const btn = createEl(doc, "button", {
      "type": "button",
      "id": `metaref-tab-${tab.id}`,
      "class": "metaref-tab-btn",
      "role": "tab",
      "aria-selected": active ? "true" : "false",
      "aria-controls": `metaref-panel-${tab.id}`,
      "tabindex": active ? "0" : "-1",
      "data-metaref-tab": tab.id,
      "data-l10n-id": tab.l10nId,
    });
    btn.textContent = localizeText(tab.l10nId.replace(/^metaref-/, ""));
    nav.append(btn);
  }
  return nav;
}

export function selectSettingsTab(
  pane: Element,
  tabId: string,
  options: { focusTab?: boolean; userInitiated?: boolean } = {},
) {
  const validTab = (SETTINGS_TABS.some(t => t.id === tabId) ? tabId : "overview") as SettingsTabId;
  pane.setAttribute("data-active-tab", validTab);
  const subtitle = pane.querySelector(".metaref-subtitle");
  if (subtitle) {
    const key = validTab === "overview" ? "settings-header-subtitle" : `settings-guide-${validTab}`;
    subtitle.setAttribute("data-l10n-id", `metaref-${key}`);
    subtitle.textContent = localizeText(key);
  }

  const tabButtons = [...pane.querySelectorAll<HTMLButtonElement>("[data-metaref-tab]")];
  for (const btn of tabButtons) {
    const active = btn.getAttribute("data-metaref-tab") === validTab;
    btn.setAttribute("aria-selected", active ? "true" : "false");
    btn.setAttribute("tabindex", active ? "0" : "-1");
    btn.classList.toggle("is-active", active);
    if (active && options.focusTab)
      btn.focus?.();
  }

  const cards = [...pane.querySelectorAll<HTMLDetailsElement>(":scope > .metaref-section-card")];
  const visibleCards: HTMLDetailsElement[] = [];
  for (const card of cards) {
    const cardTab = card.getAttribute("data-metaref-tab-panel") || "overview";
    const visible = cardTab === validTab;
    if (visible) {
      card.removeAttribute("data-tab-hidden");
      visibleCards.push(card);
    }
    else {
      card.setAttribute("data-tab-hidden", "true");
    }
  }
  if (options.userInitiated && visibleCards.length && !visibleCards[0].hasAttribute("data-visited")) {
    visibleCards[0].setAttribute("data-visited", "true");
    if (!visibleCards.some(c => c.open))
      visibleCards[0].open = true;
  }
  if (options.userInitiated)
    tabButtons.find(btn => btn.getAttribute("data-metaref-tab") === validTab)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  syncBridgeFlowBanners(pane, validTab);
}

export function setupHorizontalTabs(pane: Element) {
  if (pane.querySelector(".metaref-tabs"))
    return;
  const doc = pane.ownerDocument!;
  const listen = preferenceListeners(pane);

  const header = buildHeader(doc);
  const tablist = buildTablist(doc);
  const overviewBanner = buildOverviewBanner(
    doc,
    tabId => selectSettingsTab(pane, tabId, { focusTab: true, userInitiated: true }),
    listen,
  );
  const disabledBanner = buildDisabledSubsystemBanner(doc, listen, () => {
    syncBridgeFlowBanners(pane);
    flashSavedFeedback(pane);
  });

  const firstChild = pane.firstElementChild;
  if (firstChild)
    firstChild.before(header, tablist, overviewBanner, disabledBanner);
  else
    pane.append(header, tablist, overviewBanner, disabledBanner);
  const modules = pane.querySelector("#metaref-subsystems-settings");
  if (modules) {
    const grid = modules.querySelector(".metaref-choice-grid");
    for (const link of overviewBanner.querySelectorAll<HTMLElement>("[data-metaref-subsystem]")) {
      const key = link.dataset.metarefSubsystem!;
      const input = modules.querySelector(`input[preference$=".subsystem.${key}"]`);
      const label = input?.closest(".metaref-check-option");
      if (!input || !label)
        continue;
      label.id = `metaref-caption-${key}`;
      input.setAttribute("aria-describedby", `metaref-hint-${key}`);
      link.parentElement!.prepend(label);
    }
    if (grid && !grid.childElementCount)
      grid.remove();
    modules.append(overviewBanner);
  }
  pane.append(buildSettingsFooter(doc));
  setupSaveFeedback(pane);

  const cards = [...pane.querySelectorAll<HTMLDetailsElement>(":scope > .metaref-section-card")];
  const seenTabPrimary = new Set<SettingsTabId>();
  for (const card of cards) {
    const tabId = resolveCardTabId(card);
    card.setAttribute("data-metaref-tab-panel", tabId);
    card.setAttribute("aria-labelledby", `metaref-tab-${tabId}`);
    if (!seenTabPrimary.has(tabId)) {
      seenTabPrimary.add(tabId);
      if (!card.id)
        card.id = `metaref-panel-${tabId}`;
    }
    listen(card, "toggle", () => {
      if (card.open && card.getAttribute("data-tab-hidden") === "true")
        selectSettingsTab(pane, tabId, { focusTab: false, userInitiated: false });
    });
  }

  const tabButtons = [...tablist.querySelectorAll<HTMLButtonElement>("[data-metaref-tab]")];
  for (const btn of tabButtons) {
    listen(btn, "click", () => {
      const targetTab = btn.getAttribute("data-metaref-tab") || "overview";
      selectSettingsTab(pane, targetTab, { focusTab: true, userInitiated: true });
    });
  }

  for (const jumpBtn of pane.querySelectorAll<HTMLButtonElement>("[data-metaref-jump-tab]")) {
    listen(jumpBtn, "click", () => {
      const targetTab = jumpBtn.getAttribute("data-metaref-jump-tab") || "overview";
      const targetId = jumpBtn.getAttribute("data-metaref-jump-target") || "";
      selectSettingsTab(pane, targetTab, { focusTab: false, userInitiated: true });
      if (!targetId)
        return;
      const targetEl = pane.querySelector<HTMLElement>(`#${targetId}`);
      if (!targetEl)
        return;
      const details = targetEl.closest("details") as HTMLDetailsElement | null;
      if (details)
        details.open = true;
      targetEl.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    });
  }

  listen(tablist, "keydown", (event: Event) => {
    const keyEvent = event as KeyboardEvent;
    if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"].includes(keyEvent.key))
      return;
    const activeTab = pane.getAttribute("data-active-tab") || "overview";
    const currentIndex = Math.max(0, tabButtons.findIndex(b => b.getAttribute("data-metaref-tab") === activeTab));
    let nextIndex = currentIndex;
    if (keyEvent.key === "ArrowUp" || keyEvent.key === "ArrowDown") {
      const columns = tabButtons.findIndex(btn => btn.offsetTop !== tabButtons[0].offsetTop);
      if (columns < 1)
        return;
      const delta = keyEvent.key === "ArrowDown" ? columns : -columns;
      nextIndex = (currentIndex + delta + tabButtons.length) % tabButtons.length;
    }
    else if (keyEvent.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % tabButtons.length;
    }
    else if (keyEvent.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + tabButtons.length) % tabButtons.length;
    }
    else if (keyEvent.key === "Home") {
      nextIndex = 0;
    }
    else if (keyEvent.key === "End") {
      nextIndex = tabButtons.length - 1;
    }

    keyEvent.preventDefault();
    const nextTab = tabButtons[nextIndex]?.getAttribute("data-metaref-tab") || "overview";
    selectSettingsTab(pane, nextTab, { focusTab: true, userInitiated: true });
  });

  selectSettingsTab(pane, "overview", { focusTab: false, userInitiated: false });
}
