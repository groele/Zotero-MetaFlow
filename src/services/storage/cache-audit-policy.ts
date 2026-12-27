import { runtimeHistoryTTL } from "./runtime-data-policy";

const NOTE_CODES = new Set([
  "empty",
  "invalid-path",
  "data-root",
  "attachment-storage",
  "unsafe-path",
  "destination-conflict",
  "source-protected",
  "flush-failed",
  "io-error",
  "custom-dir",
  "default-dir",
  "clear-failed",
  "corrupt-json",
  "version-protected",
  "oversized",
  "quarantined",
  "unrecoverable",
  "invalid-schema",
  "cache.easyScholarDays",
  "cache.semanticScholarDays",
  "cache.historyDays",
  "cache.historyLimit",
  "cache.maxMiB",
  "cache.maxEntries",
]);

export const CACHE_AUDIT_LIMIT = 200;
export const CACHE_AUDIT_BYTES = 512 * 1024;

const CATEGORIES = new Set([
  "clear",
  "maintenance",
  "directory",
  "policy",
  "recovery",
  "security",
  "export",
] as const);

const ACTIONS = new Set([
  "clear-api-cache",
  "clear-easyscholar-cache",
  "clear-semanticscholar-cache",
  "clear-crossref-cache",
  "clear-openalex-cache",
  "clear-datacite-cache",
  "clear-europepmc-cache",
  "clear-flora-cache",
  "clear-memory-cache",
  "clear-journal-rankings",
  "clear-publication-timeline",
  "clear-operation-history",
  "clear-audit-log",
  "clear-all-caches",
  "clean-expired",
  "directory-changed",
  "directory-reset",
  "directory-rejected",
  "policy-updated",
  "backup-restored",
  "corrupt-quarantined",
  "legacy-migrated",
  "readonly-protected",
  "write-failed",
  "export-journal-rankings",
  "export-publication-timeline",
  "export-operation-history",
  "export-cache-audit",
] as const);

const TARGETS = new Set([
  "api-cache",
  "memory-cache",
  "journal-rankings",
  "publication-timeline",
  "publication-tracking",
  "operation-history",
  "cache-audit",
  "all",
  "directory",
  "policy",
] as const);

const OUTCOMES = new Set(["ok", "warning", "blocked", "failed"] as const);
const ACTORS = new Set(["user", "scheduled", "system"] as const);

export type CacheAuditCategory = typeof CATEGORIES extends Set<infer T> ? T : never;
export type CacheAuditAction = typeof ACTIONS extends Set<infer T> ? T : never;
export type CacheAuditTarget = typeof TARGETS extends Set<infer T> ? T : never;
export type CacheAuditOutcome = typeof OUTCOMES extends Set<infer T> ? T : never;
export type CacheAuditActor = typeof ACTORS extends Set<infer T> ? T : never;

export interface CacheAuditMetrics {
  entries?: number;
  bytes?: number;
  runs?: number;
  swept?: number;
}

export interface CacheAuditEvent {
  id: string;
  at: number;
  category: CacheAuditCategory;
  action: CacheAuditAction;
  target: CacheAuditTarget;
  outcome: CacheAuditOutcome;
  actor: CacheAuditActor;
  metrics?: CacheAuditMetrics;
  noteCode?: string;
}

export interface CacheAuditInput {
  id?: string;
  at?: number;
  category: CacheAuditCategory;
  action: CacheAuditAction;
  target: CacheAuditTarget;
  outcome: CacheAuditOutcome;
  actor: CacheAuditActor;
  metrics?: CacheAuditMetrics;
  noteCode?: string;
}

export interface CacheAuditStoreData {
  version: 1;
  updatedAt: number;
  events: CacheAuditEvent[];
}

function nonNegInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

/** Strict whitelist validator: never persist URLs, API keys, item titles, error stacks, or local paths. */
export function normalizeCacheAuditEvent(value: unknown): CacheAuditEvent | undefined {
  if (!value || typeof value !== "object")
    return undefined;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || !/^[a-z0-9-]{1,100}$/i.test(row.id))
    return undefined;
  if (typeof row.at !== "number" || !Number.isFinite(row.at) || row.at <= 0)
    return undefined;
  if (!CATEGORIES.has(row.category as CacheAuditCategory)
    || !ACTIONS.has(row.action as CacheAuditAction)
    || !TARGETS.has(row.target as CacheAuditTarget)
    || !OUTCOMES.has(row.outcome as CacheAuditOutcome)
    || !ACTORS.has(row.actor as CacheAuditActor)) {
    return undefined;
  }

  let metrics: CacheAuditMetrics | undefined;
  if (row.metrics && typeof row.metrics === "object") {
    const raw = row.metrics as Record<string, unknown>;
    const normalized: CacheAuditMetrics = {};
    for (const key of ["entries", "bytes", "runs", "swept"] as const) {
      const val = nonNegInt(raw[key]);
      if (val !== undefined)
        normalized[key] = val;
    }
    if (Object.keys(normalized).length > 0)
      metrics = normalized;
  }

  const noteCode = typeof row.noteCode === "string" && NOTE_CODES.has(row.noteCode)
    ? row.noteCode
    : undefined;

  return {
    id: row.id,
    at: Math.round(row.at),
    category: row.category as CacheAuditCategory,
    action: row.action as CacheAuditAction,
    target: row.target as CacheAuditTarget,
    outcome: row.outcome as CacheAuditOutcome,
    actor: row.actor as CacheAuditActor,
    ...(metrics ? { metrics } : {}),
    ...(noteCode ? { noteCode } : {}),
  };
}

export function boundCacheAuditEvents(values: unknown[], now = Date.now()): CacheAuditEvent[] {
  const ttl = runtimeHistoryTTL();
  const unique = new Map<string, CacheAuditEvent>();
  for (const value of values) {
    const row = normalizeCacheAuditEvent(value);
    if (row && row.at > now - ttl && row.at <= now + 300_000)
      unique.set(row.id, row);
  }
  const recent = [...unique.values()].sort((a, b) => a.at - b.at).slice(-CACHE_AUDIT_LIMIT);
  let bytes = 128;
  const kept: CacheAuditEvent[] = [];
  const encoder = new TextEncoder();
  for (const row of recent.reverse()) {
    bytes += encoder.encode(JSON.stringify(row)).byteLength + 1;
    if (bytes > CACHE_AUDIT_BYTES)
      break;
    kept.push(row);
  }
  return kept.reverse();
}
