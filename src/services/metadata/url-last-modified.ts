import { requestHEAD } from "../../utils/http";
import { abortableDelay } from "../../utils/rule-execution";
import { withThrottle } from "../../utils/throttle";

interface LastModifiedCacheEntry {
  value: string;
  expiresAt: number;
}

const lastModifiedCache = new Map<string, LastModifiedCacheEntry>();
const HEAD_CACHE_LIMIT = 512;
const POSITIVE_CACHE_TTL_MS = 60 * 60_000;
const NEGATIVE_CACHE_TTL_MS = 5 * 60_000;
const MAX_RETRIES = 2;
const BASE_BACKOFF_MS = 250;
const MAX_BACKOFF_MS = 2000;

export function clearLastModifiedCache() {
  lastModifiedCache.clear();
}

/** Parses an HTTP `Last-Modified` header into `YYYY-MM-DD` (UTC), returning `""` if invalid or out of range. */
export function parseHttpLastModifiedDate(headerValue: string | null | undefined): string {
  const raw = String(headerValue || "").trim();
  if (!raw)
    return "";
  const timestamp = Date.parse(raw);
  if (!Number.isFinite(timestamp))
    return "";
  const date = new Date(timestamp);
  const year = date.getUTCFullYear();
  const maxYear = new Date().getUTCFullYear() + 1;
  if (year < 1990 || year > maxYear)
    return "";
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const throttledHead = withThrottle(
  (url: string, signal?: AbortSignal) => requestHEAD(url, { timeout: 8000, successCodes: false }, signal),
  500,
  (_url, signal) => signal,
);

function getResponseHeader(response: unknown, name: string): string | null | undefined {
  const res = response as {
    getResponseHeader?: (headerName: string) => string | null;
    xmlhttp?: XMLHttpRequest;
  };
  return res?.getResponseHeader?.(name) ?? res?.xmlhttp?.getResponseHeader?.(name);
}

function parseRetryAfterMs(headerValue: string | null | undefined): number | undefined {
  const raw = String(headerValue || "").trim();
  if (!raw)
    return undefined;
  if (/^\d+$/.test(raw))
    return Number(raw) * 1000;
  const timestamp = Date.parse(raw);
  if (Number.isFinite(timestamp))
    return Math.max(0, timestamp - Date.now());
  return undefined;
}

function isTransientStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status < 600);
}

function writeCache(url: string, value: string, ttlMs: number) {
  if (lastModifiedCache.size >= HEAD_CACHE_LIMIT)
    lastModifiedCache.delete(lastModifiedCache.keys().next().value!);
  lastModifiedCache.set(url, { value, expiresAt: Date.now() + ttlMs });
}

export async function fetchUrlLastModifiedDate(rawUrl: string, signal?: AbortSignal): Promise<string> {
  let normalizedUrl: string;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      return "";
    normalizedUrl = parsed.href;
  }
  catch {
    return "";
  }

  const cached = lastModifiedCache.get(normalizedUrl);
  if (cached) {
    if (cached.expiresAt > Date.now()) {
      lastModifiedCache.delete(normalizedUrl);
      lastModifiedCache.set(normalizedUrl, cached);
      return cached.value;
    }
    lastModifiedCache.delete(normalizedUrl);
  }

  try {
    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted();
      const response = await throttledHead(normalizedUrl, signal);
      signal?.throwIfAborted();
      const status = Number((response as { status?: number })?.status || 0);

      if (isTransientStatus(status)) {
        const retryAfterMs = parseRetryAfterMs(getResponseHeader(response, "Retry-After"));
        if (attempt >= MAX_RETRIES || (retryAfterMs !== undefined && retryAfterMs > MAX_BACKOFF_MS)) {
          if (retryAfterMs && Number.isFinite(retryAfterMs))
            writeCache(normalizedUrl, "", Math.min(retryAfterMs, 86_400_000));
          return "";
        }
        const delayMs = retryAfterMs !== undefined
          ? Math.max(0, retryAfterMs)
          : Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * (2 ** attempt));
        await abortableDelay(delayMs, signal);
        continue;
      }

      if (status >= 200 && status < 400) {
        const formatted = parseHttpLastModifiedDate(getResponseHeader(response, "Last-Modified"));
        writeCache(normalizedUrl, formatted, formatted ? POSITIVE_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS);
        return formatted;
      }

      if (status >= 400 && status < 500) {
        writeCache(normalizedUrl, "", NEGATIVE_CACHE_TTL_MS);
      }

      return "";
    }
  }
  catch {
    signal?.throwIfAborted();
    return "";
  }
}
