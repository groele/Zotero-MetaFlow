import type { FieldChange, ReportInfo } from "./reporter";

const reviewCodes = new Set([
  "item-save-conflict",
  "metadata-auto-conflict",
  "metadata-auto-blocked",
  "metadata-auto-evidence",
  "journal-entity-mismatch",
  "metadata-editorial-notice",
  "attachment-renamed-irreversible",
  "version-related-failed",
  "journal-index-session-only",
]);

interface Outcome {
  failed?: number;
  preparationFailed?: number;
  cancelled?: boolean;
  warnings?: number;
  records?: ReportInfo[];
  changes?: FieldChange[];
}

export function attentionRank(row: Pick<Outcome, "records" | "changes">): number {
  if (row.changes?.some(change => change.status === "conflict" || change.status === "failed")
    || row.records?.some(record => record.level === "error" || reviewCodes.has(record.code || ""))) {
    return 2;
  }
  if (row.records?.some(record => record.action || record.level === "warning"))
    return 1;
  return 0;
}

// Unknown warnings are never suppressed. Decisions do not depend on localized text.
export function needsAttention(outcome: Outcome): boolean {
  return Boolean(outcome.failed || outcome.preparationFailed || outcome.cancelled
    || outcome.warnings || attentionRank(outcome));
}
