import type { SupplementaryFileCandidate, SupplementaryFileFilter } from "./supplementary-patterns";
import { resolveZoteroHost } from "../../kernel/host-globals";
import { guessMimeType, looksLikeHtmlErrorPage } from "./supplementary-patterns";
import {
  checkRemoteSizeLimit,
  downloadBytesWithSizeCap,
  MAX_SINGLE_FILE_BYTES,
  MAX_ZIP_ARCHIVE_BYTES,
  MAX_ZIP_TOTAL_EXTRACTED_BYTES,
  SUPPLEMENTARY_BROWSER_UA,
} from "./supplementary-transfer";
import { downloadAndUnpackEuropePmcZip } from "./supplementary-zip";

export {
  checkRemoteSizeLimit,
  downloadBytesWithSizeCap,
  MAX_SINGLE_FILE_BYTES,
  MAX_ZIP_ARCHIVE_BYTES,
  MAX_ZIP_TOTAL_EXTRACTED_BYTES,
  SUPPLEMENTARY_BROWSER_UA,
};

const SENSITIVE_QUERY_PARAM_RE = /^(?:token|access_token|auth|api_?key|key|sig|signature|session|ticket|expires|x-amz-.+|policy|credential)$/i;
const PROVENANCE_URL_RE = /URL:\s*(https?:\/\/[^\s<]+)/i;

export interface VerifiedAttachRequest {
  url: string;
  filename: string;
  title: string;
  source?: string;
  contentType?: string;
  referrer?: string;
  tag?: string;
  maxBytes?: number;
  existingTitles?: Set<string>;
  existingHashes?: Set<string>;
  existingSourceUrls?: Set<string>;
}

export interface SupplementaryAttachOptions {
  filter?: SupplementaryFileFilter;
  maxFiles?: number;
  existingTitles?: Set<string>;
  existingHashes?: Set<string>;
  existingSourceUrls?: Set<string>;
}

export interface AttachmentHashAudit {
  hashes: Set<string>;
  existingSourceUrls: Set<string>;
  skippedCount: number;
  subtleAvailable: boolean;
}

export type SupplementaryAttachOutcome
  = | { ok: true; attachedCount: number; skippedCount: number; truncatedCount?: number; oversizedSkippedCount?: number; partialError?: string; cancelled?: boolean }
    | { ok: false; reason: string; cancelled?: boolean };

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}

export function sanitizeProvenanceUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    for (const key of [...parsed.searchParams.keys()]) {
      if (SENSITIVE_QUERY_PARAM_RE.test(key))
        parsed.searchParams.delete(key);
    }
    parsed.hash = "";
    return parsed.toString();
  }
  catch {
    return rawUrl.split(/[?#]/)[0] || rawUrl;
  }
}

function resolveSubtleCrypto(): SubtleCrypto | undefined {
  const zotero = resolveZoteroHost();
  const win = typeof zotero?.getMainWindow === "function" ? zotero.getMainWindow() as any : undefined;
  return (globalThis as any).crypto?.subtle ?? win?.crypto?.subtle;
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string | undefined> {
  try {
    const subtle = resolveSubtleCrypto();
    if (typeof subtle?.digest !== "function")
      return undefined;
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const hashBuf = await subtle.digest("SHA-256", copy.buffer);
    return [...new Uint8Array(hashBuf)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  catch {
    return undefined;
  }
}

export async function collectExistingAttachmentHashes(item: Zotero.Item): Promise<AttachmentHashAudit> {
  const hashes = new Set<string>();
  const existingSourceUrls = new Set<string>();
  let skippedCount = 0;
  const subtleAvailable = typeof resolveSubtleCrypto()?.digest === "function";
  const zotero = resolveZoteroHost();
  const io = (globalThis as any).IOUtils;
  if (typeof zotero?.Items?.getAsync !== "function")
    return { hashes, existingSourceUrls, skippedCount, subtleAvailable };

  for (const attID of item.getAttachments?.() || []) {
    try {
      const att = await zotero.Items.getAsync(attID);
      if (!att || att.deleted || (att as any).inTrash)
        continue;
      const note = typeof att.getNote === "function" ? String(att.getNote() || "") : "";
      const urlMatch = note.match(PROVENANCE_URL_RE);
      if (urlMatch?.[1])
        existingSourceUrls.add(sanitizeProvenanceUrl(urlMatch[1]));

      if (!subtleAvailable || typeof io?.read !== "function" || typeof io?.stat !== "function" || typeof att.getFilePathAsync !== "function") {
        skippedCount++;
        continue;
      }
      const filePath = await att.getFilePathAsync();
      if (!filePath) {
        skippedCount++;
        continue;
      }
      const stat = await io.stat(filePath);
      if (!stat || stat.type !== "regular" || Number(stat.size || 0) <= 0 || Number(stat.size) > MAX_SINGLE_FILE_BYTES) {
        skippedCount++;
        continue;
      }
      const bytes: Uint8Array = await io.read(filePath);
      const hash = await computeSha256Hex(bytes);
      if (hash)
        hashes.add(hash);
      else
        skippedCount++;
    }
    catch {
      skippedCount++;
    }
  }
  return { hashes, existingSourceUrls, skippedCount, subtleAvailable };
}

export function disambiguateTitle(baseTitle: string, existingTitles?: Set<string>): string {
  if (!existingTitles || !existingTitles.has(baseTitle.toLowerCase()))
    return baseTitle;
  const dot = baseTitle.lastIndexOf(".");
  const stem = dot > 4 ? baseTitle.slice(0, dot) : baseTitle;
  const ext = dot > 4 ? baseTitle.slice(dot) : "";
  for (let i = 2; i <= 50; i++) {
    const candidate = `${stem} (${i})${ext}`;
    if (!existingTitles.has(candidate.toLowerCase()))
      return candidate;
  }
  return `${stem} (${Date.now()})${ext}`;
}

export async function importLocalSupplementaryFile(
  zotero: any,
  item: Zotero.Item,
  filePath: string,
  title: string,
  mimeType: string,
  meta: { tag?: string; source?: string; url?: string; sha256?: string },
) {
  const attachment = await zotero.Attachments.importFromFile({
    file: filePath,
    parentItemID: item.id,
    title,
    contentType: mimeType,
  });
  let dirty = false;
  if (meta.tag && typeof attachment?.addTag === "function") {
    attachment.addTag(meta.tag, 0);
    dirty = true;
  }
  if (typeof attachment?.setNote === "function" && (meta.source || meta.url || meta.sha256)) {
    const cleanUrl = meta.url ? sanitizeProvenanceUrl(meta.url) : "";
    const lines = [
      "Zotero MetaFlow Supplementary Provenance",
      meta.source ? `Source: ${escapeHtml(meta.source)}` : "",
      cleanUrl ? `URL: ${escapeHtml(cleanUrl)}` : "",
      meta.sha256 ? `SHA-256: ${escapeHtml(meta.sha256)}` : "",
      `Imported: ${escapeHtml(new Date().toISOString())}`,
    ].filter(Boolean);
    attachment.setNote(`<p>${lines.join("<br/>")}</p>`);
    dirty = true;
  }
  if (dirty && typeof attachment?.saveTx === "function") {
    try {
      await attachment.saveTx();
    }
    catch {
      // Non-fatal if metadata save fails
    }
  }
  return attachment;
}

export async function downloadAndAttachVerifiedFile(
  item: Zotero.Item,
  req: VerifiedAttachRequest,
  signal?: AbortSignal,
): Promise<{ ok: true; attachment?: any; skipped?: boolean; sha256?: string } | { ok: false; reason: string; cancelled?: boolean }> {
  const zotero = resolveZoteroHost();
  const io = (globalThis as any).IOUtils;
  const pathUtils = (globalThis as any).PathUtils;
  const maxBytes = req.maxBytes ?? MAX_SINGLE_FILE_BYTES;

  if (typeof zotero?.Attachments?.importFromFile !== "function" || typeof zotero?.getTempDirectory !== "function" || typeof io?.write !== "function")
    return { ok: false, reason: "Verified local attachment importer unavailable" };

  let tmpFile = "";
  try {
    const headers: Record<string, string> = { "User-Agent": SUPPLEMENTARY_BROWSER_UA };
    if (req.referrer)
      headers.Referer = req.referrer;

    const fileID = /^https:\/\/(?:ndownloader\.figshare\.com\/files|(?:acs\.)?figshare\.com\/ndownloader\/files)\/(\d+)\/?$/i.exec(req.url)?.[1];
    let dl = await downloadBytesWithSizeCap(req.url, maxBytes, headers, signal);
    if (fileID && !signal?.aborted && (!dl.ok || looksLikeHtmlErrorPage(dl.bytes, dl.contentType, req.filename))) {
      dl = await downloadBytesWithSizeCap(`https://api.figshare.com/v2/file/download/${fileID}`, maxBytes, {}, signal);
    }
    if (!dl.ok)
      return dl;
    if (looksLikeHtmlErrorPage(dl.bytes, dl.contentType, req.filename))
      return { ok: false, reason: "Publisher returned invalid/HTML payload instead of file" };

    const sha256 = await computeSha256Hex(dl.bytes);
    if (sha256 && req.existingHashes?.has(sha256))
      return { ok: true, skipped: true, sha256 };

    const mimeType = dl.contentType && dl.contentType !== "application/octet-stream"
      ? dl.contentType
      : req.contentType || guessMimeType(req.filename);
    const tmpDir = zotero.getTempDirectory().path;
    const safeName = `${Date.now()}_${req.filename.replace(/[<>:"/\\|?*]+/g, "_")}`;
    tmpFile = pathUtils?.join ? pathUtils.join(tmpDir, safeName) : `${tmpDir}/${safeName}`;

    const finalTitle = disambiguateTitle(req.title, req.existingTitles);
    await io.write(tmpFile, dl.bytes);
    const attachment = await importLocalSupplementaryFile(zotero, item, tmpFile, finalTitle, mimeType, {
      tag: req.tag,
      source: req.source,
      url: req.url,
      sha256,
    });
    if (sha256)
      req.existingHashes?.add(sha256);
    req.existingTitles?.add(finalTitle.toLowerCase());
    return { ok: true, attachment, sha256 };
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
    tag: candidate.kind === "related-dataset" ? "related-dataset" : "supplementary",
    existingTitles: options.existingTitles,
    existingHashes: options.existingHashes,
    existingSourceUrls: options.existingSourceUrls,
  }, signal);
  if (!res.ok)
    return res;
  return { ok: true, attachedCount: res.skipped ? 0 : 1, skippedCount: res.skipped ? 1 : 0 };
}
