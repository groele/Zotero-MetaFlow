import { resolveZoteroHost } from "../kernel/host-globals";

export const API_CACHE_FILE = "api-cache.json";
export const OPERATION_HISTORY_FILE = "operation-history.json";
export const JOURNAL_RANKINGS_FILE = "journal-rankings.json";
export const LEGACY_JOURNAL_RANKINGS_FILE = "metaflow-journal-rankings-v1.json";
export const CACHE_AUDIT_FILE = "cache-audit.json";

const CUSTOM_DIR_PREF = "extensions.zotero.metaref.cache.customDirectory";

export type CacheDirectoryValidationResult
  = | { ok: true; path: string }
    | { ok: false; reason: "empty" | "invalid-path" | "data-root" | "attachment-storage" };

export function normalizeComparablePath(target: string): string {
  const unified = target.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  if (!unified)
    return "";
  return /^[a-z]:\//i.test(unified) || /^[a-z]:$/i.test(unified)
    ? unified.toLowerCase()
    : unified;
}

export function defaultMetaFlowCacheDirectory() {
  const host = resolveZoteroHost();
  if (typeof PathUtils === "undefined" || !host?.Profile?.dir)
    return "";
  return PathUtils.join(host.Profile.dir, "zotero-metaflow-cache");
}

export function customMetaFlowCacheDirectory(): string {
  try {
    const raw = resolveZoteroHost()?.Prefs?.get?.(CUSTOM_DIR_PREF, true);
    return typeof raw === "string" ? raw.trim() : "";
  }
  catch {
    return "";
  }
}

export function metaflowCacheDirectory() {
  return customMetaFlowCacheDirectory() || defaultMetaFlowCacheDirectory();
}

export function describeCacheLocationKind(dir = metaflowCacheDirectory()): "default" | "custom" {
  const custom = customMetaFlowCacheDirectory();
  if (!custom)
    return "default";
  return normalizeComparablePath(dir) === normalizeComparablePath(defaultMetaFlowCacheDirectory())
    ? "default"
    : "custom";
}

export function validateCustomCacheDirectory(candidate: string): CacheDirectoryValidationResult {
  const trimmed = typeof candidate === "string" ? candidate.trim() : "";
  if (!trimmed)
    return { ok: false, reason: "empty" };
  if (!/^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+|\/)/i.test(trimmed)
    || trimmed.split(/[\\/]+/).some(part => part === "." || part === "..")) {
    return { ok: false, reason: "invalid-path" };
  }
  if (/^[a-z]:/i.test(trimmed) && trimmed.slice(2).split(/[\\/]+/).some(part => /[~:]/.test(part) || /[. ]$/.test(part)))
    return { ok: false, reason: "invalid-path" };
  const normalized = normalizeComparablePath(trimmed);
  const dataDirRaw = String(resolveZoteroHost()?.DataDirectory?.dir || "").trim();
  const dataDir = normalizeComparablePath(dataDirRaw);
  if (dataDir) {
    if (normalized === dataDir)
      return { ok: false, reason: "data-root" };
    const storageDir = `${dataDir}/storage`;
    if (normalized === storageDir || normalized.startsWith(`${storageDir}/`))
      return { ok: false, reason: "attachment-storage" };
  }
  return { ok: true, path: trimmed };
}

export async function ensureMetaFlowCacheDirectory(directory = metaflowCacheDirectory()) {
  await IOUtils.makeDirectory(directory, { ignoreExisting: true, createAncestors: true });
}
