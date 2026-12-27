import type { AuthorColumnFormat, FirstLastAuthors } from "../../services/authors/primary-creators";
import { observeHostPrefs } from "../../kernel/pref-service";
import { extractFirstLastAuthors } from "../../services/authors/primary-creators";
import { getPref } from "../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../services/preferences/subsystems";
import { cleanupResourcesSync } from "../../utils/cleanup";
import { redrawItemValues } from "../../utils/item-value-refresh";
import { getString } from "../../utils/locale";
import { logger } from "../../utils/logger";

const authorColumnIDs = new Map<string, string>();
let stopAuthorPrefObserver: (() => void) | undefined;
let authorCache = new WeakMap<Zotero.Item, {
  signature: string;
  mode: AuthorColumnFormat;
  includeAdvisor: boolean;
  type: string;
  result: FirstLastAuthors;
}>();

function readColumnFormat(): AuthorColumnFormat {
  const raw = String(getPref("authors.columns.format" as any, "full") || "full");
  return raw === "last-name" || raw === "cjk-compact" ? raw : "full";
}

function readIncludeAdvisor(): boolean {
  return getPref("authors.columns.includeThesisAdvisor" as any, false) === true;
}

function creatorSignature(creators: unknown): string {
  if (!Array.isArray(creators))
    return "";
  return creators.map((c: any) => `${c?.creatorType ?? ""}\u0001${c?.creatorTypeID ?? ""}\u0001${c?.fieldMode ?? ""}\u0001${c?.firstName ?? ""}\u0001${c?.lastName ?? ""}\u0001${c?.name ?? ""}`).join("\u0002");
}

function cachedFirstLast(item: Zotero.Item): FirstLastAuthors {
  if (!addon?.data?.alive || !isSubsystemEnabled("authors") || !item?.isRegularItem?.() || item.deleted)
    return { firstAuthor: "", lastAuthor: "", total: 0 };
  const mode = readColumnFormat();
  const includeAdvisor = readIncludeAdvisor();
  const type = String(item.itemType || "");
  const creators = item.getCreators?.() || [];
  // item.version only changes on sync, so local name edits must be detected
  // from the creator content itself to avoid stale column values.
  const signature = creatorSignature(creators);
  const cached = authorCache.get(item);
  if (cached && cached.mode === mode && cached.includeAdvisor === includeAdvisor && cached.type === type && cached.signature === signature)
    return cached.result;
  const result = extractFirstLastAuthors(creators, type, mode, { includeThesisAdvisor: includeAdvisor });
  authorCache.set(item, { signature, mode, includeAdvisor, type, result });
  return result;
}

function syncAuthorColumns() {
  const enabled = isSubsystemEnabled("authors") && getPref("authors.columns.enabled" as any, true) !== false;
  if (!enabled) {
    removeRegisteredAuthorColumns();
    return;
  }
  const showCount = getPref("authors.columns.showCount" as any, true) !== false;
  const defs: Array<readonly [string, string, (r: FirstLastAuthors) => string]> = [
    ["firstAuthor", "field-first-author", r => r.firstAuthor],
    ["lastAuthor", "field-last-author", r => r.lastAuthor],
  ];
  if (showCount) {
    defs.push(["authorCount", "field-author-count", r => (r.total > 0 ? String(r.total) : "")]);
  }
  else if (authorColumnIDs.has("authorCount")) {
    const id = authorColumnIDs.get("authorCount")!;
    authorColumnIDs.delete("authorCount");
    cleanupResourcesSync([() => Zotero.ItemTreeManager.unregisterColumn(id)], error => logger.error("Author column cleanup failed:", error));
  }
  for (const [dataKey, labelKey, pick] of defs) {
    if (authorColumnIDs.has(dataKey))
      continue;
    const id = Zotero.ItemTreeManager.registerColumn({
      dataKey,
      label: getString(labelKey as any),
      defaultHidden: true,
      columnPickerSubMenu: true,
      dataProvider: (item: Zotero.Item) => pick(cachedFirstLast(item)),
      pluginID: addon.data.config.addonID,
      zoteroPersist: ["width", "hidden", "sortDirection"],
    } as any);
    if (id)
      authorColumnIDs.set(dataKey, id);
  }
  authorCache = new WeakMap();
  void redrawItemValues([]);
}

function removeRegisteredAuthorColumns() {
  const ids = [...authorColumnIDs.values()];
  authorColumnIDs.clear();
  authorCache = new WeakMap();
  if (ids.length)
    cleanupResourcesSync(ids.map(id => () => Zotero.ItemTreeManager.unregisterColumn(id)), error => logger.error("Author column cleanup failed:", error));
}

export function registerAuthorColumns() {
  syncAuthorColumns();
  if (!stopAuthorPrefObserver) {
    stopAuthorPrefObserver = observeHostPrefs(
      ["subsystem.authors", "authors.columns.enabled", "authors.columns.format", "authors.columns.includeThesisAdvisor", "authors.columns.showCount"],
      () => syncAuthorColumns(),
    );
  }
}

export function unregisterAuthorColumns() {
  stopAuthorPrefObserver?.();
  stopAuthorPrefObserver = undefined;
  removeRegisteredAuthorColumns();
}
