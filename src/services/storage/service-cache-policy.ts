import { readIntPref } from "../preferences/prefs";

export const SERVICE_CACHE_TTL = 90 * 24 * 60 * 60_000;
export const SERVICE_CACHE_LIMIT = 10_000;
export const SERVICE_CACHE_MEMORY_LIMIT = 2048;
export const SERVICE_CACHE_BYTES = 64 * 1024 * 1024;
export const SERVICE_CACHE_ENTRY_BYTES = 512 * 1024;
export const PUBLIC_CACHE_TTL = 5 * 60_000;
export const PUBLIC_CACHE_LIMIT = 128;
export const PUBLIC_CACHE_BYTES = 4 * 1024 * 1024;
export const SERVICE_MEMORY_BYTES = 64 * 1024 * 1024;

export function easyScholarCacheDays(): number {
  return readIntPref("cache.easyScholarDays", 90, 1, 3650);
}

export function semanticScholarCacheDays(): number {
  return readIntPref("cache.semanticScholarDays", 90, 1, 3650);
}

export function serviceCacheMaxMiB(): number {
  return readIntPref("cache.maxMiB", 64, 1, 512);
}

export function serviceCacheLimit(): number {
  return readIntPref("cache.maxEntries", SERVICE_CACHE_LIMIT, 64, 100_000);
}

export function serviceCacheBytes(): number {
  return serviceCacheMaxMiB() * 1024 * 1024;
}

export const SERVICE_NAMESPACES = [
  "easyscholar",
  "semantic-scholar",
  "crossref",
  "openalex",
  "datacite",
  "europepmc",
  "flora",
] as const;

export type ServiceNamespace = (typeof SERVICE_NAMESPACES)[number];
export interface ServiceNamespaceStats { entries: number; bytes: number }
export const SERVICE_CACHE_KEY_RE = /^(?:easyscholar|semantic-scholar|crossref|openalex|datacite|europepmc|flora):[a-f0-9]{32}$/;

export function createEmptyNamespaceStats(): Record<ServiceNamespace, ServiceNamespaceStats> {
  const stats = {} as Record<ServiceNamespace, ServiceNamespaceStats>;
  for (const ns of SERVICE_NAMESPACES)
    stats[ns] = { entries: 0, bytes: 0 };
  return stats;
}

export function serviceCacheTTL(namespace: string): number {
  return namespace === "easyscholar"
    || namespace === "crossref"
    || namespace === "openalex"
    || namespace === "datacite"
    || namespace === "europepmc"
    || namespace === "flora"
    ? easyScholarCacheDays() * 24 * 60 * 60_000
    : namespace === "semantic-scholar"
      ? semanticScholarCacheDays() * 24 * 60 * 60_000
      : PUBLIC_CACHE_TTL;
}

export function publicationCacheName(title: string): string {
  return title.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}
