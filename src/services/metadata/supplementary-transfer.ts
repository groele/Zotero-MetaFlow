import { resolveZoteroHost } from "../../kernel/host-globals";
import { runWithDeadline } from "../../utils/rule-execution";
import { requestGET, requestHEAD } from "../network/http";
import { readIntPref } from "../preferences/prefs";
import { resolveDownloadName } from "./supplementary-mime";

export function supplementaryFileLimitBytes(): number {
  return readIntPref("supplementary.download.maxFileMiB") * 1024 * 1024;
}

// The generic verified importer also handles published PDFs outside the SI workflow.
export const MAX_SINGLE_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_ZIP_ARCHIVE_BYTES = 80 * 1024 * 1024;
export const MAX_ZIP_TOTAL_EXTRACTED_BYTES = 120 * 1024 * 1024;

const HIGH_RISK_BLIND_EXT_RE = /\.(?:zip|tar|gz|mp4)(?:$|[?#])/i;

function knownNonPdf(disposition: string, contentType: string) {
  const name = resolveDownloadName("file.pending", disposition, contentType.split(";")[0].trim(), new Uint8Array());
  return Boolean(name && !/\.pdf$/i.test(name));
}

export async function checkRemoteSizeLimit(
  url: string,
  maxBytes: number,
  headers: Record<string, string>,
  signal?: AbortSignal,
  pdfOnly = false,
): Promise<{ oversized?: string; contentLength?: number; filtered?: boolean; etag?: string }> {
  try {
    const head = await requestHEAD(url, { timeout: 8_000, headers }, signal);
    if (!head || head.status < 200 || head.status >= 300)
      return {};
    if (pdfOnly && knownNonPdf(
      head.getResponseHeader?.("Content-Disposition") || "",
      head.getResponseHeader?.("Content-Type") || "",
    )) {
      return { filtered: true };
    }
    const len = Number(head.getResponseHeader?.("Content-Length") || 0);
    if (Number.isFinite(len) && len > 0) {
      if (len > maxBytes)
        return { oversized: tooLarge(len, maxBytes).reason, contentLength: len };
      const etag = String(head.getResponseHeader?.("ETag") || "");
      return { contentLength: len, ...(etag ? { etag } : {}) };
    }
  }
  catch {
    // HEAD may be unsupported; enforce cap via streaming reader or post-download check
  }
  return {};
}

type TransferResult = { ok: true; bytes: Uint8Array; contentType: string; disposition?: string; etag?: string } | { ok: false; reason: string; cancelled?: boolean; filtered?: boolean };

function tooLarge(size: number, limit: number) {
  return { ok: false as const, reason: `File size ${(size / (1024 * 1024)).toFixed(1)} MiB exceeds limit (${Math.round(limit / (1024 * 1024))} MiB)` };
}

async function readBoundedStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  length: number,
  maxBytes: number,
  signal: AbortSignal,
  progress: () => void,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; reason: string }> {
  // A trusted allocation bound still requires checking every received chunk.
  const buffer = Number.isSafeInteger(length) && length > 0 && length <= maxBytes ? new Uint8Array(length) : undefined;
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done)
        break;
      if (value.byteLength)
        progress();
      total += value.byteLength;
      if (total > maxBytes || (buffer && total > buffer.length)) {
        void reader.cancel().catch(() => {});
        return { ok: false, reason: total > maxBytes ? `Download exceeded ${Math.round(maxBytes / (1024 * 1024))} MiB limit while streaming` : "Download size does not match Content-Length" };
      }
      if (buffer)
        buffer.set(value, total - value.byteLength);
      else
        chunks.push(value);
    }
    if (buffer)
      return total === buffer.length ? { ok: true, bytes: buffer } : { ok: false, reason: "Incomplete download (Content-Length mismatch)" };
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, bytes };
  }
  finally {
    reader.releaseLock();
  }
}

export async function downloadBytesWithSizeCap(
  url: string,
  maxBytes: number,
  headers: Record<string, string>,
  signal?: AbortSignal,
  preferStreamingFetch = false,
  timeoutMs = 60_000,
  pdfOnly = false,
): Promise<TransferResult> {
  if (signal?.aborted)
    return { ok: false, reason: "Cancelled", cancelled: true };
  const headCheck = await checkRemoteSizeLimit(url, maxBytes, headers, signal, pdfOnly);
  if (headCheck.filtered)
    return { ok: false, filtered: true, reason: "Non-PDF" };
  if (headCheck.oversized)
    return { ok: false, reason: headCheck.oversized };
  if (signal?.aborted)
    return { ok: false, reason: "Cancelled", cancelled: true };

  const zotero = resolveZoteroHost();
  const mainWin = typeof zotero?.getMainWindow === "function" ? zotero.getMainWindow() as any : undefined;
  const fetchFn = typeof (globalThis as any).fetch === "function"
    ? (globalThis as any).fetch.bind(globalThis)
    : (typeof mainWin?.fetch === "function" ? mainWin.fetch.bind(mainWin) : undefined);
  const nativeFile = /^https:\/\/api\.figshare\.com\/v2\/file\/download\/\d+$/.test(url) && !!headCheck.contentLength;
  const useStreamFetch = !nativeFile && Boolean(fetchFn) && (preferStreamingFetch || Boolean(mainWin));

  if (useStreamFetch && fetchFn) {
    const timeoutMessage = `Download timed out (${Math.round(timeoutMs / 1000)}s idle or ${Math.round(timeoutMs * 4 / 1000)}s total)`;
    try {
      return await runWithDeadline<TransferResult>(async (streamSignal, progress) => {
        const resp = await fetchFn(url, { headers, signal: streamSignal, redirect: "follow" });
        if (!resp || resp.status < 200 || resp.status >= 300)
          return { ok: false, reason: `HTTP ${resp?.status || "error"}` };
        const contentType = String(resp.headers?.get?.("content-type") || "").split(";")[0].trim();
        const disposition = String(resp.headers?.get?.("content-disposition") || "");
        const etag = String(resp.headers?.get?.("etag") || "");
        if (pdfOnly && knownNonPdf(disposition, contentType))
          return { ok: false, filtered: true, reason: "Non-PDF" };
        const declaredLen = Number(resp.headers?.get?.("content-length") || 0);
        if (declaredLen > maxBytes)
          return tooLarge(declaredLen, maxBytes);
        if (resp.body?.getReader) {
          const encoding = resp.headers?.get?.("content-encoding");
          const length = !encoding || encoding === "identity" ? declaredLen : 0;
          const payload = await readBoundedStream(resp.body.getReader(), length, maxBytes, streamSignal, progress);
          return payload.ok ? { ...payload, contentType, disposition, etag } : payload;
        }
        const bytes = new Uint8Array(await resp.arrayBuffer());
        return bytes.byteLength > maxBytes ? tooLarge(bytes.byteLength, maxBytes) : { ok: true, bytes, contentType, disposition, etag };
      }, signal, timeoutMs, timeoutMessage, timeoutMs * 4);
    }
    catch (error) {
      if (signal?.aborted)
        return { ok: false, reason: "Cancelled", cancelled: true };
      if (error instanceof Error && error.message === timeoutMessage)
        return { ok: false, reason: timeoutMessage };
      // Preserve the host proxy and cookie fallback when fetch is unavailable.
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
    if (status < 200 || status >= 300 || !bytes)
      return { ok: false, reason: `HTTP ${status || "error"}` };
    if (bytes.byteLength > maxBytes)
      return tooLarge(bytes.byteLength, maxBytes);
    const contentType = String((res as any).getResponseHeader?.("Content-Type") || "").split(";")[0].trim();
    return { ok: true, bytes, contentType, disposition: (res as any).getResponseHeader?.("Content-Disposition") || "", etag: (res as any).getResponseHeader?.("ETag") || "" };
  }
  catch (error: any) {
    if (signal?.aborted)
      return { ok: false, reason: "Cancelled", cancelled: true };
    const status = Number(error?.status || error?.xmlhttp?.status || 0);
    return { ok: false, reason: status ? `HTTP ${status}` : (error instanceof Error ? error.message : String(error)) };
  }
}
