import type { ResearchMetadataExtraction } from "../metadata/research-metadata";
import type { AuthorPaperCreator, AuthorPaperInput } from "../publication-timeline/author-stats-types";
import type { StoredTimelineEntry } from "../publication-timeline/store";
import type { ResolvedTimelineView } from "../publication-timeline/timeline-types";
import { journalKey, matchesYearFilter } from "../publication-timeline/dashboard-data";
import { journalPublishers } from "../publication-timeline/publishers";
import { resolveTimelineView } from "../publication-timeline/store";
import { classifyTimelineRowCycle, readCachedOpenAlexResearchByDOI } from "./author-attribution";

export interface AuthorScopeOption {
  id: string;
  libraryID: number;
  collectionID: number | null;
  name: string;
  depth: number;
}

export interface TimelineRowSummary {
  entry: StoredTimelineEntry;
  view: ResolvedTimelineView;
  journal: string;
  year: string;
  invalid: boolean;
  reason: string;
  span: number | null;
  firstDays: number | null;
  totalDays: number | null;
  source: "manual" | "pdf" | "fulltext" | "online";
  isUnusuallyLong: boolean;
}

export interface ScopedAuthorPaper extends AuthorPaperInput {
  libraryID: number;
  title: string;
  doi?: string;
  hasTimeline: boolean;
  yearSource: "timeline" | "item-date" | "missing";
}

export interface LoadedAuthorScope {
  libraryID: number;
  collectionID: number | null;
  scopeLabel: string;
  scopeKind: "library" | "collection" | "timeline-only";
  totalRegularBeforeFilter: number;
  papersWithTimeline: number;
  papersWithoutTimeline: number;
  papers: ScopedAuthorPaper[];
}

const NON_REGULAR_TYPES = new Set(["attachment", "note", "annotation"]);
const YEAR_RE = /\b(1\d{3}|20\d{2}|21\d{2})\b/;
const ITEM_LOAD_CHUNK = 160;
const HYDRATION_CHUNK = 8;

const yieldTick = () => typeof setTimeout === "function" ? new Promise<void>(resolve => setTimeout(resolve, 0)) : Promise.resolve();

function safeField(item: Pick<Zotero.Item, "getField"> | null | undefined, field: string): string {
  try {
    return typeof item?.getField === "function" ? String(item.getField(field as any) || "").trim() : "";
  }
  catch { return ""; }
}

export function extractItemPublicationYear(item: Pick<Zotero.Item, "getField"> | null | undefined): string {
  for (const field of ["year", "date"]) {
    const match = safeField(item, field).match(YEAR_RE);
    if (match)
      return match[1];
  }
  return "";
}

function isRegularLiveItem(item: Zotero.Item | null | undefined): item is Zotero.Item {
  if (!item || item.deleted || (item as any).inTrash)
    return false;
  return typeof item.isRegularItem === "function" ? item.isRegularItem() : !NON_REGULAR_TYPES.has(String(item.itemType || ""));
}

export function listLibraryCollections(libraryID: number): AuthorScopeOption[] {
  try {
    const all = Zotero.Collections?.getByLibrary?.(libraryID, true);
    if (!Array.isArray(all) || !all.length)
      return [];
    const byParent = new Map<number | null, Zotero.Collection[]>();
    for (const col of all) {
      if (!col || col.deleted)
        continue;
      const parentID = col.parentID ? Number(col.parentID) : null;
      const list = byParent.get(parentID) ?? [];
      list.push(col);
      byParent.set(parentID, list);
    }
    const out: AuthorScopeOption[] = [];
    const visited = new Set<number>();
    const walk = (parentID: number | null, depth: number) => {
      for (const col of (byParent.get(parentID) ?? []).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")))) {
        if (visited.has(col.id))
          continue;
        visited.add(col.id);
        out.push({ id: `collection:${col.id}`, libraryID, collectionID: col.id, name: String(col.name || `#${col.id}`), depth });
        walk(col.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }
  catch { return []; }
}

async function loadItemsByIdsChunked(ids: readonly number[], isStale: () => boolean): Promise<Zotero.Item[] | null> {
  const items: Zotero.Item[] = [];
  for (let i = 0; i < ids.length; i += ITEM_LOAD_CHUNK) {
    if (isStale())
      return null;
    const slice = ids.slice(i, i + ITEM_LOAD_CHUNK);
    const loaded = typeof Zotero.Items?.getAsync === "function"
      ? await Zotero.Items.getAsync(slice)
      : (typeof Zotero.Items?.get === "function" ? Zotero.Items.get(slice) : []);
    if (isStale())
      return null;
    if (Array.isArray(loaded)) {
      for (const item of loaded) {
        if (isRegularLiveItem(item))
          items.push(item);
      }
    }
    if (i + ITEM_LOAD_CHUNK < ids.length)
      await yieldTick();
  }
  return items;
}

function collectCollectionItems(collection: Zotero.Collection): { ids: number[]; directItems: Zotero.Item[] } {
  const recursive = Boolean(Zotero.Prefs?.get?.("recursiveCollections"));
  const idSet = new Set<number>();
  const directItems: Zotero.Item[] = [];
  const seenCols = new Set<number>();
  const queue: Zotero.Collection[] = [collection];
  while (queue.length) {
    const col = queue.shift()!;
    if (!col || col.deleted || seenCols.has(col.id))
      continue;
    seenCols.add(col.id);
    const raw = col.getChildItems?.(true, false) as unknown;
    if (Array.isArray(raw)) {
      for (const entry of raw) {
        if (typeof entry === "number")
          idSet.add(entry);
        else if (isRegularLiveItem(entry as Zotero.Item))
          directItems.push(entry as Zotero.Item);
      }
    }
    if (recursive && typeof col.getChildCollections === "function") {
      const subs = col.getChildCollections(false, false);
      if (Array.isArray(subs))
        queue.push(...subs);
    }
  }
  return { ids: [...idSet], directItems };
}

function paperFromHostItem(libraryID: number, item: Zotero.Item, timeline?: TimelineRowSummary): ScopedAuthorPaper {
  const creatorsRaw = item.getCreators?.();
  const creators: AuthorPaperCreator[] = Array.isArray(creatorsRaw) ? creatorsRaw : [];
  const doi = safeField(item, "DOI") || timeline?.entry.doi || undefined;
  const itemJournal = safeField(item, "publicationTitle") || safeField(item, "bookTitle") || safeField(item, "proceedingsTitle");
  const itemYear = extractItemPublicationYear(item);
  const timelineYear = timeline && /^\d{4}$/.test(timeline.year) ? timeline.year : "";
  const cycle = timeline ? classifyTimelineRowCycle(timeline) : { exactCycleDays: null, cycleKind: "missing" as const };
  return {
    libraryID,
    itemKey: String(item.key || ""),
    itemType: String(item.itemType || timeline?.entry.itemType || "") || undefined,
    title: safeField(item, "title"),
    doi,
    journal: (timeline?.entry.journalTitle || itemJournal || "").trim(),
    year: timelineYear || itemYear,
    yearSource: timelineYear ? "timeline" : itemYear ? "item-date" : "missing",
    hasTimeline: Boolean(timeline),
    span: timeline ? timeline.span : null,
    exactCycleDays: cycle.exactCycleDays,
    cycleKind: cycle.cycleKind,
    creators,
  };
}

function paperFromTimelineFallback(libraryID: number, row: TimelineRowSummary): ScopedAuthorPaper {
  const item = Zotero.Items?.getByLibraryAndKey?.(libraryID, row.entry.itemKey);
  if (item && isRegularLiveItem(item))
    return paperFromHostItem(libraryID, item, row);
  const year = /^\d{4}$/.test(row.year) ? row.year : "";
  const cycle = classifyTimelineRowCycle(row);
  return {
    libraryID,
    itemKey: row.entry.itemKey,
    itemType: row.entry.itemType,
    title: "",
    doi: row.entry.doi,
    journal: String(row.entry.journalTitle || "").trim(),
    year,
    yearSource: year ? "timeline" : "missing",
    hasTimeline: true,
    span: row.span,
    exactCycleDays: cycle.exactCycleDays,
    cycleKind: cycle.cycleKind,
    creators: [],
  };
}

function dedupeHostItems(libraryID: number, items: readonly Zotero.Item[], timelineByKey: ReadonlyMap<string, TimelineRowSummary>): ScopedAuthorPaper[] {
  const seen = new Set<string>();
  const out: ScopedAuthorPaper[] = [];
  for (const item of items) {
    if (!item.key || seen.has(item.key))
      continue;
    seen.add(item.key);
    out.push(paperFromHostItem(libraryID, item, timelineByKey.get(item.key)));
  }
  return out;
}

export async function loadScopedAuthorPapers(options: {
  libraryID: number;
  collectionID?: number | null;
  timelineRows: readonly TimelineRowSummary[];
  journalFilter?: string;
  publisherByJournal?: ReadonlyMap<string, string>;
  yearFilter?: string;
  isStale: () => boolean;
}): Promise<LoadedAuthorScope | null> {
  const { libraryID, collectionID = null, timelineRows, journalFilter = "", yearFilter = "", isStale } = options;
  const timelineByKey = new Map(timelineRows.map(r => [r.entry.itemKey, r]));
  const lib = Zotero.Libraries?.get?.(libraryID);
  const libName = lib ? String(lib.name || "").trim() : "";
  let scopeLabel = libName || `Library #${libraryID}`;
  let scopeKind: LoadedAuthorScope["scopeKind"] = "library";
  let rawPapers: ScopedAuthorPaper[] = [];

  if (collectionID !== null) {
    const col = typeof Zotero.Collections?.getAsync === "function"
      ? await Zotero.Collections.getAsync(collectionID)
      : Zotero.Collections?.get?.(collectionID);
    if (isStale())
      return null;
    if (col && !col.deleted) {
      scopeKind = "collection";
      scopeLabel = libName ? `${libName} / ${col.name}` : String(col.name || `#${collectionID}`);
      const { ids, directItems } = collectCollectionItems(col);
      const loaded = ids.length ? await loadItemsByIdsChunked(ids, isStale) : directItems;
      if (loaded === null || isStale())
        return null;
      rawPapers = dedupeHostItems(libraryID, loaded, timelineByKey);
    }
  }
  else if (typeof Zotero.Items?.getAll === "function") {
    const rawAll = await (Zotero.Items.getAll as any)(libraryID, true, false, true);
    if (isStale())
      return null;
    const items = Array.isArray(rawAll) && rawAll.length
      ? (typeof rawAll[0] === "number" ? await loadItemsByIdsChunked(rawAll as number[], isStale) : (rawAll as Zotero.Item[]).filter(isRegularLiveItem))
      : [];
    if (items === null || isStale())
      return null;
    rawPapers = dedupeHostItems(libraryID, items, timelineByKey);
  }
  else {
    scopeKind = "timeline-only";
    rawPapers = timelineRows.map(row => paperFromTimelineFallback(libraryID, row));
  }

  const totalRegularBeforeFilter = rawPapers.length;
  const numericYears = rawPapers.map(p => Number(p.year)).filter(y => Number.isFinite(y) && y >= 1000);
  const latestYear = numericYears.length ? Math.max(...numericYears) : null;
  const publisherMap = journalFilter.startsWith("publisher:")
    ? journalPublishers(rawPapers.map(p => ({ journal: journalKey(p.journal) || "?", entry: { journalTitle: p.journal, publishing: timelineByKey.get(p.itemKey)?.entry.publishing } })) as any)
    : options.publisherByJournal;

  const filtered = rawPapers.filter((paper) => {
    const jKey = journalKey(paper.journal) || "?";
    if (journalFilter && (journalFilter.startsWith("publisher:") ? publisherMap?.get(jKey) !== journalFilter : jKey !== journalFilter))
      return false;
    if (yearFilter && !matchesYearFilter(paper.year || "?", yearFilter, latestYear))
      return false;
    return true;
  });
  const papersWithTimeline = filtered.filter(p => p.hasTimeline).length;
  return { libraryID, collectionID, scopeLabel, scopeKind, totalRegularBeforeFilter, papersWithTimeline, papersWithoutTimeline: filtered.length - papersWithTimeline, papers: filtered };
}

export async function hydrateCachedResearchChunked(
  papers: readonly ScopedAuthorPaper[],
  isStale: () => boolean,
): Promise<Map<string, ResearchMetadataExtraction> | null> {
  const candidates = papers.filter(p => p.doi && p.creators.length);
  const hydrated = new Map<string, ResearchMetadataExtraction>();
  for (let i = 0; i < candidates.length; i += HYDRATION_CHUNK) {
    if (isStale())
      return null;
    const results = await Promise.all(candidates.slice(i, i + HYDRATION_CHUNK).map(async p => [p.itemKey, await readCachedOpenAlexResearchByDOI(p.doi, p.creators)] as const));
    if (isStale())
      return null;
    for (const [key, res] of results) {
      if (res)
        hydrated.set(key, res);
    }
    if (i + HYDRATION_CHUNK < candidates.length)
      await yieldTick();
  }
  return hydrated;
}

export function buildNoTimelineDrillRow(paper: ScopedAuthorPaper): TimelineRowSummary {
  const entry: StoredTimelineEntry = {
    libraryID: paper.libraryID,
    key: `${paper.libraryID}:${paper.itemKey}`,
    itemKey: paper.itemKey,
    journalTitle: paper.journal || undefined,
    itemType: paper.itemType,
    doi: paper.doi,
  };
  return {
    entry,
    view: resolveTimelineView(entry),
    journal: journalKey(paper.journal) || "?",
    year: paper.year || "?",
    invalid: false,
    reason: "",
    span: null,
    firstDays: null,
    totalDays: null,
    source: "pdf",
    isUnusuallyLong: false,
  };
}
