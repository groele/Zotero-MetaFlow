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

interface PersistedTimelineDocument {
  version?: 1;
  schemaVersion?: 1;
  entries: Record<string, StoredTimelineEntry>;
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

export async function loadTimelineStore(): Promise<void> {
  const filePath = resolveTimelineStorageFilePath();
  if (loadedFromDisk && loadedPath === filePath)
    return;
  if (loadedPath && loadedPath !== filePath)
    memoryEntries.clear();
  loadedFromDisk = true;
  loadedPath = filePath;
  const io = (globalThis as any).IOUtils;
  if (!filePath || !io?.exists)
    return;
  try {
    if (!(await io.exists(filePath)))
      return;
    const parsed = (typeof io.readJSON === "function"
      ? await io.readJSON(filePath)
      : JSON.parse(await io.readUTF8(filePath))) as PersistedTimelineDocument;
    if ((parsed?.version === 1 || parsed?.schemaVersion === 1) && parsed.entries && typeof parsed.entries === "object") {
      for (const [key, entry] of Object.entries(parsed.entries))
        memoryEntries.set(key, entry);
    }
  }
  catch {
    // Retain clean in-memory state if file is unreadable
  }
}

export async function flushTimelineStore(): Promise<void> {
  const filePath = resolveTimelineStorageFilePath();
  const io = (globalThis as any).IOUtils;
  if (!filePath || (!io?.writeJSON && !io?.writeUTF8))
    return;
  if (!dirty) {
    await writeQueue;
    return;
  }
  const payload: PersistedTimelineDocument = {
    version: 1,
    schemaVersion: 1,
    entries: Object.fromEntries(memoryEntries.entries()),
  };
  dirty = false;
  const nextWrite = writeQueue.catch(() => {}).then(async () => {
    const dir = metaflowCacheDirectory();
    if (dir && io?.makeDirectory)
      await ensureMetaFlowCacheDirectory(dir);
    if (typeof io.writeJSON === "function")
      await io.writeJSON(filePath, payload, { tmpPath: `${filePath}.tmp` });
    else
      await io.writeUTF8(filePath, JSON.stringify(payload, null, 2), { tmpPath: `${filePath}.tmp` });
  }).catch((error) => {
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
