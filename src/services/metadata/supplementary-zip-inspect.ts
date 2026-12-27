/**
 * Pre-extraction ZIP Central Directory + Local File Header cross-inspector
 * and in-memory streaming ZIP entry extractor (Stored + Deflate via native DecompressionStream).
 * Eliminates reliance on host Zotero.File.unzip and guarantees path safety + actual decompressed size caps.
 */

import { resolveZoteroHost } from "../../kernel/host-globals";

export interface ZipInspectionResult {
  ok: true;
  entryCount: number;
  totalUncompressedBytes: number;
}

export interface ZipInspectionError {
  ok: false;
  reason: string;
}

export interface ExtractedZipEntry {
  name: string;
  bytes: Uint8Array;
}

const EOCD_SIG = 0x06054B50;
const CD_ENTRY_SIG = 0x02014B50;
const LFH_SIG = 0x04034B50;
const MAX_EOCD_SCAN = 65_557;
const MAX_ZIP_ENTRIES = 1000;

interface ParsedZipEntry {
  name: string;
  method: number;
  dataStart: number;
  compressedSize: number;
  uncompressedSize: number;
}

export function isUnsafeZipEntryPath(name: string): boolean {
  if (!name || name.includes("\0"))
    return true;
  if (name.startsWith("/") || name.startsWith("\\"))
    return true;
  if (/^[a-z]:/i.test(name))
    return true;
  const parts = name.split(/[\\/]+/);
  return parts.includes("..");
}

function parseAndValidateZipEntries(
  bytes: Uint8Array,
  maxTotalUncompressedBytes: number,
): { ok: true; entries: ParsedZipEntry[]; totalUncompressedBytes: number } | ZipInspectionError {
  if (bytes.byteLength < 22)
    return { ok: false, reason: "ZIP archive is too small or truncated" };

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minOffset = Math.max(0, bytes.byteLength - MAX_EOCD_SCAN);
  let eocdOffset = -1;
  for (let i = bytes.byteLength - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0)
    return { ok: false, reason: "ZIP central directory header not found" };

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (entryCount > MAX_ZIP_ENTRIES)
    return { ok: false, reason: `ZIP contains too many entries (${entryCount})` };
  if (cdOffset + cdSize > bytes.byteLength)
    return { ok: false, reason: "ZIP central directory exceeds archive bounds" };

  const decoder = new TextDecoder("utf-8", { fatal: false });
  let cursor = cdOffset;
  let totalUncompressedBytes = 0;
  const entries: ParsedZipEntry[] = [];

  for (let idx = 0; idx < entryCount; idx++) {
    if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== CD_ENTRY_SIG)
      return { ok: false, reason: "Corrupted ZIP central directory entry" };

    const cdFlags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const externalAttr = view.getUint32(cursor + 38, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);
    const unixMode = (externalAttr >>> 16) & 0o170000;
    if (unixMode === 0o120000)
      return { ok: false, reason: "ZIP archive contains unsafe UNIX symlink entry" };

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > bytes.byteLength)
      return { ok: false, reason: "Corrupted ZIP entry filename bounds" };

    const entryName = decoder.decode(bytes.subarray(nameStart, nameEnd));
    if (isUnsafeZipEntryPath(entryName))
      return { ok: false, reason: `Unsafe path detected in ZIP archive: ${entryName}` };

    if (localHeaderOffset + 30 > bytes.byteLength || view.getUint32(localHeaderOffset, true) !== LFH_SIG)
      return { ok: false, reason: `Corrupted ZIP local file header for ${entryName}` };
    const lfhFlags = view.getUint16(localHeaderOffset + 6, true);
    const lfhUncompressedSize = view.getUint32(localHeaderOffset + 22, true);
    const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const lfhNameStart = localHeaderOffset + 30;
    const lfhNameEnd = lfhNameStart + lfhNameLen;
    const dataStart = lfhNameEnd + lfhExtraLen;
    if (lfhNameEnd > bytes.byteLength || dataStart + compressedSize > bytes.byteLength)
      return { ok: false, reason: `ZIP local entry exceeds archive bounds: ${entryName}` };

    const lfhName = decoder.decode(bytes.subarray(lfhNameStart, lfhNameEnd));
    if (lfhName !== entryName || isUnsafeZipEntryPath(lfhName))
      return { ok: false, reason: `ZIP header filename mismatch: ${entryName}` };

    const usesDataDescriptor = Boolean((cdFlags & 0x08) || (lfhFlags & 0x08));
    if (!usesDataDescriptor && lfhUncompressedSize !== uncompressedSize)
      return { ok: false, reason: `ZIP header size mismatch for ${entryName}` };

    const effectiveSize = Math.max(uncompressedSize, lfhUncompressedSize);
    const boundedSize = method === 0 ? Math.max(effectiveSize, compressedSize) : effectiveSize;
    if (effectiveSize === 0 && compressedSize > 0)
      return { ok: false, reason: `ZIP entry declares zero uncompressed size with non-empty payload: ${entryName}` };
    if (effectiveSize > 10 * 1024 * 1024 && compressedSize > 0 && effectiveSize / compressedSize > 100)
      return { ok: false, reason: `Suspicious ZIP compression ratio detected for ${entryName}` };

    totalUncompressedBytes += boundedSize;
    if (totalUncompressedBytes > maxTotalUncompressedBytes) {
      return {
        ok: false,
        reason: `ZIP uncompressed size exceeds ${Math.round(maxTotalUncompressedBytes / (1024 * 1024))} MiB limit`,
      };
    }

    if (!entryName.endsWith("/"))
      entries.push({ name: entryName, method, dataStart, compressedSize, uncompressedSize: effectiveSize });

    cursor = nameEnd + extraLen + commentLen;
  }

  return { ok: true, entries, totalUncompressedBytes };
}

export function inspectZipBuffer(
  bytes: Uint8Array,
  maxTotalUncompressedBytes: number,
): ZipInspectionResult | ZipInspectionError {
  const parsed = parseAndValidateZipEntries(bytes, maxTotalUncompressedBytes);
  if (!parsed.ok)
    return parsed;
  return { ok: true, entryCount: parsed.entries.length, totalUncompressedBytes: parsed.totalUncompressedBytes };
}

async function inflateRawWithCap(compressed: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  const zotero = resolveZoteroHost();
  const win = typeof zotero?.getMainWindow === "function" ? zotero.getMainWindow() as any : undefined;
  const DS = (globalThis as any).DecompressionStream ?? win?.DecompressionStream;
  if (typeof DS !== "function")
    throw new Error("DecompressionStream unavailable in host runtime");
  const ds = new DS("deflate-raw");
  const writer = ds.writable.getWriter();
  const writePromise = writer.write(compressed).then(() => writer.close());
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done)
        break;
      if (value instanceof Uint8Array) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error(`Decompressed ZIP entry exceeded ${Math.round(maxBytes / (1024 * 1024))} MiB limit`);
        }
        chunks.push(value);
      }
    }
    await writePromise;
  }
  catch (err) {
    void writePromise.catch(() => {});
    throw err;
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function extractSafeZipEntries(
  bytes: Uint8Array,
  maxSingleBytes: number,
  maxTotalBytes: number,
  shouldInclude: (basename: string, fullName: string) => boolean,
  oversized?: (filename: string) => void,
): Promise<{ ok: true; entries: ExtractedZipEntry[]; oversizedSkippedCount: number } | ZipInspectionError> {
  const parsed = parseAndValidateZipEntries(bytes, maxTotalBytes);
  if (!parsed.ok)
    return parsed;

  const extracted: ExtractedZipEntry[] = [];
  let actualTotal = 0;
  let oversizedSkippedCount = 0;

  for (const entry of parsed.entries) {
    const basename = entry.name.split(/[\\/]/).pop() || "";
    if (!basename || entry.name.includes("__MACOSX/") || basename === ".DS_Store" || basename.startsWith("._"))
      continue;
    if (!shouldInclude(basename, entry.name))
      continue;
    const entrySize = entry.method === 0 ? Math.max(entry.uncompressedSize, entry.compressedSize) : entry.uncompressedSize;
    if (entrySize > maxSingleBytes || actualTotal + entrySize > maxTotalBytes) {
      oversizedSkippedCount++;
      oversized?.(basename);
      continue;
    }

    const slice = bytes.subarray(entry.dataStart, entry.dataStart + entry.compressedSize);
    let content: Uint8Array;
    if (entry.method === 0) {
      if (entry.compressedSize !== entry.uncompressedSize)
        return { ok: false, reason: `Stored ZIP entry size mismatch for ${entry.name}` };
      content = slice.slice();
    }
    else if (entry.method === 8) {
      const remaining = Math.min(maxSingleBytes, maxTotalBytes - actualTotal);
      content = await inflateRawWithCap(slice, remaining);
    }
    else {
      continue;
    }

    if (content.byteLength < 16)
      continue;
    actualTotal += content.byteLength;
    extracted.push({ name: basename, bytes: content });
  }

  return { ok: true, entries: extracted, oversizedSkippedCount };
}
