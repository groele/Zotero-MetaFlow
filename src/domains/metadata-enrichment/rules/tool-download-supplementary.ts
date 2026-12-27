import type { SupplementaryObservation } from "../../../services/metadata/supplementary-attach";
import type { SupplementaryFileFilter } from "../../../services/metadata/supplementary-downloader";
import { resolveZoteroHost } from "../../../kernel/host-globals";
import { defineRule } from "../../../services/lint/rule-base";
import { collectExistingAttachmentHashes } from "../../../services/metadata/supplementary-attach";
import {
  discoverSupplementaryWithDiagnostics,
  downloadAndAttachSupplementary,
} from "../../../services/metadata/supplementary-downloader";
import { startSupplementaryManifest } from "../../../services/metadata/supplementary-manifest";
import { supplementaryFileLimitBytes } from "../../../services/metadata/supplementary-transfer";
import { getPref, readIntPref } from "../../../services/preferences/prefs";
import { redrawItemValues } from "../../../utils/item-value-refresh";
import { getString } from "../../../utils/locale";

const SI_ATTACHMENT_TITLE_RE = /^\s*\[(?:si|data|suppl(?:ementary)?)\]|suppl(?:ement(?:ary)?)?|supporting[\s_-]+info/i;

function isSupplementaryAttachment(att: any): boolean {
  const title = String(att?.getField?.("title") || "");
  if (SI_ATTACHMENT_TITLE_RE.test(title))
    return true;
  const tags = typeof att?.getTags === "function" ? att.getTags() : [];
  return Array.isArray(tags) && tags.some((t: any) => {
    const name = String(t?.tag || t || "").toLowerCase();
    return name === "supplementary" || name === "related-dataset";
  });
}

async function collectLocalItemText(item: Zotero.Item, signal?: AbortSignal): Promise<string> {
  const parts: string[] = [
    String(item.getField("extra") || ""),
    String(item.getField("abstractNote") || ""),
  ];
  const zotero = resolveZoteroHost();
  const io = (globalThis as any).IOUtils;
  if (typeof zotero?.Fulltext?.getItemCacheFile === "function" && io?.exists && io?.read) {
    const mainPdfs: any[] = [];
    const otherPdfs: any[] = [];
    for (const attID of item.getAttachments?.() || []) {
      if (signal?.aborted)
        break;
      try {
        const att = await zotero.Items.getAsync(attID);
        if (!att || att.deleted || (att as any).inTrash || att.attachmentContentType !== "application/pdf")
          continue;
        if (isSupplementaryAttachment(att))
          otherPdfs.push(att);
        else
          mainPdfs.push(att);
      }
      catch {
        // Non-fatal
      }
    }
    let readCount = 0;
    for (const att of [...mainPdfs, ...otherPdfs]) {
      if (signal?.aborted || readCount >= 3)
        break;
      try {
        const cachePath = zotero.Fulltext.getItemCacheFile(att)?.path;
        if (cachePath && await io.exists(cachePath)) {
          const bytes: Uint8Array = await io.read(cachePath, { maxBytes: 32_000 });
          parts.push(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
          readCount++;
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
  timeout: 300_000,
  async apply({ item, signal, report }) {
    const doi = String(item.getField("DOI") || "").trim();
    const landingUrl = String(item.getField("url") || "").trim();
    const localText = await collectLocalItemText(item, signal);
    if (signal?.aborted)
      return;
    if (!doi && !landingUrl && !localText) {
      report({ level: "warning", message: getString("si-report-missing-id" as any) });
      return;
    }

    const filter: SupplementaryFileFilter = getPref("supplementary.download.pdfOnly" as any, false) === true ? "pdf-only" : "all";
    const allowPublisherScrape = getPref("supplementary.download.allowPublisherPage" as any, true) !== false;
    const includeRelatedDatasets = getPref("supplementary.download.includeRelatedDatasets" as any, false) === true;
    const maxBytes = supplementaryFileLimitBytes();
    const maxFiles = readIntPref("supplementary.download.maxFiles");

    const {
      candidates,
      triedSources,
      failedSources,
      blockedReason,
      relatedDatasetCount,
    } = await discoverSupplementaryWithDiagnostics({
      doi,
      landingUrl,
      localText,
      filter,
      allowPublisherScrape,
      searchBeyondMirrors: getPref("supplementary.download.allowPublisherPage.expand", false) === true,
      includeRelatedDatasets,
    }, signal);

    if (signal?.aborted)
      return;

    const manifestWarning = () => report({ level: "warning", message: getString("si-manifest-unavailable" as any) });
    const manifest = await startSupplementaryManifest(item, candidates, maxBytes, filter, localText, signal).catch(() => {
      manifestWarning();
      return undefined;
    });
    if (signal?.aborted)
      return;
    if (!candidates.length) {
      await manifest?.save().catch(manifestWarning);
      const diagNotes: string[] = [];
      if (failedSources.length)
        diagNotes.push(getString("si-note-failed-sources" as any, { args: { errors: failedSources.slice(0, 3).join("; ") } }));
      if (!includeRelatedDatasets && relatedDatasetCount > 0)
        diagNotes.push(getString("si-note-related-excluded" as any, { args: { count: relatedDatasetCount } }));
      const suffix = diagNotes.length ? ` [${diagNotes.join("; ")}]` : "";
      report({
        level: "warning",
        message: blockedReason
          ? `${getString("si-report-blocked" as any, { args: { reason: blockedReason } })}${suffix}`
          : `${getString("si-report-none" as any, { args: { sources: triedSources.join(", ") || "none" } })}${suffix}`,
      });
      return;
    }

    const hashAudit = await collectExistingAttachmentHashes(item, maxBytes, signal);
    if (signal?.aborted)
      return;

    let downloaded = 0;
    let skipped = 0;
    let filtered = 0;
    let zipTruncated = 0;
    let zipOversizedSkipped = 0;
    let remainingCandidates = 0;
    let cancelled = false;
    const failures: string[] = [];
    const usedSources = new Set<string>();

    for (let idx = 0; idx < candidates.length; idx++) {
      if (signal?.aborted) {
        cancelled = true;
        break;
      }
      if (downloaded >= maxFiles) {
        remainingCandidates = candidates.length - idx;
        break;
      }
      const candidate = candidates[idx];
      const cached = await manifest?.skip(idx, hashAudit.hashes, signal);
      if (cached) {
        if (cached === "existing")
          skipped += manifest!.verifiedCount(idx);
        else
          failures.push(`${candidate.filename}: ${getString((`si-manifest-${cached}`) as any)}`);
        continue;
      }
      const observations: SupplementaryObservation[] = [];
      const prefix = candidate.kind === "related-dataset" ? "[Data]" : "[SI]";
      const title = `${prefix} ${candidate.filename}`;
      const outcome = await downloadAndAttachSupplementary(item, candidate, title, signal, {
        filter,
        maxFiles: Math.max(1, maxFiles - downloaded),
        maxBytes,
        existingTitles: hashAudit.titles,
        existingHashes: hashAudit.hashes,
        observe: file => observations.push(file),
      });
      await manifest?.record(idx, outcome, observations);
      if (outcome.ok) {
        downloaded += outcome.attachedCount;
        if (outcome.filtered)
          filtered++;
        skipped += outcome.skippedCount;
        zipTruncated += outcome.truncatedCount || 0;
        zipOversizedSkipped += outcome.oversizedSkippedCount || 0;
        if (outcome.attachedCount > 0)
          usedSources.add(outcome.via || candidate.source);
        if (outcome.partialError)
          failures.push(`${candidate.filename}: ${outcome.partialError}`);
        if (outcome.cancelled)
          cancelled = true;
      }
      else {
        if (outcome.cancelled)
          cancelled = true;
        failures.push(`${candidate.filename}: ${outcome.reason}`);
      }
      if (cancelled)
        break;
    }

    await manifest?.save().catch(manifestWarning);
    const notes: string[] = [];
    if (filtered)
      notes.push(getString("si-filtered" as any, { args: { count: filtered } }));
    if (filtered && !downloaded && !skipped && !failures.length) {
      report({ level: "info", message: notes[0] });
      return;
    }
    if (remainingCandidates > 0)
      notes.push(getString("si-note-remaining-limit" as any, { args: { remaining: remainingCandidates, limit: maxFiles } }));
    if (zipTruncated > 0)
      notes.push(getString("si-note-zip-limit" as any, { args: { count: zipTruncated } }));
    if (zipOversizedSkipped > 0)
      notes.push(getString("si-note-zip-oversized" as any, { args: { count: zipOversizedSkipped } }));
    if (!includeRelatedDatasets && relatedDatasetCount > 0)
      notes.push(getString("si-note-related-excluded" as any, { args: { count: relatedDatasetCount } }));
    if (failedSources.length)
      notes.push(getString("si-note-failed-sources" as any, { args: { errors: failedSources.slice(0, 2).join("; ") } }));
    if (!hashAudit.subtleAvailable || hashAudit.skippedCount > 0)
      notes.push(getString("si-note-hash-partial" as any, { args: { unchecked: hashAudit.skippedCount } }));
    if (cancelled)
      notes.push(getString("si-note-cancelled" as any));
    const suffix = notes.length ? ` [${notes.join("; ")}]` : "";
    const sourceLabel = [...usedSources].join(", ") || candidates[0].source;
    const failureSummary = failures.slice(0, 3).join("; ").replace(/https?:\/\/\S+/gi, "[URL]").replaceAll(".pending", "").replaceAll("Publisher returned invalid/HTML payload instead of file", getString("si-invalid-file" as any));

    if (downloaded > 0 || skipped > 0) {
      if (downloaded > 0)
        await redrawItemValues([item.id]);
      const baseMsg = failures.length
        ? getString("si-report-attached-partial" as any, {
            args: { downloaded, skipped, failed: failures.length, reason: failureSummary },
          })
        : getString("si-report-attached" as any, {
            args: { downloaded, skipped, source: sourceLabel },
          });
      const summary = !downloaded && !failures.length ? getString("si-existing" as any, { args: { count: skipped } }) : baseMsg;
      report({
        level: failures.length || remainingCandidates > 0 || zipTruncated > 0 || zipOversizedSkipped > 0 || failedSources.length || cancelled || hashAudit.skippedCount > 0 ? "warning" : "info",
        message: `${summary}${suffix}`,
      });
      return;
    }

    report({
      level: "warning",
      message: `${getString("si-report-download-failed" as any, {
        args: { count: candidates.length, source: sourceLabel, reason: failureSummary || "unknown" },
      })}${suffix}`,
    });
  },
});
