import { resolveZoteroHost } from "../../kernel/host-globals";

export type PdfReadOutcome
  = | { kind: "ok"; frontText: string; tailText?: string; pageVerified: boolean; source: "pdf" | "fulltext" }
    | { kind: "no-readable-text" }
    | { kind: "encrypted-pdf" }
    | { kind: "read-error"; reason: string };

export async function computeAttachmentFingerprint(attachment: Zotero.Item, filePath?: string | null): Promise<string> {
  const key = String(attachment.key || attachment.id);
  const modified = String((attachment as any).dateModified || "");
  try {
    const io = (globalThis as any).IOUtils;
    if (filePath && io?.stat) {
      const stat = await io.stat(filePath);
      if (stat)
        return `${key}:${stat.size ?? 0}:${stat.lastModified ?? modified}`;
    }
  }
  catch {
    // Fallback to key + modified timestamp
  }
  return `${key}:${modified}`;
}

const TAIL_BYTES = 120_000;

function resolveFulltextService() {
  const host = resolveZoteroHost() as any;
  return host?.Fulltext ?? host?.FullText;
}

async function readFulltextTail(attachment: Zotero.Item, signal?: AbortSignal): Promise<string | undefined> {
  try {
    const fulltext = resolveFulltextService();
    const io = (globalThis as any).IOUtils;
    if (typeof fulltext?.getItemCacheFile !== "function" || !io?.exists || !io?.read)
      return undefined;
    const cachePath = fulltext.getItemCacheFile(attachment)?.path;
    if (!cachePath || !(await io.exists(cachePath)))
      return undefined;
    const stat = typeof io.stat === "function" ? await io.stat(cachePath).catch(() => null) : null;
    const size = typeof stat?.size === "number" && stat.size > 0 ? stat.size : 0;
    const readOpts = size > TAIL_BYTES ? { offset: size - TAIL_BYTES, maxBytes: TAIL_BYTES } : { maxBytes: 256_000 };
    const bytes: Uint8Array = await io.read(cachePath, readOpts);
    if (signal?.aborted)
      return undefined;
    const decoded = new TextDecoder().decode(bytes);
    return decoded.length > TAIL_BYTES ? decoded.slice(-TAIL_BYTES) : decoded;
  }
  catch {
    return undefined;
  }
}

/** Reads the trailing text of a PDF on demand when front pages lack Received/Accepted dates (e.g. ACS back-matter). */
export async function readAttachmentTailText(
  attachment: Zotero.Item,
  signal?: AbortSignal,
): Promise<{ text: string; source: "pdf" | "fulltext" } | undefined> {
  if (signal?.aborted)
    return undefined;
  const cachedTail = await readFulltextTail(attachment, signal);
  if (cachedTail && cachedTail.trim().length >= 30)
    return { text: cachedTail, source: "fulltext" };
  try {
    const worker = resolveZoteroHost()?.PDFWorker;
    if (typeof worker?.getFullText === "function") {
      const result = await worker.getFullText(attachment.id);
      if (signal?.aborted)
        return undefined;
      const text = typeof result === "string"
        ? result
        : typeof result?.text === "string"
          ? result.text
          : "";
      if (text.trim().length >= 30)
        return { text: text.slice(-TAIL_BYTES), source: "pdf" };
    }
  }
  catch {
    // Ignore tail extraction errors; caller retains front-page evidence.
  }
  return undefined;
}

export async function readAttachmentTimelineText(
  attachment: Zotero.Item,
  signal?: AbortSignal,
): Promise<PdfReadOutcome> {
  if (signal?.aborted)
    return { kind: "read-error", reason: "cancelled" };

  // 1. Prefer Zotero PDFWorker first-2-pages extraction when available
  try {
    const worker = resolveZoteroHost()?.PDFWorker;
    if (typeof worker?.getFullText === "function") {
      const result = await worker.getFullText(attachment.id, 2);
      if (signal?.aborted)
        return { kind: "read-error", reason: "cancelled" };
      const text = typeof result === "string"
        ? result
        : typeof result?.text === "string"
          ? result.text
          : "";
      if (text.trim().length >= 30) {
        return {
          kind: "ok",
          frontText: text.slice(0, 32_000),
          pageVerified: true,
          source: "pdf",
        };
      }
    }
  }
  catch (error) {
    const msg = String(error || "");
    if (/password|encrypt/i.test(msg))
      return { kind: "encrypted-pdf" };
  }

  // 2. Fallback to Zotero Fulltext cache file (front 28KB + true tail 120KB)
  try {
    const fulltext = resolveFulltextService();
    const io = (globalThis as any).IOUtils;
    if (typeof fulltext?.getItemCacheFile === "function" && io?.exists && io?.read) {
      const cacheFile = fulltext.getItemCacheFile(attachment);
      const cachePath = cacheFile?.path;
      if (cachePath && await io.exists(cachePath)) {
        const bytes: Uint8Array = await io.read(cachePath, { maxBytes: 48_000 });
        if (signal?.aborted)
          return { kind: "read-error", reason: "cancelled" };
        const decoded = new TextDecoder().decode(bytes);
        if (decoded.trim().length < 30)
          return { kind: "no-readable-text" };
        const frontText = decoded.slice(0, 28_000);
        const tailText = await readFulltextTail(attachment, signal)
          ?? (decoded.length > 28_000 ? decoded.slice(-12_000) : undefined);
        return {
          kind: "ok",
          frontText,
          tailText,
          pageVerified: false,
          source: "fulltext",
        };
      }
    }
  }
  catch (error) {
    return { kind: "read-error", reason: error instanceof Error ? error.message : String(error) };
  }

  return { kind: "no-readable-text" };
}
