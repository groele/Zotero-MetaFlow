import { Rules } from "../../services/lint/rule-registry";
import { preferenceListeners } from "../../services/preferences/preference-listeners";
import { getPref, setPref } from "../../services/preferences/prefs";
import { getString } from "../../utils/locale";
import { MENU_GROUPS, MENU_SECTIONS } from "./menu";

const XHTML_NS = "http://www.w3.org/1999/xhtml";

export function setupMenuSettings(pane: Element) {
  const listen = preferenceListeners(pane);
  const container = pane.querySelector("#metaref-menu-settings");
  if (!container)
    return;
  const doc = pane.ownerDocument!;
  const fragment = doc.createDocumentFragment();
  for (const [key, keys] of [["primary", MENU_SECTIONS.primary], ...MENU_GROUPS]) {
    const group = doc.createElementNS(XHTML_NS, "section");
    group.className = "metaref-menu-group";
    if (key === "primary")
      group.id = "metaref-primary-menu-controls";
    const heading = doc.createElementNS(XHTML_NS, "h4");
    heading.className = "metaref-menu-group-heading";
    doc.l10n!.setAttributes(heading, `metaref-menu-group-${key}`);
    group.appendChild(heading);
    for (const id of keys) {
      const rule = id === "standard" ? undefined : Rules.getByID(id as ID);
      const l10nID = key === "primary"
        ? "menu-core-visible"
        : id.startsWith("show-")
          ? `menu-${id}`
          : id === "standard"
            ? "menuitem-stdFormatFlow"
            : rule?.getItemMenu?.()?.l10nID || `rule-${id}-menu-item`;

      const label = doc.createElementNS(XHTML_NS, "label");
      label.className = "metaref-check-option";
      const control = doc.createElementNS(XHTML_NS, "input") as HTMLInputElement;
      control.type = "checkbox";
      control.id = `metaref-check-menu-${id}`;
      control.setAttribute("preference", `${addon.data.config.prefsPrefix}.menu.${id}`);
      control.checked = getPref(`menu.${id}` as any, true) !== false;
      const caption = doc.createElementNS(XHTML_NS, "span");
      caption.id = `${control.id}-label`;
      caption.textContent = getString(l10nID as any);
      control.setAttribute("aria-labelledby", caption.id);
      label.append(control, caption);

      const syncControl = () => setPref(`menu.${id}` as any, control.checked);
      listen(control, "change", syncControl);
      listen(control, "command", syncControl);

      const row = doc.createElementNS(XHTML_NS, "div");
      row.className = "metaref-menu-placement-row";
      const placement = doc.createElementNS(XHTML_NS, "select") as HTMLSelectElement;
      doc.l10n!.setAttributes(placement, "metaref-menu-placement");
      for (const value of ["none", "primary", "nested"]) {
        const option = doc.createElementNS(XHTML_NS, "option") as HTMLOptionElement;
        option.value = value;
        doc.l10n!.setAttributes(option, `metaref-menu-placement-${value}`);
        placement.append(option);
      }
      const preferredPrimary = () => getPref(`menu.primary.${id}` as any, MENU_SECTIONS.primary.includes(id)) === true;
      placement.value = control.checked ? preferredPrimary() ? "primary" : "nested" : "none";
      listen(placement, "change", () => {
        const visible = placement.value !== "none";
        setPref(`menu.${id}` as any, visible);
        if (visible)
          setPref(`menu.primary.${id}` as any, placement.value === "primary");
        control.checked = visible;
      });
      const syncPlacement = () => {
        placement.value = control.checked ? preferredPrimary() ? "primary" : "nested" : "none";
      };
      const syncVisibility = (event: Event) => {
        if (event.target === control)
          syncPlacement();
      };
      listen(row, "change", syncVisibility);
      listen(row, "command", syncVisibility);
      listen(pane, "metaref-preferences-synced", syncPlacement);
      row.append(label, placement);
      if (key === "primary")
        row.setAttribute("data-core-menu-command", id);
      group.appendChild(row);
    }
    fragment.appendChild(group);
  }
  container.appendChild(fragment);
  const updateCompact = () => {
    const compact = getPref("menu.compact" as any, true) === true;
    const additional = pane.querySelector<HTMLElement>("#metaref-additional-menu-options");
    if (additional)
      additional.hidden = compact;
    for (const placement of pane.querySelectorAll<HTMLSelectElement>("[data-core-menu-command] select"))
      placement.hidden = compact;
  };
  listen(pane, "change", updateCompact);
  listen(pane, "command", updateCompact);
  listen(pane, "metaref-preferences-synced", updateCompact);
  updateCompact();
}
