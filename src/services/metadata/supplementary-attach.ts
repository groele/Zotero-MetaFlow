import type { SupplementaryFileCandidate, SupplementaryFileFilter } from "./supplementary-patterns";
import { resolveZoteroHost } from "../../kernel/host-globals";
import { computeSha256Hex, disambiguateTitle, importLocalSupplementaryFile } from "./supplementary-local";
import { resolveDownloadName } from "./supplementary-mime";
import { guessMimeType, looksLikeHtmlErrorPage } from "./supplementary-patterns";
import {
  checkRemoteSizeLimit,
  downloadBytesWithSizeCap,
  MAX_SINGLE_FILE_BYTES,
  MAX_ZIP_ARCHIVE_BYTES,
  MAX_ZIP_TOTAL_EXTRACTED_BYTES,
  supplementaryFileLimitBytes,
} from "./supplementary-transfer";
import { downloadAndUnpackEuropePmcZip } from "./supplementary-zip";

export type { AttachmentHashAudit } from "./supplementary-local";
export { collectExistingAttachmentHashes, computeSha256Hex, disambiguateTitle, escapeHtml, importLocalSupplementaryFile, sanitizeProvenanceUrl } from "./supplementary-local";
export {
  checkRemoteSizeLimit,
  downloadBytesWithSizeCap,
  MAX_SINGLE_FILE_BYTES,
  MAX_ZIP_ARCHIVE_BYTES,
  MAX_ZIP_TOTAL_EXTRACTED_BYTES,
};

export interface VerifiedAttachRequest {
  url: string;
  filename: string;
  title: string;
  source?: string;
  contentType?: string;
  referrer?: string;
  tag?: string;
  maxBytes?: number;
  filter?: SupplementaryFileFilter;
  alternateUrl?: string;
  existingTitles?: Set<string>;
  existingHashes?: Set<string>;
  existingSourceUrls?: Set<string>;
}

export interface SupplementaryAttachOptions {
  observe?: (file: SupplementaryObservation) => void;
  filter?: SupplementaryFileFilter;
  maxFiles?: number;
  maxBytes?: number;
  existingTitles?: Set<string>;
  existingHashes?: Set<string>;
  existingSourceUrls?: Set<string>;
}

export interface SupplementaryObservation {
  name: string;
  state: "attached" | "existing" | "failed" | "oversized" | "pending";
  digest?: string;
  etag?: string;
  bytes?: number;
}

export type SupplementaryAttachOutcome
  = | { ok: true; filtered?: boolean; via?: string; attachedCount: number; skippedCount: number; truncatedCount?: number; oversizedSkippedCount?: number; partialError?: string; cancelled?: boolean }
    | { ok: false; reason: string; cancelled?: boolean };

export async function downloadAndAttachVerifiedFile(
  item: Zotero.Item,
  req: VerifiedAttachRequest,
  signal?: AbortSignal,
): Promise<{ ok: true; filtered?: boolean; via?: string; attachment?: any; skipped?: boolean; sha256?: string; file?: SupplementaryObservation } | { ok: false; reason: string; cancelled?: boolean }> {
  const zotero = resolveZoteroHost();
  const io = (globalThis as any).IOUtils;
  const pathUtils = (globalThis as any).PathUtils;
  const maxBytes = req.maxBytes ?? MAX_SINGLE_FILE_BYTES;

  if (typeof zotero?.Attachments?.importFromFile !== "function" || typeof zotero?.getTempDirectory !== "function" || typeof io?.write !== "function")
    return { ok: false, reason: "Verified local attachment importer unavailable" };

  let tmpFile = "";
  try {
    const headers: Record<string, string> = {};
    if (req.referrer)
      headers.Referer = req.referrer;

    const fileID = /^https:\/\/(?:ndownloader\.figshare\.com\/files|(?:acs\.)?figshare\.com\/ndownloader\/files)\/(\d+)\/?$/i.exec(req.url)?.[1];
    let url = req.url;
    let source = req.source;
    const checkType = req.filter === "pdf-only" && req.filename.endsWith(".pending");
    let dl = await downloadBytesWithSizeCap(url, maxBytes, headers, signal, false, undefined, checkType);
    if (!dl.ok && dl.filtered)
      return { ok: true, filtered: true };
    const fallback = req.alternateUrl || (fileID ? `https://api.figshare.com/v2/file/download/${fileID}` : "");
    const retry = dl.ok ? looksLikeHtmlErrorPage(dl.bytes, dl.contentType, req.filename) : !/limit|size|cancel/i.test(dl.reason);
    if (fallback && retry && !signal?.aborted) {
      url = fallback;
      source = req.alternateUrl ? "pmc-open" : source;
      dl = await downloadBytesWithSizeCap(url, maxBytes, {}, signal, false, undefined, checkType);
      if (!dl.ok && dl.filtered)
        return { ok: true, filtered: true };
    }
    if (!dl.ok)
      return dl;
    const filename = resolveDownloadName(req.filename, dl.disposition || "", dl.contentType, dl.bytes);
    if (!filename || looksLikeHtmlErrorPage(dl.bytes, dl.contentType, filename))
      return { ok: false, reason: "Publisher returned invalid/HTML payload instead of file" };
    if (req.filter === "pdf-only" && !/\.pdf$/i.test(filename))
      return { ok: true, filtered: true };

    const sha256 = await computeSha256Hex(dl.bytes);
    if (signal?.aborted)
      return { ok: false, reason: "Cancelled", cancelled: true };
    const file = { name: filename, digest: sha256, bytes: dl.bytes.byteLength, etag: url === req.url ? dl.etag : undefined };
    if (sha256 && req.existingHashes?.has(sha256))
      return { ok: true, skipped: true, sha256, file: { ...file, state: "existing" } };

    const mimeType = dl.contentType && !/^(?:application|binary)\/octet-stream$/i.test(dl.contentType)
      ? dl.contentType
      : guessMimeType(filename);
    const tmpDir = zotero.getTempDirectory().path;
    const safeName = `${Date.now()}_${filename.replace(/[<>:"/\\|?*]+/g, "_")}`;
    tmpFile = pathUtils?.join ? pathUtils.join(tmpDir, safeName) : `${tmpDir}/${safeName}`;

    const title = req.title.endsWith(req.filename) ? req.title.slice(0, -req.filename.length) + filename : req.title;
    const finalTitle = disambiguateTitle(title, req.existingTitles);
    if (signal?.aborted)
      return { ok: false, reason: "Cancelled", cancelled: true };
    await io.write(tmpFile, dl.bytes);
    if (signal?.aborted)
      return { ok: false, reason: "Cancelled", cancelled: true };
    const attachment = await importLocalSupplementaryFile(zotero, item, tmpFile, finalTitle, mimeType, {
      tag: req.tag,
      source,
      url,
      sha256,
    });
    if (sha256)
      req.existingHashes?.add(sha256);
    req.existingTitles?.add(finalTitle.toLowerCase());
    return { ok: true, attachment, sha256, via: source, file: { ...file, state: "attached" } };
  }
  catch (error: any) {
    if (signal?.aborted)
      return { ok: false, reason: "Cancelled", cancelled: true };
    const status = Number(error?.status || error?.xmlhttp?.status || 0);
    return { ok: false, reason: status ? `HTTP ${status}` : (error instanceof Error ? error.message : String(error)) };
  }
  finally {
    if (tmpFile && io?.remove) {
      try {
        await io.remove(tmpFile, { ignoreAbsent: true });
      }
      catch {
        // Ignore temp cleanup failure
      }
    }
  }
}

export async function downloadAndAttachSupplementary(
  item: Zotero.Item,
  candidate: SupplementaryFileCandidate,
  title: string,
  signal?: AbortSignal,
  options: SupplementaryAttachOptions = {},
): Promise<SupplementaryAttachOutcome> {
  if (candidate.source === "europepmc" && /\.zip$/i.test(candidate.filename))
    return downloadAndUnpackEuropePmcZip(item, candidate, title, options, signal);
  const res = await downloadAndAttachVerifiedFile(item, {
    url: candidate.url,
    filename: candidate.filename,
    title,
    source: candidate.source,
    contentType: candidate.contentType,
    referrer: candidate.referrer,
    alternateUrl: candidate.alternateUrl,
    filter: options.filter,
    maxBytes: options.maxBytes ?? supplementaryFileLimitBytes(),
    tag: candidate.kind === "related-dataset" ? "related-dataset" : "supplementary",
    existingTitles: options.existingTitles,
    existingHashes: options.existingHashes,
    existingSourceUrls: options.existingSourceUrls,
  }, signal);
  if (!res.ok)
    return res;
  if (res.filtered)
    return { ok: true, filtered: true, attachedCount: 0, skippedCount: 0 };
  if (res.file)
    options.observe?.(res.file);
  if (res.via && res.via !== candidate.source)
    return { ok: true, via: res.via, attachedCount: 1, skippedCount: 0 };
  return { ok: true, attachedCount: res.skipped ? 0 : 1, skippedCount: res.skipped ? 1 : 0 };
}
