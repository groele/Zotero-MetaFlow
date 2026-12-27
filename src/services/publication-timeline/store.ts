import type { ParsedTimelineResult, TimelineEventEvidence } from "./parser";
import type { ManualTimelineOverride, ResolvedTimelineView, StoredTimelineEntry, TimelineAutoRecord, TimelineRecordStatus } from "./timeline-types";
import {
  ensureMetaFlowCacheDirectory,
  metaflowCacheDirectory,
  PUBLICATION_TIMELINE_FILE,
} from "../storage/cache-paths";
import { computeTimelineMetrics } from "./parser";
import { mergeTimeline } from "./priority";
import { backupLegacyTimeline, decodeTimelineDocument, encodeTimelineDocument, fileStamp } from "./timeline-document";

export const TIMELINE_PARSER_VERSION = "2.3.0";
export type { ManualTimelineOverride, ResolvedTimelineView, StoredTimelineEntry, TimelineAutoRecord, TimelineRecordStatus } from "./timeline-types";

const memoryEntries = new Map<string, StoredTimelineEntry>();
let journalIndex: Map<string, StoredTimelineEntry[]> | undefined;
export const journalKey = (title?: string) => (title || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** Resolve only the current journal on pane navigation. Rebuild on the first read after edits. */
export function journalEntriesSync(libraryID: number, title: string): readonly StoredTimelineEntry[] {
  if (!journalIndex) {
    journalIndex = new Map();
    const names = new Map<string, string>();
    for (const entry of memoryEntries.values()) {
      if (!entry.journalTitle || (entry.itemType && entry.itemType !== "journalArticle"))
        continue;
      let canonical = names.get(entry.journalTitle);
      if (canonical === undefined) {
        canonical = journalKey(entry.journalTitle);
        names.set(entry.journalTitle, canonical);
      }
      const id = `${entry.libraryID}:${canonical}`;
      const rows = journalIndex.get(id);
      if (rows)
        rows.push(entry);
      else
        journalIndex.set(id, [entry]);
    }
  }
  return journalIndex.get(`${libraryID}:${journalKey(title)}`) ?? [];
}
let loadedFromDisk = false;
let loadedPath: string | null = null;
let dirty = false;
let writeQueue = Promise.resolve();
export function timelineRecordKey(libraryID: number, itemKey: string): string {
  return `${libraryID}:${itemKey}`;
}
export function resolveTimelineStorageFilePath(): string | null {
  try {
    const dir = metaflowCacheDirectory();
    const pathUtils = (globalThis as any).PathUtils;
    if (dir && pathUtils?.join)
      return pathUtils.join(dir, PUBLICATION_TIMELINE_FILE);
  }
  catch {
    // non-Zotero test environment
  }
  return null;
}
let loading: Promise<void> | undefined;
let readOnly = false;
let restoring = false;
let epoch = 0;
let stamp = "";
let legacy = false;
export function timelineReadOnly() {
  return readOnly;
}
function checkWritable() {
  if (restoring || readOnly || (loadedPath && loadedPath !== resolveTimelineStorageFilePath()))
    throw new Error("Timeline storage is protected");
}
export async function loadTimelineStore(): Promise<void> {
  const path = resolveTimelineStorageFilePath();
  if (loadedFromDisk && loadedPath === path)
    return loading;
  if (loadedPath && loadedPath !== path) {
    if (dirty)
      throw new Error("Unsaved timeline records");
    memoryEntries.clear();
    journalIndex = undefined;
  }
  loadedPath = path;
  loadedFromDisk = true;
  readOnly = false;
  stamp = "";
  legacy = false;
  const token = ++epoch;
  const io = (globalThis as any).IOUtils;
  loading = (async () => {
    if (!path || !await io.exists(path))
      return;
    const initial = await fileStamp(path);
    const parsed = io.readJSON ? await io.readJSON(path) : JSON.parse(await io.readUTF8(path));
    const records = decodeTimelineDocument(parsed);
    if (epoch !== token)
      return;
    stamp = initial;
    legacy = (parsed.version ?? parsed.schemaVersion) === 1;
    journalIndex = undefined;
    for (const [key, entry] of records) {
      const pending = memoryEntries.get(key);
      memoryEntries.set(key, pending
        ? { ...entry, ...pending, auto: pending.auto ?? entry.auto, manual: pending.manual ?? entry.manual, journalTitle: pending.journalTitle ?? entry.journalTitle, doi: pending.doi ?? entry.doi, itemType: pending.itemType ?? entry.itemType }
        : entry);
    }
  })().catch(() => {
    if (epoch === token)
      readOnly = true;
  });
  return loading;
}
export async function flushTimelineStore(): Promise<void> {
  const filePath = resolveTimelineStorageFilePath();
  const io = (globalThis as any).IOUtils;
  if (!filePath || (!io?.writeJSON && !io?.writeUTF8)) {
    if (dirty && filePath)
      throw new Error("Timeline storage unavailable");
    return;
  }
  if (!dirty) {
    await writeQueue;
    return;
  }
  await loadTimelineStore();
  checkWritable();
  if (filePath !== loadedPath)
    throw new Error("Timeline path changed");
  const token = epoch;
  const snapshot = encodeTimelineDocument(memoryEntries);
  dirty = false;
  const nextWrite = writeQueue.catch(() => {}).then(async () => {
    if (token !== epoch || filePath !== resolveTimelineStorageFilePath())
      throw new Error("Timeline context changed");
    const dir = metaflowCacheDirectory();
    if (dir && io?.makeDirectory)
      await ensureMetaFlowCacheDirectory(dir);
    const changed = stamp !== await fileStamp(filePath);
    if (token !== epoch || changed) {
      if (token === epoch)
        readOnly = true;
      throw new Error("Timeline file changed externally");
    }
    if (legacy) {
      await backupLegacyTimeline(filePath);
      if (token !== epoch || filePath !== resolveTimelineStorageFilePath() || stamp !== await fileStamp(filePath))
        throw new Error("Timeline changed during backup");
    }
    if (typeof io.writeJSON === "function")
      await io.writeJSON(filePath, JSON.parse(snapshot), { tmpPath: `${filePath}.tmp` });
    else
      await io.writeUTF8(filePath, snapshot, { tmpPath: `${filePath}.tmp` });
    const saved = await fileStamp(filePath);
    if (token === epoch) {
      stamp = saved;
      legacy = false;
    }
  }).catch((error) => {
    if (epoch === token)
      dirty = true;
    throw error;
  });
  writeQueue = nextWrite;
  await nextWrite;
}
export function getTimelineEntrySync(libraryID: number, itemKey: string): StoredTimelineEntry | undefined {
  return memoryEntries.get(timelineRecordKey(libraryID, itemKey));
}
export function getAllTimelineEntriesSync(): StoredTimelineEntry[] {
  return [...memoryEntries.values()];
}
export function saveAutoTimelineResult(input: {
  libraryID: number;
  itemKey: string;
  journalTitle?: string;
  publishing?: { issn?: string; publisher?: string };
  doi?: string;
  itemType?: string;
  attachmentKey?: string;
  fingerprint?: string;
  status: TimelineRecordStatus;
  parsed?: ParsedTimelineResult;
}): StoredTimelineEntry {
  checkWritable();
  const key = timelineRecordKey(input.libraryID, input.itemKey);
  const existing = memoryEntries.get(key);
  const auto: TimelineAutoRecord = {
    libraryID: input.libraryID,
    itemKey: input.itemKey,
    attachmentKey: input.attachmentKey,
    fingerprint: input.fingerprint,
    parserVersion: TIMELINE_PARSER_VERSION,
    status: input.status,
    extractedAt: Date.now(),
    received: input.parsed?.received,
    revisions: input.parsed?.revisions ?? [],
    accepted: input.parsed?.accepted,
    online: input.parsed?.online,
    published: input.parsed?.published,
    issues: input.parsed?.issues ?? [],
  };
  const next: StoredTimelineEntry = {
    key,
    libraryID: input.libraryID,
    itemKey: input.itemKey,
    publishing: input.publishing ?? (input.doi === existing?.doi && input.journalTitle === existing?.journalTitle ? existing?.publishing : undefined),
    journalTitle: input.journalTitle ?? existing?.journalTitle,
    doi: input.doi ?? existing?.doi,
    itemType: input.itemType ?? existing?.itemType,
    auto,
    // Always preserve manual confirmation layer
    manual: existing?.manual,
  };
  memoryEntries.set(key, next);
  journalIndex = undefined;
  dirty = true;
  return next;
}
export function setManualTimelineOverride(
  libraryID: number,
  itemKey: string,
  override: Omit<ManualTimelineOverride, "updatedAt" | "previousAutoSnapshot">,
): StoredTimelineEntry {
  checkWritable();
  const key = timelineRecordKey(libraryID, itemKey);
  const existing = memoryEntries.get(key);
  const manual: ManualTimelineOverride = {
    ...override,
    updatedAt: Date.now(),
    previousAutoSnapshot: {
      received: existing?.auto?.received?.date,
      accepted: existing?.auto?.accepted?.date,
      published: existing?.auto?.published?.date,
    },
  };
  const next: StoredTimelineEntry = {
    key,
    libraryID,
    itemKey,
    publishing: existing?.publishing,
    journalTitle: existing?.journalTitle,
    doi: existing?.doi,
    itemType: existing?.itemType,
    auto: existing?.auto,
    manual,
  };
  memoryEntries.set(key, next);
  journalIndex = undefined;
  dirty = true;
  return next;
}
export function undoManualTimelineOverride(libraryID: number, itemKey: string): StoredTimelineEntry | undefined {
  checkWritable();
  const key = timelineRecordKey(libraryID, itemKey);
  const existing = memoryEntries.get(key);
  if (!existing)
    return undefined;
  const next: StoredTimelineEntry = { ...existing, manual: undefined };
  memoryEntries.set(key, next);
  journalIndex = undefined;
  dirty = true;
  return next;
}
/** Clears cached automatic extractions while strictly preserving manual user confirmations. */
export function clearAutoTimelineCache(): { clearedAuto: number; preservedManual: number } {
  checkWritable();
  let clearedAuto = 0;
  let preservedManual = 0;
  for (const [key, entry] of [...memoryEntries.entries()]) {
    if (entry.auto)
      clearedAuto++;
    if (entry.manual) {
      preservedManual++;
      memoryEntries.set(key, { ...entry, auto: undefined });
    }
    else {
      memoryEntries.delete(key);
    }
  }
  if (clearedAuto > 0) {
    journalIndex = undefined;
    dirty = true;
  }
  return { clearedAuto, preservedManual };
}
/** The synchronous timeline editors must not race a confirmed on-disk replacement. */
export async function withTimelineRestore(replace: () => Promise<void>) {
  await loadTimelineStore();
  await flushTimelineStore();
  checkWritable();
  if (dirty)
    throw new Error("Pending timeline edits");
  restoring = true;
  try {
    await replace();
  }
  finally {
    resetTimelineMemoryForTests();
    await loadTimelineStore().finally(() => {
      restoring = false;
    });
  }
  checkWritable();
}
export function resetTimelineMemoryForTests(): void {
  epoch++;
  loading = undefined;
  readOnly = false;
  writeQueue = Promise.resolve();
  memoryEntries.clear();
  journalIndex = undefined;
  loadedFromDisk = false;
  loadedPath = null;
  dirty = false;
}
function manualEvidence(kind: TimelineEventEvidence["kind"], date: string): TimelineEventEvidence {
  return { kind, date, rawDate: date, rawLabel: "Manual", snippet: "", source: "manual" };
}
export function resolveTimelineView(entry: StoredTimelineEntry): ResolvedTimelineView {
  const m = entry.manual;
  const a = entry.auto;
  const resolved = !m && a && a.status !== "needs-review"
    ? a
    : mergeTimeline(undefined, {
        received: m?.received ? manualEvidence("received", m.received) : a?.received,
        revisions: m?.revisions ? m.revisions.map(d => manualEvidence("revision", d)) : a?.revisions,
        accepted: m?.accepted ? manualEvidence("accepted", m.accepted) : a?.accepted,
        online: m?.online ? manualEvidence("online", m.online) : a?.online,
        published: m?.published ? manualEvidence("published", m.published) : a?.published,
      });
  const { received, revisions, accepted, online, published } = resolved;
  const hasManualOverride = Boolean(m);
  const hasCandidateConflict = Boolean(
    m && a && (
      (m.received && a.received?.date && m.received !== a.received.date)
      || (m.accepted && a.accepted?.date && m.accepted !== a.accepted.date)
      || (m.published && a.published?.date && m.published !== a.published.date)
    ),
  );
  const metrics = resolved !== a && "metrics" in resolved ? resolved.metrics : computeTimelineMetrics(resolved);
  const effectiveStatus: TimelineRecordStatus = metrics.hasDateInversion || (!m && a?.status === "needs-review") ? "needs-review" : resolved.status;
  return {
    entry,
    effectiveStatus,
    received,
    revisions,
    accepted,
    online,
    published,
    hasManualOverride,
    hasCandidateConflict,
    metrics,
  };
}
