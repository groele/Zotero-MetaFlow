import { extractOpenAccessAndGrants, fetchOpenAlexMetadataByDOI } from "./open-access-grants";
import { normalizeDOI } from "./tool-update-metadata/policy";

export type PdfReplacementMode = "side-by-side" | "replace-if-no-annotations" | "assess-only";

export const PDF_REPLACEMENT_MODES: readonly PdfReplacementMode[] = [
  "side-by-side",
  "replace-if-no-annotations",
  "assess-only",
] as const;

export type AnnotationMigrationFeasibility = "clean-swap" | "text-migratable" | "manual-review";

export interface RawAnnotationInfo {
  annotationType?: string;
  annotationText?: string;
  annotationComment?: string;
  annotationPageLabel?: string;
}

export interface AnnotationMigrationAssessment {
  total: number;
  textAnchored: number;
  coordinateBound: number;
  feasibility: AnnotationMigrationFeasibility;
  recommendation: string;
}

export interface PublishedPdfCandidate {
  pdfUrl: string;
  source: "openalex-oa" | "europepmc";
  oaStatus: string;
}

const PREPRINT_PDF_NAME_RE = /(?:^|[\s._/-])(?:arxiv|biorxiv|medrxiv|chemrxiv|ssrn|preprint|manuscript|accepted|author[_ -]?version|submitted)(?:$|[\s._/-])/i;

export function looksLikePreprintOrManuscriptPdf(title: string, filePath?: string | null): boolean {
  const target = `${title || ""} ${filePath || ""}`;
  return PREPRINT_PDF_NAME_RE.test(target);
}

export function assessAnnotationMigration(annotations: readonly RawAnnotationInfo[]): AnnotationMigrationAssessment {
  const total = annotations.length;
  if (total === 0) {
    return {
      total: 0,
      textAnchored: 0,
      coordinateBound: 0,
      feasibility: "clean-swap",
      recommendation: "No annotations found; safe to replace directly.",
    };
  }

  let textAnchored = 0;
  let coordinateBound = 0;
  for (const ann of annotations) {
    const type = String(ann.annotationType || "").toLowerCase();
    const hasText = Boolean(String(ann.annotationText || "").trim());
    if (type === "image" || type === "ink") {
      coordinateBound++;
    }
    else if ((type === "highlight" || type === "underline") && hasText) {
      textAnchored++;
    }
    else {
      coordinateBound++;
    }
  }

  if (coordinateBound === 0 && textAnchored === total) {
    return {
      total,
      textAnchored,
      coordinateBound,
      feasibility: "text-migratable",
      recommendation: `${total} text-anchored highlight/underline annotation(s) can be matched by text; keep original or export summary before replacing.`,
    };
  }

  return {
    total,
    textAnchored,
    coordinateBound,
    feasibility: "manual-review",
    recommendation: `${coordinateBound}/${total} annotation(s) depend on page coordinates (image/ink/notes); keep original PDF side-by-side to avoid losing positions.`,
  };
}

function isSafeHttpsPdfUrl(url?: string | null): url is string {
  if (!url)
    return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:")
      return false;
    return /\.pdf(?:$|[?#])/i.test(parsed.pathname) || /\/pdf\b/i.test(parsed.pathname);
  }
  catch {
    return false;
  }
}

export async function discoverPublishedPdfCandidate(
  doi: string,
  signal?: AbortSignal,
): Promise<PublishedPdfCandidate | null> {
  const clean = normalizeDOI(doi);
  if (!clean)
    return null;

  const work = await fetchOpenAlexMetadataByDOI(clean, signal);
  if (signal?.aborted || !work)
    return null;

  const oa = extractOpenAccessAndGrants(work);
  if (oa?.isOA && isSafeHttpsPdfUrl(oa.oaUrl)) {
    return {
      pdfUrl: oa.oaUrl,
      source: "openalex-oa",
      oaStatus: oa.oaStatus,
    };
  }
  return null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildAnnotationMigrationSummaryHTML(
  sourceTitle: string,
  assessment: AnnotationMigrationAssessment,
  annotations: readonly RawAnnotationInfo[],
): string {
  const items = annotations.slice(0, 80).map((ann) => {
    const page = ann.annotationPageLabel ? `p.${escapeHtml(ann.annotationPageLabel)} ` : "";
    const quote = ann.annotationText ? `“${escapeHtml(ann.annotationText.trim())}”` : `[${escapeHtml(ann.annotationType || "annotation")}]`;
    const comment = ann.annotationComment ? ` — <em>${escapeHtml(ann.annotationComment.trim())}</em>` : "";
    return `<li><strong>${page}</strong>${quote}${comment}</li>`;
  }).join("");
  return `<div data-metaflow-annotation-migration="true"><h3>MetaFlow Annotation Migration Report (${escapeHtml(sourceTitle)})</h3><p>Feasibility: <strong>${escapeHtml(assessment.feasibility)}</strong> (${assessment.textAnchored}/${assessment.total} text-anchored). ${escapeHtml(assessment.recommendation)}</p><ul>${items}</ul></div>`;
}

export function isPdfReplacementMode(v: unknown): v is PdfReplacementMode {
  return typeof v === "string" && (PDF_REPLACEMENT_MODES as readonly string[]).includes(v);
}
