import type { RuleForRegularScopeField } from "../../services/lint/rule-base";
import { resolveAddonHost } from "../../kernel/host-globals";
import { getJournalInsights } from "../../services/journals/journal-insights";
import { canRunJournalRule } from "../../services/journals/journal-permissions";
import { Rules } from "../../services/lint/rule-registry";
import { canTrack, enabled, supported } from "../../services/metadata/publication-tracker";
import { isWatched, setProtected, setWatched } from "../../services/metadata/tracking-session";
import { getPref } from "../../services/preferences/prefs";
import { protectedFields, trackingBlocked, trackingEntries, trackKey } from "../../services/storage/tracking-data";
import { isTrashedItem, isWritableItem } from "../../services/transactions/item-write-policy";
import { cleanupResourcesSync } from "../../utils/cleanup";
import { showZoteroDirectory } from "../../utils/directories";
import { redrawItemValues } from "../../utils/item-value-refresh";
import { getLocaleID } from "../../utils/locale";
import { logger } from "../../utils/logger";
import { commandPrimary, commandVisible } from "../../workflows/planning/workflow-policy";

import { openMaintenancePanel } from "./maintenance-panel";
import { message } from "./maintenance-results";

const submission = "tool-check-submission-compliance";

type FieldMenu = _ZoteroTypes.MenuManager.MenuData<_ZoteroTypes.MenuManager.ItemPaneMenuContext>;
type ItemMenu = _ZoteroTypes.MenuManager.MenuData<_ZoteroTypes.MenuManager.LibraryMenuContext>;
type LibraryContext = _ZoteroTypes.MenuManager.LibraryMenuContext & { collectionTreeRows?: Zotero.CollectionTreeRow[] };

async function menuItems(context: LibraryContext): Promise<Zotero.Item[]> {
  if (context.items?.length || !context.collectionTreeRows?.length)
    return context.items ?? [];
  const rows = context.collectionTreeRows ?? [];
  const items = await Promise.all(rows.map(row => row.getItems()));
  return items.flat().filter((item): item is Zotero.Item => Boolean(item && typeof (item as Zotero.Item).isRegularItem === "function"));
}

const icon = typeof rootURI !== "undefined" ? `${rootURI}content/icons/metaref-16.svg` : "";
const registeredMenus: string[] = [];
const handledCommands = new WeakSet<Event>();

function acceptCommand(event: Event) {
  // Native menu listeners can observe the same event more than once during a
  // single dispatch. Zotero may reuse a native command event after a menu is
  // reopened, so keep this guard only for the current dispatch turn.
  if (handledCommands.has(event))
    return false;
  handledCommands.add(event);
  void Promise.resolve().then(() => handledCommands.delete(event));
  return true;
}

function addMenu<T extends _ZoteroTypes.MenuManager.ValidTarget>(options: _ZoteroTypes.MenuManager.MenuOptions<T>) {
  const id = Zotero.MenuManager.registerMenu(options);
  if (id)
    registeredMenus.push(id);
}

export function unregisterMenu() {
  cleanupResourcesSync(registeredMenus.splice(0).map(id => () => Zotero.MenuManager.unregisterMenu(id)), error => logger.error("Menu cleanup failed:", error));
}

export function registerMenu() {
  if (registeredMenus.length)
    return;
  registerItemMenus("main/library/item");
  registerItemMenus("main/library/collection");
  registerFieldMenus();
}

function registerFieldMenus() {
  const isMenuVisible = (key: string): boolean => canRunJournalRule(key) && (getPref(`menu.${key}` as any, true) ?? true);

  const menus: FieldMenu[] = Rules
    .getAll()
    .filter((r): r is RuleForRegularScopeField => r.scope === "field" && Boolean(r.fieldMenu))
    .map(rule => ({
      menuType: "menuitem",
      l10nID: getLocaleID(rule.fieldMenu?.l10nID),
      icon,
      onShowing: (_event, context) => {
        const isPrefEnabled = isMenuVisible(rule.id);
        const typeMatches = !rule.targetItemTypes?.length || context.items.some(item => item.isRegularItem() && rule.targetItemTypes!.includes(item.itemType));
        const visiable: boolean = isPrefEnabled && (rule.targetItemField === context.fieldName) && typeMatches;
        context.setVisible(visiable);
        if (!visiable)
          return;

        // set enabled state: setDisabled returns true when item should be disabled
        const disabled: boolean = !context.editable || !context.items.some(item => item.isRegularItem() && isWritableItem(item)) || !!rule.fieldMenu?.setDisabled?.(context);
        context.setEnabled(!disabled);
      },
      onShown(event, context) {
        checkL10nString(context.menuElem, rule.id, rule.fieldMenu?.l10nID);
      },
      onCommand: (_event, context) => {
        if (!acceptCommand(_event))
          return;
        if (rule.fieldMenu?.onCommand) {
          rule.fieldMenu.onCommand(context);
          return;
        }
        addon.hooks.onLintInBatch(rule.id, context.items);
      },
    }));

  addMenu({
    pluginID: addon.data.config.addonID,
    menuID: "field-menu",
    target: "itemPane/info/row",
    menus,
  });
}

export function shouldShowSeparator(
  currentSection: string[],
  followingSections: string[][],
  isKeyVisible: (key: string) => boolean,
): boolean {
  const currentVisible = currentSection.some(isKeyVisible);
  const followingVisible = followingSections.some(sec => sec.some(isKeyVisible));
  return currentVisible && followingVisible;
}

export const MENU_SECTIONS = {
  primary: ["standard", "tool-update-metadata"],
  review: ["tool-review-metadata", "tool-review-duplicates", "tool-audit-attachment-hygiene"],
  title: ["correct-title-sentence-case", "correct-title-chemical-formula", "tool-title-guillemet", "tool-title-replace"],
  creators: ["correct-creators-case", "correct-creators-pinyin", "tool-disambiguate-creators", "tool-creators-ext", "tool-creators-style", "tool-creators-swap"],
  publication: ["require-language", "tool-set-language", "correct-publication-title-alias", "correct-publication-title-case", "require-journal-abbr", "correct-conference-abbr", "require-university-place"],
  indexing: ["tool-query-esi", "tool-query-nature-index", "tool-update-easyscholar", "tool-check-reproducibility", "tool-audit-integrity-risks", "tool-enrich-oa-grants", "tool-replace-published-pdf", "tool-download-supplementary", "tool-extract-publication-timeline"],
  maintenance: ["correct-date-format", "correct-publisher-name", "correct-place-name", "require-url-last-modified", "no-doi-prefix", "tool-get-short-doi", "correct-attachment-roles", "tool-csl-helper", "tool-clean-extra", "tool-clear-all-extra", "tool-publication-replace", "tool-normalize-entities", "tool-normalize-tags", "tool-check-submission-compliance", "tool-convert-item-type", "show-data-directory", "show-profile-directory"],
} satisfies Record<string, string[]>;

export const MENU_GROUPS = Object.entries(MENU_SECTIONS).filter(([key]) => key !== "primary") as [Exclude<keyof typeof MENU_SECTIONS, "primary">, string[]][];

export function isPrimaryMenu(key: string) {
  return commandPrimary(key, getPref("menu.compact" as any, true) === true, getPref(`menu.primary.${key}` as any, MENU_SECTIONS.primary.includes(key)) === true);
}

function hasBatch(items: Zotero.Item[] = []) {
  let first: Zotero.Item | undefined;
  for (const item of items) {
    if (!item.isRegularItem() || isTrashedItem(item))
      continue;
    if (first && item.id !== first.id)
      return true;
    first = item;
  }
  return false;
}

const itemSwitches = [...protectedFields, "watch"] as const;
type ItemSwitch = typeof itemSwitches[number];

function switchItem(context: LibraryContext, key: ItemSwitch) {
  if (context.items?.length !== 1 || getPref("menu.compact", true) || trackingBlocked())
    return;
  const item = context.items[0];
  if (!item.isRegularItem() || !trackKey(item) || !isWritableItem(item))
    return;
  if (key === "watch" ? canTrack() && supported(item) : enabled("maintenance.protect"))
    return item;
}

function switchState(item: Zotero.Item, key: ItemSwitch) {
  const row = trackingEntries().get(trackKey(item));
  if (key !== "watch")
    return row?.locks?.includes(key) ? "active" : "inactive";
  // Only a direct watch can be removed here. Collection watches remain in force.
  return row?.watched ? "active" : isWatched(item) ? "inherited" : "inactive";
}

function makeSwitch(key: ItemSwitch): ItemMenu {
  const pending = new Map<string, Promise<void>>();
  const showing = new WeakMap<XULElement, LibraryContext>();
  return {
    menuType: "menuitem",
    icon,
    l10nID: getLocaleID(`menu-item-${key}` as Parameters<typeof getLocaleID>[0]),
    async onShowing(_event, context) {
      const element = context.menuElem;
      showing.set(element, context);
      const item = switchItem(context, key);
      context.setVisible(!!item);
      if (!item)
        return;
      // The native menu may reopen before the previous change reaches disk.
      const saving = pending.get(trackKey(item));
      if (saving) {
        context.setEnabled(false);
        await saving;
        if (!element.isConnected || showing.get(element) !== context || !switchItem(context, key))
          return;
      }
      context.setEnabled(true);
      element.setAttribute("data-l10n-args", JSON.stringify({ state: switchState(item, key) }));
    },
    async onCommand(event, context) {
      const item = switchItem(context, key);
      if (!item || !acceptCommand(event) || pending.has(trackKey(item)))
        return;
      const id = trackKey(item);
      const selected = switchState(item, key) !== "active";
      const saving = (key === "watch" ? setWatched([item], [], selected) : setProtected(item, key, selected))
        .catch((error) => {
          logger.error("Item preference update failed:", error);
          const win = context.menuElem?.ownerDocument?.defaultView;
          if (win && !win.closed)
            win.alert(message("error"));
        });
      pending.set(id, saving);
      try {
        await saving;
      }
      finally {
        pending.delete(id);
      }
    },
  };
}

function registerItemMenus(target: "main/library/item" | "main/library/collection") {
  const itemMenu = target === "main/library/item";
  const isMenuVisible = (key: string): boolean => canRunJournalRule(key)
    && (key !== submission || (getPref("maintenance.preflight", true) === true && getPref("subsystem.tools", true) !== false))
    && commandVisible(key, getPref("menu.compact", true) === true, getPref(`menu.${key}` as any, true) !== false);
  const inScope = (key: string, context: LibraryContext) => key !== submission || !itemMenu || hasBatch(context.items);
  const nestedVisible = (key: string, context: LibraryContext) => isMenuVisible(key) && !isPrimaryMenu(key) && inScope(key, context);
  const makeItem = (key: string, primary = false): ItemMenu => {
    const directory = key === "show-data-directory" || key === "show-profile-directory";
    const indexing = ["tool-query-esi", "tool-query-nature-index"].includes(key);
    const rule = key === "standard" ? undefined : Rules.getByID(key as ID);
    const custom = rule?.getItemMenu?.();
    const l10nID = directory ? getLocaleID(`menu-${key}` as any) : key === "standard" ? getLocaleID("menuitem-stdFormatFlow") : getLocaleID(custom?.l10nID || `rule-${key as ID}-menu-item` as Parameters<typeof getLocaleID>[0]);
    return {
      menuType: "menuitem",
      icon,
      l10nID,
      onShowing(_event, context) {
        if (key === submission && !inScope(key, context)) {
          context.setVisible(false);
          context.setEnabled(false);
          return;
        }
        context.setVisible(isMenuVisible(key) && isPrimaryMenu(key) === primary);
        const eligible = context.items?.some((item) => {
          if (isTrashedItem(item) || (!indexing && key !== submission && !item.isEditable()))
            return false;
          if (rule?.scope === "attachment") {
            return Boolean(item.isAttachment?.())
              && (!rule.targetContentTypes?.length || rule.targetContentTypes.includes(item.attachmentContentType || ""))
              && (!rule.targetLinkModes?.length || rule.targetLinkModes.includes(item.attachmentLinkMode));
          }
          return item.isRegularItem()
            && (!(rule?.scope === "item" || rule?.scope === "field" || rule?.scope === "tag") || !rule.targetItemTypes || rule.targetItemTypes.includes(item.itemType));
        });
        context.setEnabled((directory || (context.items?.length ? !!eligible : Boolean((context as LibraryContext).collectionTreeRows?.length)))
          && !(custom?.mutiltipleItems === false && (context.items?.length ?? 0) > 1));
      },
      onShown(_event, context) { checkL10nString(context.menuElem, key, l10nID); },
      async onCommand(_event, context) {
        if (!acceptCommand(_event) || !canRunJournalRule(key))
          return;
        if (directory) {
          await showZoteroDirectory(key === "show-data-directory" ? "data" : "profile");
          return;
        }
        const items = await menuItems(context);
        if (key === submission) {
          if (!isMenuVisible(key) || !inScope(key, context))
            return;
          const rows = itemMenu ? [] : (context as LibraryContext).collectionTreeRows || [];
          const collections = rows.filter(row => row.isCollection?.()).map(row => row.ref as Zotero.Collection);
          openMaintenancePanel(Zotero.getMainWindow(), items, collections);
          return;
        }
        if (indexing) {
          const journals = items.filter(item => item.isRegularItem() && !isTrashedItem(item) && item.itemType === "journalArticle");
          await Promise.all(journals.map(item => getJournalInsights(item, { queryAPI: true })));
          await redrawItemValues(journals.map(item => item.id));
          await resolveAddonHost()?.kernel?.ports?.get?.("journal-insights")?.refreshPane(journals.map(item => item.id));
          return;
        }
        const rules = key === "correct-date-format"
          ? ["correct-date-format", "correct-filing-date-format", "correct-issue-date-format", "correct-priority-date-format"] as const
          : [key as ID | "standard"];
        if (key === "tool-update-metadata")
          await addon.hooks.onLintInBatch([...rules], items, { review: true });
        else if (key === "standard")
          await addon.hooks.onLintInBatch([...rules], items, { core: true });
        else
          await addon.hooks.onLintInBatch([...rules], items);
      },
    };
  };
  const sections = Object.values(MENU_SECTIONS);
  const menus: ItemMenu[] = [{
    menuType: "submenu",
    l10nID: getLocaleID("menuitem-label"),
    icon,
    onShowing(_event, context) {
      context.setVisible(sections.some(keys => keys.some(key => nestedVisible(key, context)))
        || (itemMenu && itemSwitches.some(key => switchItem(context, key))));
      context.setEnabled(["show-data-directory", "show-profile-directory"].some(isMenuVisible) || (context.items?.length ? context.items.some(item => item.isRegularItem() && !isTrashedItem(item)) : Boolean((context as LibraryContext).collectionTreeRows?.length)));
    },
    menus: sections.flatMap((keys, index): ItemMenu[] => [
      ...keys.map(key => makeItem(key)),
      ...(itemMenu && keys === MENU_SECTIONS.maintenance ? itemSwitches.map(makeSwitch) : []),
      ...(index < sections.length - 1
        ? [{ menuType: "separator", onShowing(_event, context) {
            context.setVisible(shouldShowSeparator(keys, sections.slice(index + 1), key => nestedVisible(key, context)));
          } } as ItemMenu]
        : []),
    ]),
  }];
  menus.push(...sections.flat().map(key => makeItem(key, true)));
  addMenu({ pluginID: addon.data.config.addonID, menuID: itemMenu ? "item-menu" : "collection-menu", target, menus });
}

function checkL10nString(menuElem: XULElement, ruleID: string, l10nID?: string) {
  // Since fluent.js is async, when menu first shown, the l10n string is not ready,
  // so we need to wait for i18n string to be ready
  setTimeout(() => {
    if (!menuElem.getAttribute("label") && !menuElem.textContent) {
      logger.warn(`Miss l10n string: ${l10nID}`);
      menuElem.setAttribute("label", `Miss l10n string (${ruleID})`);
    }
  }, 500);
}
