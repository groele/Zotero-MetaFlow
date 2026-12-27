import type { SupplementaryAttachOptions, SupplementaryAttachOutcome } from "./supplementary-attach";
import type { SupplementaryFileCandidate } from "./supplementary-patterns";
import { resolveZoteroHost } from "../../kernel/host-globals";
import {
  computeSha256Hex,
  disambiguateTitle,
  importLocalSupplementaryFile,
} from "./supplementary-local";
import { guessMimeType, looksLikeHtmlErrorPage, matchesSupplementaryFilter } from "./supplementary-patterns";
import {
  downloadBytesWithSizeCap,
  MAX_ZIP_ARCHIVE_BYTES,
  MAX_ZIP_TOTAL_EXTRACTED_BYTES,
  supplementaryFileLimitBytes,
} from "./supplementary-transfer";
import { extractSafeZipEntries } from "./supplementary-zip-inspect";

export async function downloadAndUnpackEuropePmcZip(
  item: Zotero.Item,
  candidate: SupplementaryFileCandidate,
  _title: string,
  options: SupplementaryAttachOptions,
  signal?: AbortSignal,
): Promise<SupplementaryAttachOutcome> {
  const zotero = resolveZoteroHost();
  const io = (globalThis as any).IOUtils;
  const pathUtils = (globalThis as any).PathUtils;
  const filter = options.filter || "all";
  const maxFiles = Math.max(1, options.maxFiles || 5);

  if (typeof zotero?.Attachments?.importFromFile !== "function" || typeof zotero?.getTempDirectory !== "function" || typeof io?.write !== "function")
    return { ok: false, reason: "Verified local attachment importer unavailable" };

  let attachedCount = 0;
  let skippedCount = 0;
  let truncatedCount = 0;
  let oversizedSkippedCount = 0;
  const partialErrors: string[] = [];

  try {
    const dl = await downloadBytesWithSizeCap(candidate.url, MAX_ZIP_ARCHIVE_BYTES, {}, signal);
    if (!dl.ok)
      return dl;
    if (looksLikeHtmlErrorPage(dl.bytes, dl.contentType, candidate.filename))
      return { ok: false, reason: "Europe PMC returned invalid ZIP payload" };

    // Extract safely in memory via native DecompressionStream (no Zotero.File.unzip, no Zip-Slip risk).
    const unpacked = await extractSafeZipEntries(
      dl.bytes,
      options.maxBytes ?? supplementaryFileLimitBytes(),
      MAX_ZIP_TOTAL_EXTRACTED_BYTES,
      (basename, fullName) => matchesSupplementaryFilter(fullName, basename, filter),
      name => options.observe?.({ name, state: "oversized" }),
    );
    if (!unpacked.ok)
      return { ok: false, reason: unpacked.reason };

    oversizedSkippedCount = unpacked.oversizedSkippedCount;
    if (!unpacked.entries.length) {
      return {
        ok: false,
        reason: oversizedSkippedCount > 0
          ? `All ${oversizedSkippedCount} matching files in Europe PMC archive exceeded size limits`
          : "No matching supplementary files inside Europe PMC archive",
      };
    }

    const tmpDir = zotero.getTempDirectory().path;
    for (let idx = 0; idx < unpacked.entries.length; idx++) {
      if (signal?.aborted)
        break;
      if (attachedCount >= maxFiles) {
        truncatedCount = unpacked.entries.length - idx;
        for (const remaining of unpacked.entries.slice(idx))
          options.observe?.({ name: remaining.name, state: "pending" });
        break;
      }
      const entry = unpacked.entries[idx];
      let tmpFile = "";
      try {
        if (looksLikeHtmlErrorPage(entry.bytes, guessMimeType(entry.name), entry.name)) {
          options.observe?.({ name: entry.name, state: "failed" });
          partialErrors.push(`${entry.name}: invalid payload`);
          continue;
        }
        const sha256 = await computeSha256Hex(entry.bytes);
        if (sha256 && options.existingHashes?.has(sha256)) {
          options.observe?.({ name: entry.name, state: "existing", digest: sha256, etag: dl.etag, bytes: dl.bytes.byteLength });
          skippedCount++;
          continue;
        }
        const safeName = `${Date.now()}_${idx}_${entry.name.replace(/[<>:"/\\|?*]+/g, "_")}`;
        tmpFile = pathUtils?.join ? pathUtils.join(tmpDir, safeName) : `${tmpDir}/${safeName}`;
        await io.write(tmpFile, entry.bytes);
        if (signal?.aborted)
          break;

        const fileTitle = disambiguateTitle(`[SI] ${entry.name}`, options.existingTitles);
        await importLocalSupplementaryFile(zotero, item, tmpFile, fileTitle, guessMimeType(entry.name), {
          tag: candidate.kind === "related-dataset" ? "related-dataset" : "supplementary",
          source: candidate.source,
          url: candidate.url,
          sha256,
        });
        if (sha256)
          options.existingHashes?.add(sha256);
        options.existingTitles?.add(fileTitle.toLowerCase());
        attachedCount++;
        options.observe?.({ name: entry.name, state: "attached", digest: sha256, etag: dl.etag, bytes: dl.bytes.byteLength });
      }
      catch (fileError) {
        options.observe?.({ name: entry.name, state: "failed" });
        partialErrors.push(`${entry.name}: ${fileError instanceof Error ? fileError.message : String(fileError)}`);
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

    if (attachedCount > 0 || skippedCount > 0) {
      return {
        ok: true,
        attachedCount,
        skippedCount,
        truncatedCount,
        oversizedSkippedCount,
        partialError: partialErrors[0],
        cancelled: Boolean(signal?.aborted),
      };
    }
    return { ok: false, reason: partialErrors[0] || (signal?.aborted ? "Cancelled" : "ZIP import failed"), cancelled: Boolean(signal?.aborted) };
  }
  catch (error: any) {
    if (attachedCount > 0 || skippedCount > 0) {
      return {
        ok: true,
        attachedCount,
        skippedCount,
        truncatedCount,
        oversizedSkippedCount,
        partialError: error instanceof Error ? error.message : String(error),
        cancelled: Boolean(signal?.aborted),
      };
    }
    const status = Number(error?.status || error?.xmlhttp?.status || 0);
    return { ok: false, reason: status ? `HTTP ${status}` : (error instanceof Error ? error.message : String(error)), cancelled: Boolean(signal?.aborted) };
  }
}
