import type { EasyScholarField, EasyScholarRank } from "./easyscholar";
import type { RankingEvidence, RankingProvenance } from "./ranking-provenance";
import { resolveZoteroHost } from "../../kernel/host-globals";
import { createLogger } from "../../utils/logger";
import { recordCacheAuditEvent } from "../storage/cache-audit";
import { quarantineCorruptCacheFile, readJsonOutcome } from "../storage/cache-io";
import { cacheMutation } from "../storage/cache-mutation";
import {
  JOURNAL_RANKINGS_FILE,
  metaflowCacheDirectory,
} from "../storage/cache-paths";
import { EASYSCHOLAR_FIELD_DEFINITIONS } from "./easyscholar";
import { extractValidISSNs, normalizeJournalTitle } from "./journal-identity";
import { readRankingEvidence } from "./ranking-provenance";

interface Entry { updatedAt: number; values: Partial<Record<EasyScholarField, string>>; issns?: string[]; removed?: EasyScholarField[]; provenance?: RankingProvenance }
interface Store { version: 1; entries: Record<string, Entry> }
const logger = createLogger("journal-ranking-index");
const entries = new Map<string, Entry>();
const MAX_ENTRIES = 20_000;
const MEMBERSHIP_FIELDS = new Set<EasyScholarField>(["sci", "ssci", "ei", "utd24", "ft50", "cssci", "pku", "cscd", "technologyCore"]);
let ready: Promise<void> | undefined;
let loadedPath: string | undefined;
let writes = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | undefined;
let revision = 0;
let dirty = false;
let queuedRevision = -1;
let readOnly = false;
let generation = 0;
let lastBackupAt = 0;

export function journalRankingIndexPath(): string | undefined {
  const host = resolveZoteroHost();
  return typeof IOUtils !== "undefined" && typeof PathUtils !== "undefined" && host?.Profile?.dir
    ? PathUtils.join(metaflowCacheDirectory(), JOURNAL_RANKINGS_FILE)
    : undefined;
}

function keys(item: Zotero.Item) {
  const type = item.itemType === "conferencePaper" ? "conference" : "journal";
  const title = item.itemType === "conferencePaper"
    ? item.getField("proceedingsTitle") || item.getField("conferenceName")
    : item.getField("publicationTitle");
  const issns = extractValidISSNs(item.getField("ISSN"));
  const normalized = normalizeJournalTitle(title);
  return [...issns.map(value => `${type}:issn:${value}`), ...(normalized ? [`${type}:title:${normalized}`] : [])];
}

function ingestStoreEntries(rawEntries: Record<string, Entry>) {
  for (const [key, entry] of Object.entries(rawEntries).slice(-MAX_ENTRIES)) {
    if (!key || !Number.isSafeInteger(entry?.updatedAt) || entry.updatedAt < 0 || !entry.values || typeof entry.values !== "object" || Array.isArray(entry.values))
      continue;
    const values: Entry["values"] = {};
    const provenance: RankingProvenance = {};
    for (const field of EASYSCHOLAR_FIELD_DEFINITIONS) {
      const value = entry.values[field.key];
      if (typeof value === "string" && value.trim()) {
        values[field.key] = value.trim();
        const evidence = readRankingEvidence(entry.provenance?.[field.key]);
        if (evidence)
          provenance[field.key] = evidence;
      }
    }
    // An explicit empty snapshot records a removal. Dropping it would let
    // an older alias restore the removed membership after a restart.
    if (Object.keys(values).length || Object.keys(entry.values).length === 0) {
      const issns = Array.isArray(entry.issns) ? [...new Set(entry.issns.filter(value => typeof value === "string" && /^\d{7}[\dX]$/.test(value)))] : undefined;
      const removed = Array.isArray(entry.removed) ? [...new Set(entry.removed.filter(field => MEMBERSHIP_FIELDS.has(field)))] : undefined;
      entries.set(key, { updatedAt: entry.updatedAt, values, ...Object.keys(provenance).length && { provenance }, ...issns && { issns }, ...removed?.length && { removed } });
    }
  }
}

async function load() {
  const currentPath = journalRankingIndexPath();
  if (loadedPath && currentPath !== loadedPath)
    resetJournalRankingIndex();
  loadedPath = currentPath;
  ready ||= (async () => {
    const token = generation;
    const primary = currentPath;
    if (!primary)
      return;
    const candidates: Array<{ path: string; kind: "primary" | "backup" }> = [
      { path: primary, kind: "primary" },
      { path: `${primary}.bak`, kind: "backup" },
    ];
    for (const candidate of candidates) {
      const outcome = await readJsonOutcome<Store>(candidate.path);
      if (token !== generation)
        return;
      if (outcome.status === "missing")
        continue;
      if (outcome.status === "io-error" || outcome.status === "oversized") {
        readOnly = true;
        logger.warn("Unable to load local journal rankings; preserving the file and using session-only updates", outcome.status === "io-error" ? outcome.error : outcome.bytes);
        void recordCacheAuditEvent({ category: "security", action: "readonly-protected", target: "journal-rankings", outcome: "blocked", actor: "system", noteCode: "io-error" });
        return;
      }
      if (outcome.status === "corrupt") {
        if (candidate.kind === "primary") {
          if (!await quarantineCorruptCacheFile(candidate.path)) {
            readOnly = true;
            return;
          }
          void recordCacheAuditEvent({ category: "recovery", action: "corrupt-quarantined", target: "journal-rankings", outcome: "warning", actor: "system", noteCode: "corrupt-json" });
        }
        continue;
      }
      const store = outcome.data;
      if (store?.version > 1) {
        readOnly = true;
        logger.warn("Journal ranking index uses a newer format; preserving the file without rewriting it");
        void recordCacheAuditEvent({ category: "security", action: "readonly-protected", target: "journal-rankings", outcome: "blocked", actor: "system", noteCode: "version-protected" });
        return;
      }
      if (store?.version !== 1 || !store.entries || typeof store.entries !== "object" || Array.isArray(store.entries)) {
        readOnly = true;
        logger.warn("Journal ranking index has an unrecognized structure; preserving the file without rewriting it");
        return;
      }
      ingestStoreEntries(store.entries);
      if (candidate.kind === "backup") {
        dirty = true;
        revision++;
        void recordCacheAuditEvent({ category: "recovery", action: "backup-restored", target: "journal-rankings", outcome: "warning", actor: "system", metrics: { entries: entries.size } });
      }
      return;
    }
  })();
  await ready;
}

function scheduleWrite() {
  if (readOnly)
    return;
  if (timer)
    clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    void flushJournalRankingIndex().catch(error => logger.error("Unable to save local journal rankings", error));
  }, 250);
}

export function getJournalRankingIndexRevision(): number {
  return revision;
}

export async function loadJournalRankingIndex() {
  await load();
}

function matchingSnapshot(item: Zotero.Item) {
  const itemKeys = keys(item);
  const issns = itemKeys.filter(key => key.includes(":issn:")).map(key => key.split(":issn:")[1]);
  const knownISSN = itemKeys.some(key => key.includes(":issn:") && entries.has(key));
  const candidates = new Set(itemKeys);
  const type = item.itemType === "conferencePaper" ? "conference" : "journal";
  let latest: Entry | undefined;
  for (const key of candidates) {
    const entry = entries.get(key);
    if (!entry)
      continue;
    const conflicting = issns.length && entry.issns?.length && !entry.issns.some(value => issns.includes(value));
    if (conflicting)
      continue;
    if (knownISSN && key.includes(":title:") && !entry.issns?.length)
      continue;
    for (const issn of entry.issns || [])
      candidates.add(`${type}:issn:${issn}`);
    if (!latest || entry.updatedAt > latest.updatedAt)
      latest = entry;
  }
  return { latest, itemKeys, issns };
}

export function readJournalRankingIndex(item: Zotero.Item, fallback?: ReadonlyMap<EasyScholarField, string>, sources?: Map<EasyScholarField, RankingEvidence>) {
  const { latest } = matchingSnapshot(item);
  const values = new Map([...fallback || [], ...Object.entries(latest?.values || {}) as [EasyScholarField, string][]]);
  for (const field of latest?.removed || [])
    values.delete(field);
  if (sources) {
    sources.clear();
    for (const field of values.keys()) {
      const evidence = latest?.provenance?.[field];
      sources.set(field, evidence ? { ...evidence } : { source: latest?.values[field] ? "local" : "extra" });
    }
  }
  return values;
}

async function saveJournalRankingIndexImpl(item: Zotero.Item, values: Partial<EasyScholarRank>, selected: ReadonlySet<EasyScholarField>, mode: "blank" | "all" = "all", evidence?: RankingProvenance) {
  await load();
  const { latest, itemKeys, issns } = matchingSnapshot(item);
  if (!itemKeys.length || !selected.size)
    return;
  const existing = new Map(Object.entries(latest?.values || {}) as [EasyScholarField, string][]);
  const next = new Map(existing);
  const removed = new Set(latest?.removed || []);
  const provenance = { ...latest?.provenance };
  let changed = false;
  for (const field of selected) {
    if (mode === "blank" && next.has(field))
      continue;
    const value = values[field];
    if (typeof value === "string" && value.trim()) {
      if (MEMBERSHIP_FIELDS.has(field) && /^(?:否|no|false|0)$/i.test(value.trim())) {
        changed = !removed.has(field) || changed;
        removed.add(field);
        delete provenance[field];
        changed = next.delete(field) || changed;
      }
      else {
        changed = removed.delete(field) || changed;
        const nextEvidence = readRankingEvidence(evidence?.[field]);
        if (nextEvidence && JSON.stringify(nextEvidence) !== JSON.stringify(provenance[field])) {
          provenance[field] = nextEvidence;
          changed = true;
        }
        if (next.get(field) !== value.trim()) {
          if (!nextEvidence)
            delete provenance[field];
          next.set(field, value.trim());
          changed = true;
        }
      }
    }
  }
  const identity = [...new Set([...latest?.issns || [], ...issns])];
  const type = item.itemType === "conferencePaper" ? "conference" : "journal";
  const safeKeys = itemKeys.filter((key) => {
    if (!key.includes(":title:") || !issns.length)
      return true;
    const existingTitle = entries.get(key);
    return !existingTitle?.issns?.length || existingTitle.issns.some(value => issns.includes(value));
  });
  const writeKeys = new Set([...safeKeys, ...identity.map(issn => `${type}:issn:${issn}`)]);
  const existingAliases = [...writeKeys].map(key => entries.get(key));
  const aliasChanged = existingAliases.some(entry => entry
    ? Object.keys(entry.values).length !== next.size || [...next].some(([field, value]) => entry.values[field] !== value)
    || entry.issns?.length !== identity.length || identity.some(value => !entry.issns?.includes(value))
    || (entry.removed?.length || 0) !== removed.size || [...removed].some(field => !entry.removed?.includes(field))
    : next.size > 0 || existingAliases.some(Boolean));
  if (!changed && !aliasChanged)
    return { sessionOnly: readOnly };
  dirty = true;
  revision++;
  const updatedAt = Math.max(Date.now(), ...existingAliases.map(entry => (entry?.updatedAt ?? -1) + 1));
  const snapshot: Entry = { updatedAt, values: Object.fromEntries(next) as Entry["values"], issns: identity, ...Object.keys(provenance).length && { provenance }, ...removed.size && { removed: [...removed] } };
  for (const key of writeKeys) {
    entries.delete(key);
    entries.set(key, snapshot);
  }
  while (entries.size > MAX_ENTRIES)
    entries.delete(entries.keys().next().value!);
  scheduleWrite();
  return { sessionOnly: readOnly };
}

export async function flushJournalRankingIndex() {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
  const path = journalRankingIndexPath();
  if (!path)
    return;
  if (readOnly || !dirty || queuedRevision === revision)
    return writes;
  const token = revision;
  queuedRevision = token;
  const data: Store = { version: 1, entries: Object.fromEntries(entries) };
  const write = writes.catch(() => {}).then(async () => {
    await IOUtils.makeDirectory?.(metaflowCacheDirectory(), { ignoreExisting: true, createAncestors: true });
    if (typeof IOUtils.copy === "function" && await IOUtils.exists?.(path) && Date.now() - lastBackupAt >= 600_000) {
      await IOUtils.copy(path, `${path}.bak`).catch(() => {});
      lastBackupAt = Date.now();
    }
    await IOUtils.writeJSON(path, data, { tmpPath: `${path}.tmp` });
    if (revision === token)
      dirty = false;
  }).catch((error) => {
    if (queuedRevision === token)
      queuedRevision = -1;
    throw error;
  });
  writes = write;
  await write;
}

export async function getJournalRankingIndexStatus() {
  await load();
  return {
    entries: entries.size,
    readOnly,
    path: journalRankingIndexPath(),
  };
}

export async function exportJournalRankingIndexJson(): Promise<string> {
  await load();
  return `${JSON.stringify({
    format: "metaflow-journal-rankings",
    version: 1,
    exportedAt: new Date().toISOString(),
    entries: Object.fromEntries(entries),
  }, null, 2)}\n`;
}

async function clearJournalRankingIndexImpl(): Promise<number> {
  await load();
  if (readOnly)
    throw new Error("A newer or protected journal ranking index format cannot be cleared by this version.");
  const removedCount = entries.size;
  generation++;
  entries.clear();
  dirty = true;
  revision++;
  await flushJournalRankingIndex();
  const path = journalRankingIndexPath();
  if (path)
    await IOUtils.writeJSON(`${path}.bak`, { version: 1, entries: {} }, { tmpPath: `${path}.bak.tmp` });
  return removedCount;
}

export function resetJournalRankingIndex() {
  generation++;
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
  entries.clear();
  ready = undefined;
  loadedPath = undefined;
  dirty = false;
  readOnly = false;
  queuedRevision = -1;
  revision++;
}

export const saveJournalRankingIndex = cacheMutation(saveJournalRankingIndexImpl);

export const clearJournalRankingIndex = cacheMutation(clearJournalRankingIndexImpl);
