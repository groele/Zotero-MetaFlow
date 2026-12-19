import type { PdfReplacementMode, RawAnnotationInfo } from "../../../services/metadata/published-pdf-replacement";
import { resolveZoteroHost } from "../../../kernel/host-globals";
import { defineRule } from "../../../services/lint/rule-base";
import {
  assessAnnotationMigration,
  buildAnnotationMigrationSummaryHTML,
  discoverPublishedPdfCandidate,
  isPdfReplacementMode,
  looksLikePreprintOrManuscriptPdf,
} from "../../../services/metadata/published-pdf-replacement";
import { downloadAndAttachVerifiedFile } from "../../../services/metadata/supplementary-attach";
import { getPref } from "../../../services/preferences/prefs";
import { getString } from "../../../utils/locale";

export const ToolReplacePublishedPdf = defineRule({
  id: "tool-replace-published-pdf",
  category: "tool",
  scope: "item",
  timeout: 120_000,
  async apply({ item, signal, report }) {
    const doi = String(item.getField("DOI") || "").trim();
    if (!doi)
      return;

    const rawMode = getPref("preprint.pdfReplacement.mode" as any, "side-by-side");
    const mode: PdfReplacementMode = isPdfReplacementMode(rawMode) ? rawMode : "side-by-side";
    const createSummaryNote = getPref("preprint.pdfReplacement.createMigrationNote" as any, true) !== false;

    const zotero = resolveZoteroHost();
    const attachmentIDs = item.getAttachments?.() || [];
    let primaryPdf: Zotero.Item | undefined;
    let primaryPdfIsPreprint = false;
    let primaryTitle = "";
    let primaryAnnotations: RawAnnotationInfo[] = [];
    const baseTitle = String(item.getField("title") || "Paper").slice(0, 60).trim();
    const targetTitle = `${baseTitle} [Published PDF]`;

    for (const attID of attachmentIDs) {
      const att = await zotero?.Items?.getAsync?.(attID);
      if (!att || att.deleted || (att as any).inTrash)
        continue;
      if (String((att as any).attachmentContentType || "") !== "application/pdf")
        continue;
      const title = String(att.getField?.("title") || "");
      if (title.includes("[Published PDF]") || title.toLowerCase() === targetTitle.toLowerCase()) {
        report({ level: "info", message: getString("pdf-replace-report-skipped-existing" as any) });
        return;
      }
      const filePath = typeof (att as any).getFilePathAsync === "function"
        ? await (att as any).getFilePathAsync()
        : undefined;
      const isPreprintPdf = looksLikePreprintOrManuscriptPdf(title, filePath);
      if (isPreprintPdf || (!primaryPdf && !primaryPdfIsPreprint)) {
        primaryPdf = att;
        primaryPdfIsPreprint = isPreprintPdf;
        primaryTitle = title || "PDF";
        const anns = typeof (att as any).getAnnotations === "function"
          ? ((att as any).getAnnotations() || [])
          : [];
        primaryAnnotations = anns.map((a: any) => ({
          annotationType: a?.annotationType,
          annotationText: a?.annotationText,
          annotationComment: a?.annotationComment,
          annotationPageLabel: a?.annotationPageLabel,
        }));
      }
    }

    const candidate = await discoverPublishedPdfCandidate(doi, signal);
    if (signal?.aborted || !candidate)
      return;

    const assessment = assessAnnotationMigration(primaryAnnotations);
    if (mode === "assess-only") {
      report({
        level: assessment.feasibility === "manual-review" ? "warning" : "info",
        message: getString("pdf-replace-report-assessed" as any, {
          args: { oaStatus: candidate.oaStatus, feasibility: assessment.feasibility },
        }),
      });
      return;
    }

    const safeFilename = `${baseTitle.replace(/[<>:"/\\|?*]+/g, "_").slice(0, 40) || "published"}_published.pdf`;
    const attached = await downloadAndAttachVerifiedFile(item, {
      url: candidate.pdfUrl,
      filename: safeFilename,
      title: targetTitle,
      contentType: "application/pdf",
      referrer: `https://doi.org/${encodeURI(doi)}`,
    }, signal);

    if (!attached.ok) {
      report({
        level: "warning",
        message: getString("pdf-replace-report-failed" as any, { args: { reason: attached.reason } }),
      });
      return;
    }

    if (mode === "replace-if-no-annotations" && primaryPdf && primaryPdfIsPreprint && assessment.feasibility === "clean-swap") {
      primaryPdf.deleted = true;
      await primaryPdf.saveTx();
      report({
        level: "info",
        message: getString("pdf-replace-report-replaced" as any, { args: { oaStatus: candidate.oaStatus } }),
      });
      return;
    }

    if (primaryAnnotations.length > 0 && createSummaryNote && typeof zotero?.Item === "function") {
      const note = new zotero.Item("note");
      note.libraryID = item.libraryID;
      note.parentID = item.id;
      note.setNote(buildAnnotationMigrationSummaryHTML(primaryTitle, assessment, primaryAnnotations));
      await note.saveTx();
      report({
        level: assessment.feasibility === "manual-review" ? "warning" : "info",
        message: getString("pdf-replace-report-attached-note" as any, {
          args: { feasibility: assessment.feasibility, oaStatus: candidate.oaStatus },
        }),
      });
      return;
    }

    report({
      level: assessment.feasibility === "manual-review" ? "warning" : "info",
      message: getString("pdf-replace-report-attached" as any, { args: { oaStatus: candidate.oaStatus } }),
    });
  },
});
