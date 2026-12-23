import { getPref } from "../../services/preferences/prefs";
import { isSubsystemEnabled, subsystemAllowsRule } from "../../services/preferences/subsystems";
import { isWritableItem } from "../../services/transactions/item-write-policy";
import { showZoteroDirectory } from "../../utils/directories";
import { matchesShortcut, SHORTCUT_DEFAULTS } from "../../utils/shortcuts";
import { getTitleEditor } from "./rich-text";

export function registerShortcuts(win: Window): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.repeat || event.isComposing)
      return;
    const target = event.composedPath()[0] as HTMLElement | undefined;
    // Recording shortcuts must never dispatch library commands.
    if (target?.closest?.("#metaref, .metaref-shortcut-input"))
      return;

    const matching = Object.entries(SHORTCUT_DEFAULTS).filter(([action, fallback]) =>
      matchesShortcut(event, getPref(`shortcut.${action}` as any, fallback) as string, Zotero.isMac),
    );
    if (matching.length !== 1)
      return;
    const [action] = matching[0];
    if (action === "dataDirectory" || action === "profileDirectory") {
      if (target?.closest?.("input, textarea, [contenteditable='true'], editable-text"))
        return;
      event.preventDefault();
      event.stopPropagation();
      void showZoteroDirectory(action === "dataDirectory" ? "data" : "profile");
      return;
    }

    const editor = getTitleEditor(win);
    if (["lint", "chemicalFormula", "easyScholar", "titleSentence", "publicationCase"].includes(action)) {
      const tree = target?.closest?.("#zotero-items-tree, .zotero-items-tree");
      const view = tree?.closest?.("library-view");
      const pane = (win as unknown as { ZoteroPane?: { libraryView?: Element } }).ZoteroPane;
      if (!tree || (view && view !== pane?.libraryView))
        return;
      if (target?.closest?.("input, textarea, [contenteditable='true'], editable-text"))
        return;
      const items = (win as unknown as ReturnType<typeof Zotero.getMainWindow>).ZoteroPane?.getSelectedItems() ?? [];
      if (!items.some(item => item.isRegularItem() && isWritableItem(item)))
        return;
      const ruleID = action === "lint" ? "standard" : action === "chemicalFormula" ? "correct-title-chemical-formula" : action === "titleSentence" ? "correct-title-sentence-case" : action === "publicationCase" ? "correct-publication-title-case" : "tool-update-easyscholar";
      if (!subsystemAllowsRule(ruleID))
        return;
      event.preventDefault();
      event.stopPropagation();
      if (ruleID === "standard")
        void addon.hooks.onLintInBatch(ruleID, items, { core: true });
      else
        void addon.hooks.onLintInBatch(ruleID, items);
    }
    else if (getPref("richtext.hotkey") && isSubsystemEnabled("tools") && editor) {
      event.preventDefault();
      event.stopPropagation();
      addon.hooks.onShortcuts(action, win);
    }
  };

  win.addEventListener("keydown", onKeyDown, true);
  return () => win.removeEventListener("keydown", onKeyDown, true);
}
