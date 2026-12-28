import { resolveAddonHost } from "../../kernel/host-globals";
import { EASYSCHOLAR_FIELD_DEFINITIONS, getEasyScholarFieldMessageID, isEasyScholarFieldEnabled } from "../../services/journals/easyscholar";
import { journalNumericDisplayValue, journalNumericSortValue } from "../../services/journals/journal-column-sort";
import { cachedJournalInsights } from "../../services/journals/journal-insights";
import { presentJournalInsights } from "../../services/journals/journal-insights-presentation";
import { isJournalIndexEnabled } from "../../services/journals/journal-permissions";
import * as journalRankingIndex from "../../services/journals/journal-ranking-index";
import { readJournalRankingValues } from "../../services/journals/journal-ranking-rows";
import { extractTLDRFromItem } from "../../services/metadata/tool-update-metadata/tldr";
import { getPref } from "../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../services/preferences/subsystems";
import { diffCalendarDays } from "../../services/publication-timeline/dates";
import { getTimelineEntrySync, resolveTimelineView } from "../../services/publication-timeline/store";
import { cleanupResourcesSync } from "../../utils/cleanup";
import { getString } from "../../utils/locale";
import { logger } from "../../utils/logger";
import { registerAuthorColumns, unregisterAuthorColumns } from "./author-columns";

const registeredColumns: string[] = [];
const indexColumns = new Map<string, string>();
const easyScholarColumns = new Map<string, { id: string; main: boolean }>();
let rankingCache = new WeakMap<Zotero.Item, {
  extra: string;
  issn: string;
  title: string;
  revision: number;
  values: ReturnType<typeof readJournalRankingValues>;
  merged: ReturnType<typeof journalRankingIndex.readJournalRankingIndex>;
}>();
let healthCache = new WeakMap<Zotero.Item, {
  version: number;
  fingerprint: string;
  encoded: string;
}>();
const numericFields = new Set(["impactFactor", "impactFactor5Year", "jci", "compoundIF", "comprehensiveIF"]);

function resolveHealthEncoded(item: Zotero.Item): string {
  if (!addon?.data?.alive || !item || typeof item.isRegularItem !== "function" || !item.isRegularItem() || item.deleted)
    return "";
  const summarize = resolveAddonHost()?.kernel?.ports?.get?.("lint-engine")?.summarizeHealth;
  if (typeof summarize !== "function")
    return "";
  const version = typeof (item as any).version === "number" && (item as any).version > 0 ? (item as any).version : 0;
  const cached = healthCache.get(item);
  if (version > 0 && cached && cached.version === version)
    return cached.encoded;
  const fingerprint = version > 0
    ? ""
    : `${item.itemType}|${item.getField?.("title") || ""}|${item.getField?.("DOI") || ""}|${item.getField?.("extra") || ""}|${item.getField?.("date") || ""}|${item.getField?.("url") || ""}`;
  if (!version && cached && cached.fingerprint === fingerprint)
    return cached.encoded;
  const summary = summarize(item);
  const badge = summary.status === "retracted"
    ? `⛔ ${getString("health-col-retracted")}`
    : summary.status === "error"
      ? `✗ ${summary.errorCount}`
      : summary.status === "warning"
        ? `⚠ ${summary.warningCount}`
        : summary.status === "suggestion"
          ? `· ${summary.suggestionCount}`
          : "✓";
  const encoded = `${summary.sortKey}::${summary.status}::${badge}`;
  healthCache.set(item, { version, fingerprint, encoded });
  return encoded;
}

function mergedRankings(item: Zotero.Item) {
  const extra = String(item.getField("extra") || "");
  const issn = String(item.getField("ISSN") || "");
  const title = String(
    item.itemType === "conferencePaper"
      ? item.getField("proceedingsTitle") || item.getField("conferenceName") || ""
      : item.getField("publicationTitle") || "",
  );
  const revision = "getJournalRankingIndexRevision" in journalRankingIndex && typeof journalRankingIndex.getJournalRankingIndexRevision === "function"
    ? journalRankingIndex.getJournalRankingIndexRevision()
    : 0;
  let cached = rankingCache.get(item);
  if (!cached || cached.extra !== extra || cached.issn !== issn || cached.title !== title || cached.revision !== revision) {
    const values = cached && cached.extra === extra ? cached.values : readJournalRankingValues(extra);
    const merged = journalRankingIndex.readJournalRankingIndex(item, values);
    cached = { extra, issn, title, revision, values, merged };
    rankingCache.set(item, cached);
  }
  return cached.merged;
}

export function registerExtraColumns() {
  registerEasyScholarColumns();
  registerIndexColumns();
  registerAuthorColumns();
  if (registeredColumns.length)
    return;
  const abbreviationColumn = Zotero.ItemTreeManager.registerColumn({
    dataKey: "abbr",
    label: getString("field-abbr"),
    dataProvider: (item, _dataKey) => {
      if (!addon?.data?.alive || !ztoolkit?.ExtraField)
        return "";
      if (item.itemType === "journalArticle")
        return item.getField("journalAbbreviation");
      else if (item.itemType === "thesis")
        return item.getField("university");
      else if (item.itemType === "patent")
        return item.getField("country");
      else if (item.itemType === "conferencePaper")
        return ztoolkit.ExtraField.getExtraField(item, "shortConferenceName") || "";
      else
        return ztoolkit.ExtraField.getExtraField(item, "abbr") || "";
    },
    pluginID: addon.data.config.addonID,
    zoteroPersist: ["width", "hidden", "sortDirection"],
  });
  if (abbreviationColumn)
    registeredColumns.push(abbreviationColumn);
  const tldrColumn = Zotero.ItemTreeManager.registerColumn({
    dataKey: "tldr",
    label: getString("field-tldr") || "TL;DR Takeaway",
    dataProvider: (item, _dataKey) => {
      if (!addon?.data?.alive || !item)
        return "";
      return extractTLDRFromItem(item) || "";
    },
    pluginID: addon.data.config.addonID,
    zoteroPersist: ["width", "hidden", "sortDirection"],
  });
  if (tldrColumn)
    registeredColumns.push(tldrColumn);
  const healthColumn = Zotero.ItemTreeManager.registerColumn({
    dataKey: "metaHealth",
    label: getString("field-meta-health"),
    columnPickerSubMenu: true,
    dataProvider: (item, _dataKey) => resolveHealthEncoded(item),
    renderCell: (_index: number, value: string, column: { className: string }, _first: boolean, doc: Document) => {
      const cell = doc.createElementNS("http://www.w3.org/1999/xhtml", "span") as HTMLSpanElement;
      cell.className = `cell ${column.className}`;
      if (!value)
        return cell;
      const parts = value.split("::");
      const status = parts[1] || "";
      const display = parts[2] || value;
      cell.textContent = display;
      if (status === "retracted" || status === "error")
        cell.style.color = "var(--accent-red, #dc2626)";
      else if (status === "warning")
        cell.style.color = "var(--accent-orange, #d97706)";
      else if (status === "healthy")
        cell.style.color = "var(--accent-green, #16a34a)";
      return cell;
    },
    pluginID: addon.data.config.addonID,
    zoteroPersist: ["width", "hidden", "sortDirection"],
  });
  if (healthColumn)
    registeredColumns.push(healthColumn);
}

function registerIndexColumns() {
  for (const [key, label, kind, property] of [
    ["natureIndex", "field-nature-index", "nature", "value"],
    ["esiMatch", "field-esi-match", "esi", "basis"],
    ["natureMatch", "field-nature-match", "nature", "basis"],
    ["esiSource", "field-esi-source", "esi", "source"],
    ["natureSource", "field-nature-source", "nature", "source"],
  ] as const) {
    const existing = indexColumns.get(key);
    if (!isJournalIndexEnabled(kind)) {
      if (existing && Zotero.ItemTreeManager.isCustomColumn(existing))
        Zotero.ItemTreeManager.unregisterColumn(existing);
      indexColumns.delete(key);
      continue;
    }
    if (existing && Zotero.ItemTreeManager.isCustomColumn(existing))
      continue;
    const id = Zotero.ItemTreeManager.registerColumn({
      dataKey: key,
      label: getString(label),
      columnPickerSubMenu: key !== "natureIndex",
      dataProvider: (item) => {
        if (!addon.data.alive || !isJournalIndexEnabled(kind) || item.itemType !== "journalArticle")
          return "";
        const result = cachedJournalInsights(item);
        if (!result)
          return "";
        if (key === "natureIndex")
          return result.natureIndex ? "✓" : "";
        return presentJournalInsights(result, Zotero.locale)[kind === "esi" ? 0 : 1][property];
      },
      pluginID: addon.data.config.addonID,
      zoteroPersist: ["width", "hidden", "sortDirection"],
    });
    if (id)
      indexColumns.set(key, id);
  }
}

export function registerEasyScholarColumns() {
  if (!addon?.data?.alive || !Zotero.ItemTreeManager)
    return;
  for (const field of EASYSCHOLAR_FIELD_DEFINITIONS) {
    const existing = easyScholarColumns.get(field.key);
    if (!isEasyScholarFieldEnabled(field.key)) {
      if (existing && Zotero.ItemTreeManager.isCustomColumn(existing.id))
        Zotero.ItemTreeManager.unregisterColumn(existing.id);
      easyScholarColumns.delete(field.key);
      continue;
    }
    if (existing && existing.main === true && Zotero.ItemTreeManager.isCustomColumn(existing.id))
      continue;
    if (existing && Zotero.ItemTreeManager.isCustomColumn(existing.id))
      Zotero.ItemTreeManager.unregisterColumn(existing.id);
    const registered = Zotero.ItemTreeManager.registerColumn({
      dataKey: field.key === "esi" ? "esiDiscipline" : `easyScholar-${field.key}`,
      label: getString(field.key === "esi" ? "field-esi" : getEasyScholarFieldMessageID(field.key) as any),
      columnPickerSubMenu: false,
      dataProvider: (item: Zotero.Item) => {
        if (!addon.data.alive || !isEasyScholarFieldEnabled(field.key) || !["journalArticle", "conferencePaper"].includes(item.itemType) || (field.key === "esi" && item.itemType !== "journalArticle"))
          return "";
        const saved = mergedRankings(item).get(field.key) || "";
        return field.key === "esi" ? cachedJournalInsights(item)?.esi || saved : numericFields.has(field.key) ? journalNumericSortValue(saved) : saved;
      },
      ...numericFields.has(field.key) && { renderCell: (_index: number, value: string, column: { className: string }, _first: boolean, doc: Document) => {
        const cell = doc.createElementNS("http://www.w3.org/1999/xhtml", "span") as HTMLSpanElement;
        cell.className = `cell ${column.className}`;
        cell.textContent = journalNumericDisplayValue(value);
        return cell;
      } },
      pluginID: addon.data.config.addonID,
      zoteroPersist: ["width", "hidden", "sortDirection"],
    });
    if (registered)
      easyScholarColumns.set(field.key, { id: registered, main: true });
  }
  registerTimelineColumn();
}

let timelineColumnID: string | undefined;

export type TimelineFallbackFormat = "asterisk" | "tilde" | "plain" | "hide";

export function readTimelineFallbackFormat(): TimelineFallbackFormat {
  const value = String(getPref("timeline.fallbackColumnFormat", "asterisk") || "asterisk");
  return value === "tilde" || value === "plain" || value === "hide" ? value : "asterisk";
}

export function formatTimelineFallbackDays(num: string, format: TimelineFallbackFormat = readTimelineFallbackFormat()): string {
  if (!num || format === "hide")
    return "";
  if (format === "tilde")
    return `~${num} d`;
  if (format === "plain")
    return `${num} d`;
  return `${num} d*`;
}

export function encodeTimelineCycleColumnValue(
  entry: ReturnType<typeof getTimelineEntrySync>,
  fallbackFormat: TimelineFallbackFormat = "asterisk",
): string {
  if (!entry)
    return "";
  const view = resolveTimelineView(entry);
  if (view.metrics.hasDateInversion)
    return "";
  if (view.metrics.receivedToAcceptedDays !== null)
    return journalNumericSortValue(String(view.metrics.receivedToAcceptedDays));
  if (fallbackFormat === "hide")
    return "";
  const onlineSpan = diffCalendarDays(view.received?.date, view.online?.date);
  const pubFallback = onlineSpan !== null && onlineSpan >= 0
    ? onlineSpan
    : view.metrics.receivedToPublishedDays;
  if (pubFallback !== null && pubFallback >= 0)
    return `${journalNumericSortValue(String(pubFallback))}::pub`;
  const issueSpan = diffCalendarDays(view.online?.date, view.published?.date);
  return issueSpan !== null && issueSpan > 0
    ? `${journalNumericSortValue(String(issueSpan))}::issue`
    : "";
}

export function registerTimelineColumn() {
  if (!addon?.data?.alive || !Zotero.ItemTreeManager)
    return;
  const enabled = isSubsystemEnabled("timeline") && getPref("timeline.showColumn", false) === true;
  if (!enabled) {
    if (timelineColumnID && Zotero.ItemTreeManager.isCustomColumn(timelineColumnID))
      Zotero.ItemTreeManager.unregisterColumn(timelineColumnID);
    timelineColumnID = undefined;
    return;
  }
  if (timelineColumnID && Zotero.ItemTreeManager.isCustomColumn(timelineColumnID))
    return;
  // Every save, override, undo and restore replaces the stored entry. Only
  // cache the encoded column, never share mutable views with other consumers.
  const cycles = new WeakMap<NonNullable<ReturnType<typeof getTimelineEntrySync>>, string>();
  const registered = Zotero.ItemTreeManager.registerColumn({
    dataKey: "publicationTimelineCycle",
    label: getString("field-timeline-cycle"),
    dataProvider: (item: Zotero.Item) => {
      if (!addon.data.alive || !isSubsystemEnabled("timeline") || !item?.isRegularItem?.())
        return "";
      const entry = getTimelineEntrySync(item.libraryID, item.key);
      if (!entry)
        return "";
      let value = cycles.get(entry);
      if (value === undefined) {
        value = encodeTimelineCycleColumnValue(entry);
        cycles.set(entry, value);
      }
      if ((value.endsWith("::pub") || value.endsWith("::issue")) && readTimelineFallbackFormat() === "hide")
        return "";
      return value;
    },
    renderCell: (_index: number, value: string, column: { className: string }, _first: boolean, doc: Document) => {
      const cell = doc.createElementNS("http://www.w3.org/1999/xhtml", "span") as HTMLSpanElement;
      cell.className = `cell ${column.className}`;
      const isPubFallback = value.endsWith("::pub");
      const isIssueFallback = value.endsWith("::issue");
      const raw = isPubFallback ? value.slice(0, -5) : isIssueFallback ? value.slice(0, -7) : value;
      const num = journalNumericDisplayValue(raw);
      if (!num)
        return cell;
      if (isPubFallback || isIssueFallback) {
        const display = formatTimelineFallbackDays(num);
        if (!display)
          return cell;
        cell.textContent = display;
        if (getPref("timeline.fallbackColumnMuted", true) !== false)
          cell.style.color = "var(--fill-secondary)";
        const zh = String(Zotero.locale || "").startsWith("zh");
        cell.title = isIssueFallback
          ? (zh ? "网络首发至正式出版（缺收稿与接收日期）" : "Online to published issue (no received/accepted date)")
          : (zh ? "收稿至网络首发/出版（缺接收日期）" : "Received to online/published (no accepted date)");
        return cell;
      }
      cell.textContent = `${num} d`;
      return cell;
    },
    pluginID: addon.data.config.addonID,
    zoteroPersist: ["width", "hidden", "sortDirection"],
  });
  timelineColumnID = registered || undefined;
}

export function unregisterExtraColumns() {
  const easyScholarIDs = [...easyScholarColumns.values()].map(column => column.id).concat([...indexColumns.values()]);
  if (timelineColumnID) {
    easyScholarIDs.push(timelineColumnID);
    timelineColumnID = undefined;
  }
  indexColumns.clear();
  easyScholarColumns.clear();
  rankingCache = new WeakMap();
  healthCache = new WeakMap();
  unregisterAuthorColumns();
  cleanupResourcesSync(easyScholarIDs.map(id => () => Zotero.ItemTreeManager.unregisterColumn(id)), error => logger.error("EasyScholar column cleanup failed:", error));
  cleanupResourcesSync(registeredColumns.splice(0).map(id => () => Zotero.ItemTreeManager.unregisterColumn(id)), error => logger.error("Column cleanup failed:", error));
}
