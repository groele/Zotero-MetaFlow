import type { SupplementaryFileFilter } from "../../../services/metadata/supplementary-downloader";
import { resolveZoteroHost } from "../../../kernel/host-globals";
import { defineRule } from "../../../services/lint/rule-base";
import {
  discoverSupplementaryWithDiagnostics,
  downloadAndAttachSupplementary,
} from "../../../services/metadata/supplementary-downloader";
import { getPref, readIntPref } from "../../../services/preferences/prefs";
import { getString } from "../../../utils/locale";

async function collectLocalItemText(item: Zotero.Item): Promise<string> {
  const parts: string[] = [
    String(item.getField("extra") || ""),
    String(item.getField("abstractNote") || ""),
  ];
  const zotero = resolveZoteroHost();
  const io = (globalThis as any).IOUtils;
  if (typeof zotero?.Fulltext?.getItemCacheFile === "function" && io?.exists && io?.read) {
    for (const attID of (item.getAttachments?.() || []).slice(0, 3)) {
      try {
        const att = await zotero.Items.getAsync(attID);
        if (!att || att.deleted || att.attachmentContentType !== "application/pdf")
          continue;
        const cachePath = zotero.Fulltext.getItemCacheFile(att)?.path;
        if (cachePath && await io.exists(cachePath)) {
          const bytes: Uint8Array = await io.read(cachePath, { maxBytes: 48_000 });
          parts.push(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
          break;
        }
      }
      catch {
        // Non-fatal if local fulltext cache is absent
      }
    }
  }
  return parts.filter(Boolean).join("\n");
}

export const ToolDownloadSupplementary = defineRule({
  id: "tool-download-supplementary",
  category: "tool",
  scope: "item",
  timeout: 120_000,
  async apply({ item, signal, report }) {
    const doi = String(item.getField("DOI") || "").trim();
    const landingUrl = String(item.getField("url") || "").trim();
    const localText = await collectLocalItemText(item);
    if (!doi && !landingUrl && !localText) {
      report({ level: "info", message: getString("si-report-missing-id" as any) });
      return;
    }

    const filter: SupplementaryFileFilter = getPref("supplementary.download.pdfOnly" as any, false) === true ? "pdf-only" : "all";
    const allowPublisherScrape = getPref("supplementary.download.allowPublisherPage" as any, true) !== false;
    const maxFiles = readIntPref("supplementary.download.maxFiles" as any, 5, 1, 20);

    const { candidates, triedSources, blockedReason } = await discoverSupplementaryWithDiagnostics({
      doi,
      landingUrl,
      localText,
      filter,
      allowPublisherScrape,
      maxFiles,
    }, signal);

    if (signal?.aborted)
      return;

    if (!candidates.length) {
      report({
        level: blockedReason ? "warning" : "info",
        message: blockedReason
          ? getString("si-report-blocked" as any, { args: { reason: blockedReason } })
          : getString("si-report-none" as any, { args: { sources: triedSources.join(", ") || "none" } }),
      });
      return;
    }

    const existingTitles = new Set<string>();
    for (const attID of item.getAttachments?.() || []) {
      const att = await Zotero.Items.getAsync(attID);
      if (att && !att.deleted && !(att as any).inTrash)
        existingTitles.add(String(att.getField?.("title") || "").toLowerCase());
    }

    let downloaded = 0;
    let skipped = 0;
    const failures: string[] = [];

    for (const candidate of candidates) {
      if (signal?.aborted)
        break;
      const title = `[SI] ${candidate.filename}`;
      const lowerName = candidate.filename.toLowerCase();
      if (
        existingTitles.has(title.toLowerCase())
        || existingTitles.has(`[suppl] ${lowerName}`)
        || existingTitles.has(lowerName)
      ) {
        skipped++;
        continue;
      }

      const outcome = await downloadAndAttachSupplementary(item, candidate, title, signal);
      if (outcome.ok) {
        downloaded++;
        existingTitles.add(title.toLowerCase());
      }
      else {
        failures.push(`${candidate.filename}: ${outcome.reason}`);
      }
    }

    if (downloaded > 0 || skipped > 0) {
      report({
        level: failures.length ? "warning" : "info",
        message: failures.length
          ? getString("si-report-attached-partial" as any, {
              args: { downloaded, skipped, failed: failures.length, reason: failures[0] },
            })
          : getString("si-report-attached" as any, {
              args: { downloaded, skipped, source: candidates[0].source },
            }),
      });
      return;
    }

    report({
      level: "warning",
      message: getString("si-report-download-failed" as any, {
        args: { count: candidates.length, source: candidates[0].source, reason: failures[0] || "unknown" },
      }),
    });
  },
});
