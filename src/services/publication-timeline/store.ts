import { decodeTimelineDocument, fileStamp } from "./timeline-document";
import type { ParsedTimelineResult, TimelineEventEvidence, TimelineMetrics } from "./parser";
import {
  ensureMetaFlowCacheDirectory,
  metaflowCacheDirectory,
  PUBLICATION_TIMELINE_FILE,
} from "../storage/cache-paths";
import { computeTimelineMetrics } from "./parser";

export const TIMELINE_PARSER_VERSION = "1.0.0";

export type TimelineRecordStatus
  = | "complete"
    | "partial"
    | "needs-review"
    | "no-pdf"
    | "no-readable-text"
    | "encrypted-pdf"
    | "ambiguous-main-pdf"
    | "doi-mismatch"
    | "unmatched"
    | "read-error";

export interface ManualTimelineOverride {
  received?: string;
  revisions?: string[];
  accepted?: string;
  online?: string;
  published?: string;
  updatedAt: number;
  previousAutoSnapshot?: {
    received?: string;
    accepted?: string;
    published?: string;
  };
}

export interface TimelineAutoRecord {
  libraryID: number;
  itemKey: string;
  attachmentKey?: string;
  fingerprint?: string;
  parserVersion: string;
  status: TimelineRecordStatus;
  extractedAt: number;
  received?: TimelineEventEvidence;
  revisions: TimelineEventEvidence[];
  accepted?: TimelineEventEvidence;
  online?: TimelineEventEvidence;
  published?: TimelineEventEvidence;
  issues: string[];
}

export interface StoredTimelineEntry {
  key: string;
  libraryID: number;
  itemKey: string;
  journalTitle?: string;
  doi?: string;
  itemType?: string;
  auto?: TimelineAutoRecord;
  manual?: ManualTimelineOverride;
}

export interface ResolvedTimelineView {
  entry: StoredTimelineEntry;
  effectiveStatus: TimelineRecordStatus;
  received?: TimelineEventEvidence;
  revisions: TimelineEventEvidence[];
  accepted?: TimelineEventEvidence;
  online?: TimelineEventEvidence;
  published?: TimelineEventEvidence;
  hasManualOverride: boolean;
  hasCandidateConflict: boolean;
  metrics: TimelineMetrics;
}

const memoryEntries = new Map<string, StoredTimelineEntry>();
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
let epoch = 0;
let stamp = "";
export function timelineReadOnly() { return readOnly; }

function checkWritable() {
  if (readOnly || (loadedPath && loadedPath !== resolveTimelineStorageFilePath()))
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
  }
  loadedPath = path;
  loadedFromDisk = true;
  readOnly = false;
  stamp = "";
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
    for (const [key, entry] of records) {
      const pending = memoryEntries.get(key);
      memoryEntries.set(key, pending ? { ...entry, ...pending, auto: pending.auto ?? entry.auto,
        manual: pending.manual ?? entry.manual, journalTitle: pending.journalTitle ?? entry.journalTitle,
        doi: pending.doi ?? entry.doi, itemType: pending.itemType ?? entry.itemType } : entry);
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
  const payload = {
    version: 1,
    schemaVersion: 1,
    entries: Object.fromEntries(memoryEntries.entries()),
  };
  const snapshot = JSON.stringify(payload);
  decodeTimelineDocument(JSON.parse(snapshot));
  dirty = false;
  const nextWrite = writeQueue.catch(() => {}).then(async () => {
    if (token !== epoch || filePath !== resolveTimelineStorageFilePath())
      throw new Error("Timeline context changed");
    const dir = metaflowCacheDirectory();
    if (dir && io?.makeDirectory)
      await ensureMetaFlowCacheDirectory(dir);
    const changed = stamp !== await fileStamp(filePath);
    if (token !== epoch || changed) {
      if (token === epoch) readOnly = true;
      throw new Error("Timeline file changed externally");
    }
    if (typeof io.writeJSON === "function")
      await io.writeJSON(filePath, JSON.parse(snapshot), { tmpPath: `${filePath}.tmp` });
    else
      await io.writeUTF8(filePath, snapshot, { tmpPath: `${filePath}.tmp` });
    const saved = await fileStamp(filePath);
    if (token === epoch) stamp = saved;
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
    journalTitle: input.journalTitle ?? existing?.journalTitle,
    doi: input.doi ?? existing?.doi,
    itemType: input.itemType ?? existing?.itemType,
    auto,
    // Always preserve manual confirmation layer
    manual: existing?.manual,
  };
  memoryEntries.set(key, next);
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
    journalTitle: existing?.journalTitle,
    doi: existing?.doi,
    itemType: existing?.itemType,
    auto: existing?.auto,
    manual,
  };
  memoryEntries.set(key, next);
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
  if (clearedAuto > 0)
    dirty = true;
  return { clearedAuto, preservedManual };
}
export function resetTimelineMemoryForTests(): void {
  epoch++;
  loading = undefined;
  readOnly = false;
  writeQueue = Promise.resolve();
  memoryEntries.clear();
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
  const received = m?.received ? manualEvidence("received", m.received) : a?.received;
  const revisions = m?.revisions
    ? m.revisions.map(d => manualEvidence("revision", d))
    : (a?.revisions ?? []);
  const accepted = m?.accepted ? manualEvidence("accepted", m.accepted) : a?.accepted;
  const online = m?.online ? manualEvidence("online", m.online) : a?.online;
  const published = m?.published ? manualEvidence("published", m.published) : a?.published;

  const hasManualOverride = Boolean(m);
  const hasCandidateConflict = Boolean(
    m && a && (
      (m.received && a.received?.date && m.received !== a.received.date)
      || (m.accepted && a.accepted?.date && m.accepted !== a.accepted.date)
      || (m.published && a.published?.date && m.published !== a.published.date)
    ),
  );

  const metrics = computeTimelineMetrics({ received, revisions, accepted, online, published });
  const effectiveStatus: TimelineRecordStatus = hasManualOverride && received?.date && accepted?.date && !metrics.hasDateInversion
    ? "complete"
    : (a?.status ?? (received?.date || accepted?.date ? "partial" : "unmatched"));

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
