import type { StoredTimelineEntry } from "./store";

const fields = ["received", "accepted", "online", "published"] as const;
const statuses = new Set(["complete", "partial", "needs-review", "no-pdf", "no-readable-text",
  "encrypted-pdf", "ambiguous-main-pdf", "doi-mismatch", "unmatched", "read-error"]);

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function date(value: unknown): boolean {
  if (value === undefined || value === "")
    return true;
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value))
    return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

function event(value: unknown, kind: string): boolean {
  return object(value) && value.kind === kind && date(value.date)
    && ["pdf", "fulltext", "online", "manual"].includes(String(value.source))
    && ["snippet", "rawDate", "rawLabel"].every(k => value[k] === undefined || typeof value[k] === "string");
}

function valid(key: string, e: unknown): e is StoredTimelineEntry {
  if (!object(e) || !Number.isSafeInteger(e.libraryID) || Number(e.libraryID) < 1
    || typeof e.itemKey !== "string" || !/^[a-z0-9_-]+$/i.test(e.itemKey)
    || e.key !== key || key !== String(e.libraryID) + ":" + e.itemKey)
    return false;
  if (["doi", "journalTitle", "itemType"].some(k => e[k] !== undefined && typeof e[k] !== "string"))
    return false;
  const a = e.auto;
  if (a !== undefined && (!object(a) || a.libraryID !== e.libraryID || a.itemKey !== e.itemKey
    || !statuses.has(String(a.status)) || !Number.isFinite(a.extractedAt)
    || typeof a.parserVersion !== "string"
    || !Array.isArray(a.issues) || !a.issues.every(v => typeof v === "string")
    || !Array.isArray(a.revisions) || !a.revisions.every(v => event(v, "revision"))
    || fields.some(k => a[k] !== undefined && !event(a[k], k))))
    return false;
  const m = e.manual;
  return m === undefined || (object(m) && Number.isFinite(m.updatedAt)
    && fields.every(k => date(m[k]))
    && (m.revisions === undefined || (Array.isArray(m.revisions) && m.revisions.every(v => !!v && date(v)))));
}

export function decodeTimelineDocument(input: unknown): Map<string, StoredTimelineEntry> {
  if (!object(input) || (input.version ?? input.schemaVersion) !== 1
    || (input.schemaVersion !== undefined && input.schemaVersion !== 1) || !object(input.entries))
    throw new Error("Unsupported timeline cache");
  const entries = new Map<string, StoredTimelineEntry>();
  for (const [key, value] of Object.entries(input.entries)) {
    if (!valid(key, value))
      throw new Error("Invalid timeline record");
    entries.set(key, value);
  }
  return entries;
}

export async function fileStamp(path: string) {
  const io = (globalThis as any).IOUtils;
  if (!io.stat || !await io.exists(path)) return "";
  const stat = await io.stat(path);
  if (stat.type !== "regular") throw new Error("Unsafe timeline file");
  return stat.size + ":" + stat.lastModified;
}
