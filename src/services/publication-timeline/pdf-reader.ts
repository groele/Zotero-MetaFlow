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

  // 2. Fallback to Zotero Fulltext cache file (front 32KB + optional tail 12KB)
  try {
    const fulltext = resolveZoteroHost()?.Fulltext;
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
        const tailText = decoded.length > 28_000 ? decoded.slice(-12_000) : undefined;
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
