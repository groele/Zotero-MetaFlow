import { requestHEAD } from "../../utils/http";
import { withThrottle } from "../../utils/throttle";

const lastModifiedCache = new Map<string, string>();
const HEAD_CACHE_LIMIT = 512;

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

  if (lastModifiedCache.has(normalizedUrl))
    return lastModifiedCache.get(normalizedUrl)!;

  try {
    const response = await throttledHead(normalizedUrl, signal);
    const status = Number((response as { status?: number })?.status || 0);
    let formatted = "";
    if (status >= 200 && status < 400) {
      const header = (response as { getResponseHeader?: (name: string) => string | null })?.getResponseHeader?.("Last-Modified")
        ?? (response as { xmlhttp?: XMLHttpRequest })?.xmlhttp?.getResponseHeader?.("Last-Modified");
      formatted = parseHttpLastModifiedDate(header);
    }
    if (lastModifiedCache.size >= HEAD_CACHE_LIMIT)
      lastModifiedCache.delete(lastModifiedCache.keys().next().value!);
    lastModifiedCache.set(normalizedUrl, formatted);
    return formatted;
  }
  catch {
    signal?.throwIfAborted();
    return "";
  }
}
