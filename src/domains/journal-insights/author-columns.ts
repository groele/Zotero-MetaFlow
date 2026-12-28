import type { AuthorColumnFormat, FirstLastAuthors, RawCreatorLike } from "../../services/authors/primary-creators";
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
  creators: RawCreatorLike[];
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

// Host creator objects may be modified in place. Compare the exact inputs and
// copy only on a cache miss, without concatenating the whole byline per cell.
function sameCreators(previous: RawCreatorLike[], current: RawCreatorLike[]) {
  if (previous.length !== current.length)
    return false;
  for (let i = 0; i < current.length; i++) {
    const a = previous[i];
    const b = current[i];
    if (a?.creatorType !== b?.creatorType || a?.creatorTypeID !== b?.creatorTypeID
      || a?.fieldMode !== b?.fieldMode || a?.firstName !== b?.firstName
      || a?.lastName !== b?.lastName || a?.name !== b?.name) {
      return false;
    }
  }
  return true;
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
  const cached = authorCache.get(item);
  if (cached && cached.mode === mode && cached.includeAdvisor === includeAdvisor && cached.type === type && sameCreators(cached.creators, creators))
    return cached.result;
  const result = extractFirstLastAuthors(creators, type, mode, { includeThesisAdvisor: includeAdvisor });
  const snapshot = creators.map((creator: RawCreatorLike) => ({
    creatorType: creator?.creatorType,
    creatorTypeID: creator?.creatorTypeID,
    fieldMode: creator?.fieldMode,
    firstName: creator?.firstName,
    lastName: creator?.lastName,
    name: creator?.name,
  }));
  authorCache.set(item, { creators: snapshot, mode, includeAdvisor, type, result });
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
