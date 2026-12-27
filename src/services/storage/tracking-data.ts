export const TRACKING_FILE = "publication-tracking.json";
export const TRACKING_BYTES = 16 * 1024 * 1024;
export const protectedFields = ["title", "creators", "date"] as const;
export type ProtectedField = typeof protectedFields[number];
export type TrackStatus = "waiting" | "current" | "conflict" | "failed" | "version" | "unidentified";
export interface TrackEntry {
  key: string;
  watched?: boolean;
  locks?: ProtectedField[];
  checked?: number;
  retryAt?: number;
  doi?: string;
  stamp?: string;
  online?: string;
  printed?: string;
  publishedDOI?: string;
  status?: TrackStatus;
  notices?: string[];
  changes?: string[];
  sources?: string[];
  missing?: string[];
  suppressed?: string[];
}

const keys = new Set("key watched locks checked retryAt doi stamp online printed publishedDOI status notices changes sources missing suppressed".split(" "));
const states = new Set(["waiting", "current", "conflict", "failed", "version", "unidentified"]);
function text(v: unknown): v is string {
  return typeof v === "string" && v.length <= 512 && !/\p{Cc}/u.test(v);
}

export function decodeTracking(raw: unknown): Map<string, TrackEntry> {
  const doc = raw as { version: number; entries: TrackEntry[] };
  if (doc?.version !== 1 || !Array.isArray(doc.entries) || doc.entries.length > 60000 || Object.keys(doc).some(k => k !== "version" && k !== "entries"))
    throw new Error("Invalid tracking document");
  const rows = new Map<string, TrackEntry>();
  for (const entry of doc.entries) {
    if (!text(entry?.key) || !/^(?:collection:)?[1-9]\d{0,12}:[A-Z0-9]{8}$/.test(entry.key) || rows.has(entry.key)
      || Object.keys(entry).some(key => !keys.has(key))
      || (entry.watched !== undefined && typeof entry.watched !== "boolean")
      || (entry.status !== undefined && !states.has(entry.status))
      || [entry.checked, entry.retryAt].some(n => n !== undefined && (!Number.isSafeInteger(n) || n < 0))
      || [entry.doi, entry.stamp, entry.online, entry.printed, entry.publishedDOI].some(v => v !== undefined && !text(v))
      || [entry.locks, entry.notices, entry.sources, entry.changes, entry.missing, entry.suppressed].some(v => v !== undefined && (!Array.isArray(v) || v.length > 32 || !v.every(text)))
      || entry.locks?.some(k => !protectedFields.includes(k))) {
      throw new Error("Invalid tracking row");
    }
    rows.set(entry.key, entry);
  }
  return rows;
}

let records = new Map<string, TrackEntry>();
let blocked = false;
let revision = 0;
let generation = 0;

/** Reloads change ownership. Ordinary edits do not invalidate unrelated checks. */
export function trackingGeneration() {
  return generation;
}

export function beginTrackingLoad() {
  blocked = true;
  revision++;
  return ++generation;
}

export function trackKey(item: Pick<Zotero.Item, "libraryID" | "key">) {
  return item?.libraryID && item.key ? `${item.libraryID}:${item.key}` : "";
}
export function trackingEntries(): ReadonlyMap<string, TrackEntry> {
  return records;
}
export function trackingBlocked() {
  return blocked;
}
export function trackingRevision() {
  return revision;
}
export function replaceTracking(rows: Map<string, TrackEntry>, unavailable = false) {
  records = rows;
  blocked = unavailable;
  revision++;
}
