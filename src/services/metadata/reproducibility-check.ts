import { parseResponseJSON, requestHTTP } from "../../utils/http";
import { md5Hex } from "../../utils/md5";
import { withThrottle } from "../../utils/throttle";
import { normalizeDOI } from "./tool-update-metadata/policy";

export type ReplicationStatus = "replicated" | "failed-to-replicate" | "mixed" | "original-study" | "unknown";

export interface ReproducibilityResult {
  doi: string;
  status: ReplicationStatus;
  replicationCount: number;
  summaryUrl?: string;
}

interface FloraOutcomeEntry {
  doi?: string;
  outcome?: string;
  url?: string;
}

interface FloraArticle {
  doi?: string;
  title?: string;
  url?: string;
  record?: {
    stats?: { n_replications?: number; n_originals?: number; n_reproductions?: number };
    replications?: FloraOutcomeEntry[];
    originals?: FloraOutcomeEntry[];
    reproductions?: FloraOutcomeEntry[];
  };
}

interface PrefixLookupResponse {
  results?: Record<string, FloraArticle[]>;
}

const FLORA_PREFIX_ENDPOINT = "https://rep-api.forrt.org/v1/prefix-lookup";
const PREFIX_BATCH_SIZE = 25;
const MEMORY_CACHE_LIMIT = 1024;
const memoryCache = new Map<string, ReproducibilityResult | null>();

export function clearReproducibilityCache() {
  memoryCache.clear();
}

export function doiMd5Prefix(doi: string): string {
  return md5Hex(doi.toLowerCase()).slice(0, 3);
}

function setMemoryCache(doi: string, result: ReproducibilityResult | null) {
  if (memoryCache.size >= MEMORY_CACHE_LIMIT)
    memoryCache.delete(memoryCache.keys().next().value!);
  memoryCache.set(doi, result);
}

function mapOutcomeString(raw: string): ReplicationStatus {
  const norm = raw.trim().toLowerCase();
  if (!norm)
    return "unknown";
  if (norm === "failed" || norm.includes("fail") || norm.includes("not replicated") || norm.includes("refut"))
    return "failed-to-replicate";
  if (norm === "mixed" || norm.includes("mix") || norm.includes("partial"))
    return "mixed";
  if (norm === "successful" || norm.includes("replicated") || norm.includes("success") || norm.includes("confirm"))
    return "replicated";
  if (norm.includes("original"))
    return "original-study";
  return "unknown";
}

function aggregateOutcomes(entries: FloraOutcomeEntry[]): ReplicationStatus {
  const statuses = entries
    .map(e => mapOutcomeString(String(e.outcome || "")))
    .filter(s => s !== "unknown");
  const unique = new Set(statuses);
  if (unique.size > 1 || unique.has("mixed"))
    return "mixed";
  if (unique.size === 1)
    return [...unique][0];
  return "unknown";
}

export function extractFloraArticleResult(article: FloraArticle, doi: string): ReproducibilityResult | null {
  const rec = article?.record;
  if (!rec)
    return null;

  const replications = Array.isArray(rec.replications) ? rec.replications : [];
  const reproductions = Array.isArray(rec.reproductions) ? rec.reproductions : [];
  const originals = Array.isArray(rec.originals) ? rec.originals : [];
  const stats = rec.stats;

  const nRep = stats?.n_replications ?? replications.length;
  const nRepro = stats?.n_reproductions ?? reproductions.length;
  const nOrig = stats?.n_originals ?? originals.length;

  const summaryUrl = article.url
    || replications.find(r => r.url)?.url
    || reproductions.find(r => r.url)?.url
    || originals.find(o => o.url)?.url;

  if (nRep > 0 || replications.length > 0) {
    return {
      doi,
      status: aggregateOutcomes(replications),
      replicationCount: nRep || replications.length,
      summaryUrl,
    };
  }
  if (nRepro > 0 || reproductions.length > 0) {
    return {
      doi,
      status: aggregateOutcomes(reproductions),
      replicationCount: nRepro || reproductions.length,
      summaryUrl,
    };
  }
  if (nOrig > 0 || originals.length > 0) {
    return {
      doi,
      status: "original-study",
      replicationCount: nOrig || originals.length,
      summaryUrl,
    };
  }
  return null;
}

const throttledFloraPOST = withThrottle(
  (prefixes: string[], signal?: AbortSignal) => requestHTTP(
    "POST",
    FLORA_PREFIX_ENDPOINT,
    {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes }),
      responseType: "json",
      timeout: 10_000,
      successCodes: false,
    },
    signal,
  ),
  500,
  (_prefixes, signal) => signal,
);

/** Batch-prefetches FORRT FLoRA replication records for all DOIs using 3-char MD5 prefixes. */
export async function prefetchReproducibilityStatuses(rawDois: string[], signal?: AbortSignal): Promise<void> {
  const byPrefix = new Map<string, string[]>();
  for (const raw of rawDois) {
    const doi = normalizeDOI(raw);
    if (!doi || memoryCache.has(doi))
      continue;
    const prefix = doiMd5Prefix(doi);
    const list = byPrefix.get(prefix) || [];
    if (!list.includes(doi)) {
      list.push(doi);
      byPrefix.set(prefix, list);
    }
  }

  const allPrefixes = [...byPrefix.keys()];
  for (let i = 0; i < allPrefixes.length; i += PREFIX_BATCH_SIZE) {
    signal?.throwIfAborted();
    const chunk = allPrefixes.slice(i, i + PREFIX_BATCH_SIZE);
    try {
      const response = await throttledFloraPOST(chunk, signal);
      const status = Number((response as { status?: number })?.status || 0);
      if (status < 200 || status >= 400)
        continue;
      const payload = parseResponseJSON<PrefixLookupResponse>(response);
      const results = payload?.results || {};
      for (const prefix of chunk) {
        const articles = Array.isArray(results[prefix]) ? results[prefix] : [];
        const articleMap = new Map<string, FloraArticle>();
        for (const article of articles) {
          const articleDoi = normalizeDOI(article.doi);
          if (articleDoi)
            articleMap.set(articleDoi, article);
        }
        for (const doi of byPrefix.get(prefix) || []) {
          const matched = articleMap.get(doi);
          setMemoryCache(doi, matched ? extractFloraArticleResult(matched, doi) : null);
        }
      }
    }
    catch {
      // Fail gracefully when offline or endpoint is unreachable.
    }
  }
}

export async function checkReproducibilityStatus(rawDoi: string, signal?: AbortSignal): Promise<ReproducibilityResult | null> {
  const doi = normalizeDOI(rawDoi);
  if (!doi)
    return null;

  if (!memoryCache.has(doi))
    await prefetchReproducibilityStatuses([doi], signal);

  return memoryCache.get(doi) ?? null;
}
