import { resolveZoteroHost } from "../../kernel/host-globals";
import { requestGET, requestHEAD } from "../network/http";

export const SUPPLEMENTARY_BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
export const MAX_SINGLE_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_ZIP_ARCHIVE_BYTES = 80 * 1024 * 1024;
export const MAX_ZIP_TOTAL_EXTRACTED_BYTES = 120 * 1024 * 1024;

const HIGH_RISK_BLIND_EXT_RE = /\.(?:zip|tar|gz|mp4)(?:$|[?#])/i;

export async function checkRemoteSizeLimit(
  url: string,
  maxBytes: number,
  headers: Record<string, string>,
  signal?: AbortSignal,
): Promise<{ oversized?: string; contentLength?: number }> {
  try {
    const head = await requestHEAD(url, { timeout: 8_000, headers }, signal);
    const len = Number((head as any)?.getResponseHeader?.("Content-Length") || 0);
    if (Number.isFinite(len) && len > 0) {
      if (len > maxBytes)
        return { oversized: `File size ${(len / (1024 * 1024)).toFixed(1)} MiB exceeds limit (${Math.round(maxBytes / (1024 * 1024))} MiB)`, contentLength: len };
      return { contentLength: len };
    }
  }
  catch {
    // HEAD may be unsupported; enforce cap via streaming reader or post-download check
  }
  return {};
}

export async function downloadBytesWithSizeCap(
  url: string,
  maxBytes: number,
  headers: Record<string, string>,
  signal?: AbortSignal,
  preferStreamingFetch = false,
  timeoutMs = 60_000,
): Promise<{ ok: true; bytes: Uint8Array; contentType: string } | { ok: false; reason: string; cancelled?: boolean }> {
  const headCheck = await checkRemoteSizeLimit(url, maxBytes, headers, signal);
  if (headCheck.oversized)
    return { ok: false, reason: headCheck.oversized };
  if (signal?.aborted)
    return { ok: false, reason: "Cancelled", cancelled: true };

  const zotero = resolveZoteroHost();
  const useStreamFetch = typeof (globalThis as any).fetch === "function"
    && (preferStreamingFetch || typeof zotero?.getMainWindow === "function");

  if (useStreamFetch) {
    const ctrl = new AbortController();
    let timedOut = false;
    const onAbort = () => ctrl.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          ctrl.abort();
        }, timeoutMs)
      : undefined;
    try {
      const resp = await (globalThis as any).fetch(url, { headers, signal: ctrl.signal, redirect: "follow" });
      if (!resp || resp.status < 200 || resp.status >= 400)
        return { ok: false, reason: `HTTP ${resp?.status || "error"}` };
      const contentType = String(resp.headers?.get?.("content-type") || "").split(";")[0].trim();
      const declaredLen = Number(resp.headers?.get?.("content-length") || 0);
      if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
        ctrl.abort();
        return { ok: false, reason: `File size ${(declaredLen / (1024 * 1024)).toFixed(1)} MiB exceeds limit (${Math.round(maxBytes / (1024 * 1024))} MiB)` };
      }
      if (resp.body?.getReader) {
        const reader = resp.body.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done)
            break;
          if (value instanceof Uint8Array) {
            total += value.byteLength;
            if (total > maxBytes) {
              ctrl.abort();
              try {
                await reader.cancel();
              }
              catch {
                // Ignore reader cancel errors
              }
              return { ok: false, reason: `Download exceeded ${Math.round(maxBytes / (1024 * 1024))} MiB limit while streaming` };
            }
            chunks.push(value);
          }
        }
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return { ok: true, bytes: merged, contentType };
      }
      const buf = await resp.arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (bytes.byteLength > maxBytes)
        return { ok: false, reason: `File size ${(bytes.byteLength / (1024 * 1024)).toFixed(1)} MiB exceeds limit (${Math.round(maxBytes / (1024 * 1024))} MiB)` };
      return { ok: true, bytes, contentType };
    }
    catch (error: any) {
      if (timedOut)
        return { ok: false, reason: `Download timed out after ${Math.round(timeoutMs / 1000)}s` };
      if (signal?.aborted)
        return { ok: false, reason: "Cancelled", cancelled: true };
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
    finally {
      if (timer !== undefined)
        clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  if (!headCheck.contentLength && HIGH_RISK_BLIND_EXT_RE.test(url))
    return { ok: false, reason: "Unable to verify remote archive size without streaming support" };

  try {
    const res = await requestGET(url, { responseType: "arraybuffer", timeout: timeoutMs, headers }, signal);
    const status = Number(res?.status || 0);
    if (status < 200 || status >= 400 || !(res?.response instanceof ArrayBuffer))
      return { ok: false, reason: `HTTP ${status || "error"}` };
    const bytes = new Uint8Array(res.response);
    if (bytes.byteLength > maxBytes)
      return { ok: false, reason: `File size ${(bytes.byteLength / (1024 * 1024)).toFixed(1)} MiB exceeds limit (${Math.round(maxBytes / (1024 * 1024))} MiB)` };
    const contentType = String((res as any).getResponseHeader?.("Content-Type") || "").split(";")[0].trim();
    return { ok: true, bytes, contentType };
  }
  catch (error: any) {
    if (signal?.aborted)
      return { ok: false, reason: "Cancelled", cancelled: true };
    const status = Number(error?.status || error?.xmlhttp?.status || 0);
    return { ok: false, reason: status ? `HTTP ${status}` : (error instanceof Error ? error.message : String(error)) };
  }
}
