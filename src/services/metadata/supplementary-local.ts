import { resolveZoteroHost } from "../../kernel/host-globals";
import { isWritableItem } from "../transactions/item-write-policy";
import { supplementaryFileLimitBytes } from "./supplementary-transfer";

const SENSITIVE_QUERY_PARAM_RE = /^(?:token|access_token|auth|api_?key|key|sig|signature|session|ticket|expires|x-amz-.+|policy|credential)$/i;
const PROVENANCE_URL_RE = /URL:\s*(https?:\/\/[^\s<]+)/i;

export interface AttachmentHashAudit {
  titles: Set<string>;
  hashes: Set<string>;
  existingSourceUrls: Set<string>;
  skippedCount: number;
  subtleAvailable: boolean;
}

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
    const payload = bytes.buffer instanceof ArrayBuffer && bytes.byteLength === bytes.buffer.byteLength
      ? bytes.buffer
      : new Uint8Array(bytes).buffer;
    const hashBuf = await subtle.digest("SHA-256", payload);
    return [...new Uint8Array(hashBuf)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  catch {
    return undefined;
  }
}

export async function collectExistingAttachmentHashes(item: Zotero.Item, maxBytes = supplementaryFileLimitBytes(), signal?: AbortSignal): Promise<AttachmentHashAudit> {
  const titles = new Set<string>();
  const hashes = new Set<string>();
  const existingSourceUrls = new Set<string>();
  let skippedCount = 0;
  const subtleAvailable = typeof resolveSubtleCrypto()?.digest === "function";
  const zotero = resolveZoteroHost();
  const io = (globalThis as any).IOUtils;
  if (typeof zotero?.Items?.getAsync !== "function")
    return { titles, hashes, existingSourceUrls, skippedCount, subtleAvailable };

  for (const attID of item.getAttachments?.() || []) {
    if (signal?.aborted)
      break;
    try {
      const att = await zotero.Items.getAsync(attID);
      if (!att || att.deleted || (att as any).inTrash)
        continue;
      titles.add(String(att.getField?.("title") || "").toLowerCase());
      const note = typeof att.getNote === "function" ? String(att.getNote() || "") : "";
      const urlMatch = note.match(PROVENANCE_URL_RE);
      if (urlMatch?.[1])
        existingSourceUrls.add(sanitizeProvenanceUrl(urlMatch[1]));

      if (signal?.aborted || (!io?.computeHexDigest && (!subtleAvailable || typeof io?.read !== "function")) || typeof io?.stat !== "function" || typeof att.getFilePathAsync !== "function") {
        skippedCount++;
        continue;
      }
      const filePath = await att.getFilePathAsync();
      if (!filePath) {
        skippedCount++;
        continue;
      }
      const stat = await io.stat(filePath);
      if (!stat || stat.type !== "regular" || Number(stat.size || 0) <= 0 || Number(stat.size) > maxBytes || signal?.aborted) {
        skippedCount++;
        continue;
      }
      if (typeof io.computeHexDigest === "function") {
        const hash = String(await io.computeHexDigest(filePath, "sha256")).toLowerCase();
        if (/^[a-f0-9]{64}$/.test(hash))
          hashes.add(hash);
        else
          skippedCount++;
        continue;
      }
      const bytes: Uint8Array = await io.read(filePath, { maxBytes: maxBytes + 1 });
      if (signal?.aborted || bytes.byteLength > maxBytes || bytes.byteLength !== Number(stat.size)) {
        skippedCount++;
        continue;
      }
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
  return { titles, hashes, existingSourceUrls, skippedCount, subtleAvailable };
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
  if (!isWritableItem(item))
    throw new Error("Parent item is no longer writable");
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
