import { parseResponseJSON, requestServiceGET } from "../../utils/http";
import { withThrottle } from "../../utils/throttle";
import { normalizeDOI } from "./tool-update-metadata/policy";

export type ReplicationStatus = "replicated" | "failed-to-replicate" | "mixed" | "original-study" | "unknown";

export interface ReproducibilityResult {
  doi: string;
  status: ReplicationStatus;
  replicationCount: number;
  summaryUrl?: string;
}

const memoryCache = new Map<string, ReproducibilityResult | null>();
const MEMORY_CACHE_LIMIT = 512;

export function clearReproducibilityCache() {
  memoryCache.clear();
}

function mapStatusString(raw: string): ReplicationStatus {
  const norm = raw.trim().toLowerCase();
  if (!norm)
    return "unknown";
  if (norm.includes("fail") || norm.includes("not replicated") || norm.includes("null"))
    return "failed-to-replicate";
  if (norm.includes("mix") || norm.includes("partial"))
    return "mixed";
  if (norm.includes("replicated") || norm.includes("success") || norm.includes("confirm"))
    return "replicated";
  if (norm.includes("original"))
    return "original-study";
  return "unknown";
}

export function extractFloraStatus(payload: unknown, doi: string): ReproducibilityResult | null {
  if (!payload || typeof payload !== "object")
    return null;

  const record = payload as Record<string, unknown>;
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(record.replications)
      ? record.replications
      : Array.isArray(record.outcomes)
        ? record.outcomes
        : null;

  if (list) {
    if (!list.length)
      return null;
    const statuses = list
      .map(entry => (entry && typeof entry === "object" ? mapStatusString(String((entry as Record<string, unknown>).outcome || (entry as Record<string, unknown>).status || "")) : "unknown"))
      .filter(s => s !== "unknown");
    const unique = new Set(statuses);
    const status: ReplicationStatus = unique.size > 1
      ? "mixed"
      : unique.size === 1
        ? [...unique][0]
        : "replicated";
    const first = list[0] as Record<string, unknown>;
    const summaryUrl = typeof record.url === "string"
      ? record.url
      : typeof first?.url === "string"
        ? first.url
        : undefined;
    return { doi, status, replicationCount: list.length, summaryUrl };
  }

  const rawStatus = String(record.status || record.outcome || "").trim();
  const count = Number(record.replicationCount ?? record.count ?? (rawStatus ? 1 : 0));
  if (!rawStatus && !count)
    return null;

  return {
    doi,
    status: mapStatusString(rawStatus),
    replicationCount: Number.isFinite(count) && count > 0 ? count : 1,
    summaryUrl: typeof record.url === "string" ? record.url : undefined,
  };
}

const throttledFloraGET = withThrottle(
  (url: string, signal?: AbortSignal) => requestServiceGET("flora", url, { responseType: "json", timeout: 8000, successCodes: false }, signal),
  500,
  (_url, signal) => signal,
);

export async function checkReproducibilityStatus(rawDoi: string, signal?: AbortSignal): Promise<ReproducibilityResult | null> {
  const doi = normalizeDOI(rawDoi);
  if (!doi)
    return null;

  if (memoryCache.has(doi))
    return memoryCache.get(doi)!;

  try {
    const url = `https://forrt.org/flora-api/v1/replications?doi=${encodeURIComponent(doi)}`;
    const response = await throttledFloraGET(url, signal);
    const status = Number((response as { status?: number })?.status || 0);
    const result = status >= 200 && status < 400 ? extractFloraStatus(parseResponseJSON(response), doi) : null;
    if (memoryCache.size >= MEMORY_CACHE_LIMIT)
      memoryCache.delete(memoryCache.keys().next().value!);
    memoryCache.set(doi, result);
    return result;
  }
  catch {
    return null;
  }
}
