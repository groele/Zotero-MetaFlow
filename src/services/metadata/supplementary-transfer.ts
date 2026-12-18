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
  const mainWin = typeof zotero?.getMainWindow === "function" ? zotero.getMainWindow() as any : undefined;
  const fetchFn = typeof (globalThis as any).fetch === "function"
    ? (globalThis as any).fetch.bind(globalThis)
    : (typeof mainWin?.fetch === "function" ? mainWin.fetch.bind(mainWin) : undefined);
  const AbortCtrl = (globalThis as any).AbortController ?? mainWin?.AbortController;
  const setTimer = typeof (globalThis as any).setTimeout === "function"
    ? (globalThis as any).setTimeout.bind(globalThis)
    : (typeof mainWin?.setTimeout === "function" ? mainWin.setTimeout.bind(mainWin) : undefined);
  const clearTimer = typeof (globalThis as any).clearTimeout === "function"
    ? (globalThis as any).clearTimeout.bind(globalThis)
    : (typeof mainWin?.clearTimeout === "function" ? mainWin.clearTimeout.bind(mainWin) : undefined);
  const nativeFile = /^https:\/\/api\.figshare\.com\/v2\/file\/download\/\d+$/.test(url) && !!headCheck.contentLength;
  const useStreamFetch = !nativeFile && Boolean(fetchFn) && (preferStreamingFetch || Boolean(mainWin));

  if (useStreamFetch && fetchFn) {
    const ctrl = typeof AbortCtrl === "function" ? new AbortCtrl() : undefined;
    let timedOut = false;
    const onAbort = () => ctrl?.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = timeoutMs > 0 && setTimer && ctrl
      ? setTimer(() => {
          timedOut = true;
          ctrl.abort();
        }, timeoutMs)
      : undefined;
    try {
      const resp = await fetchFn(url, { headers, signal: ctrl?.signal ?? signal, redirect: "follow" });
      if (!resp || resp.status < 200 || resp.status >= 400)
        return { ok: false, reason: `HTTP ${resp?.status || "error"}` };
      const contentType = String(resp.headers?.get?.("content-type") || "").split(";")[0].trim();
      const declaredLen = Number(resp.headers?.get?.("content-length") || 0);
      if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
        ctrl?.abort();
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
          if (ArrayBuffer.isView(value)) {
            total += value.byteLength;
            if (total > maxBytes) {
              ctrl?.abort();
              try {
                await reader.cancel();
              }
              catch {
                // Ignore reader cancel errors
              }
              return { ok: false, reason: `Download exceeded ${Math.round(maxBytes / (1024 * 1024))} MiB limit while streaming` };
            }
            chunks.push(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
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
    catch {
      if (timedOut)
        return { ok: false, reason: `Download timed out after ${Math.round(timeoutMs / 1000)}s` };
      if (signal?.aborted)
        return { ok: false, reason: "Cancelled", cancelled: true };
      // Fall through to Zotero.HTTP.request fallback so host proxy/cookies/mock transport still work.
    }
    finally {
      if (timer !== undefined && clearTimer)
        clearTimer(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  if (!headCheck.contentLength && HIGH_RISK_BLIND_EXT_RE.test(url))
    return { ok: false, reason: "Unable to verify remote archive size without streaming support" };

  try {
    const res = await requestGET(url, { responseType: "arraybuffer", timeout: timeoutMs, headers }, signal);
    const status = Number(res?.status || 0);
    const raw = res?.response as any;
    const bytes = raw instanceof Uint8Array
      ? raw
      : ArrayBuffer.isView(raw)
        ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
        : (raw && typeof raw === "object" && typeof raw.byteLength === "number" && typeof raw.slice === "function")
            ? new Uint8Array(raw)
            : null;
    if (status < 200 || status >= 400 || !bytes)
      return { ok: false, reason: `HTTP ${status || "error"}` };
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
