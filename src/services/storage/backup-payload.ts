import { decodeTimelineDocument } from "../publication-timeline/timeline-document";
import { OPERATION_HISTORY_FILE, PUBLICATION_TIMELINE_FILE } from "./cache-paths";
import { normalizeRuntimeRun, RUNTIME_HISTORY_BYTES } from "./runtime-data-policy";

import { decodeTracking, TRACKING_BYTES, TRACKING_FILE } from "./tracking-data";

export const backupNames = [OPERATION_HISTORY_FILE, PUBLICATION_TIMELINE_FILE, TRACKING_FILE] as const;
export type BackupName = typeof backupNames[number];
export type BackupFiles = Record<string, string>;

export function payloadLimit(name: BackupName) {
  if (name === TRACKING_FILE)
    return TRACKING_BYTES;
  return name === OPERATION_HISTORY_FILE ? RUNTIME_HISTORY_BYTES * 2 : 32 * 1024 * 1024;
}

function requireValue(ok: unknown): asserts ok {
  if (!ok)
    throw new Error("Invalid MetaFlow snapshot content");
}

function fields(value: unknown, keys: string) {
  const allowed = new Set(keys.split(" "));
  requireValue(value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).every(key => allowed.has(key)));
}

function validateTimeline(raw: unknown) {
  fields(raw, "format version schemaVersion recordCount entries");
  const { format, recordCount } = raw as { format?: unknown; recordCount?: unknown };
  requireValue((format === undefined || format === "metaflow.publication-timeline")
    && (recordCount === undefined || Number.isSafeInteger(recordCount)));
  const records = decodeTimelineDocument(raw);
  for (const entry of records.values()) {
    fields(entry, "key libraryID itemKey journalTitle publishing doi itemType auto manual");
    if (entry.publishing)
      fields(entry.publishing, "issn publisher");
    const { manual, auto } = entry;
    if (manual) {
      fields(manual, "received revisions accepted online published updatedAt previousAutoSnapshot");
      if (manual.previousAutoSnapshot !== undefined) {
        fields(manual.previousAutoSnapshot, "received accepted published");
        requireValue(Object.values(manual.previousAutoSnapshot).every(date => typeof date === "string"));
      }
    }
    if (!auto)
      continue;
    fields(auto, "libraryID itemKey attachmentKey fingerprint parserVersion status extractedAt received revisions accepted online published issues");
    requireValue([auto.attachmentKey, auto.fingerprint].every(value => value === undefined || typeof value === "string"));
    for (const event of [auto.received, auto.accepted, auto.online, auto.published, ...auto.revisions]) {
      if (!event)
        continue;
      fields(event, "kind date rawDate rawLabel snippet pageNumber source conflictReason");
      requireValue(event.pageNumber === undefined || Number.isSafeInteger(event.pageNumber));
      requireValue(event.conflictReason === undefined || typeof event.conflictReason === "string");
    }
  }
}

function validateHistory(raw: Record<string, unknown>) {
  fields(raw, "version updatedAt runs");
  requireValue(raw.version === 1 && Number.isFinite(raw.updatedAt) && Array.isArray(raw.runs));
  const ids = new Set<string>();
  for (const row of raw.runs) {
    const normalized = normalizeRuntimeRun(row);
    requireValue(normalized && !ids.has(normalized.id));
    ids.add(normalized.id);
    // The writer persists normalized runs. Reject unrecognized fields even in nested records.
    requireValue(JSON.stringify(row, sorted) === JSON.stringify(normalized, sorted));
  }
}

function sorted(_key: string, value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
}

export function validateBackupPayload(files: BackupFiles): void {
  requireValue(Object.keys(files).length);
  for (const [key, text] of Object.entries(files)) {
    const name = backupNames.find(n => n === key);
    requireValue(name && typeof text === "string" && new TextEncoder().encode(text).byteLength <= payloadLimit(name));
    const raw = JSON.parse(text);
    if (name === TRACKING_FILE)
      decodeTracking(raw);
    else if (name === PUBLICATION_TIMELINE_FILE)
      validateTimeline(raw);
    else
      validateHistory(raw);
  }
}
