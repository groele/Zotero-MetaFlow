import type { TimelineEventEvidence, TimelineMetrics } from "./parser";

export type TimelineRecordStatus
  = | "complete"
    | "partial"
    | "needs-review"
    | "no-pdf"
    | "no-readable-text"
    | "encrypted-pdf"
    | "ambiguous-main-pdf"
    | "doi-mismatch"
    | "unmatched"
    | "read-error";
export interface ManualTimelineOverride {
  received?: string;
  revisions?: string[];
  accepted?: string;
  online?: string;
  published?: string;
  updatedAt: number;
  previousAutoSnapshot?: {
    received?: string;
    accepted?: string;
    published?: string;
  };
}

export interface TimelineAutoRecord {
  libraryID: number;
  itemKey: string;
  attachmentKey?: string;
  fingerprint?: string;
  parserVersion: string;
  status: TimelineRecordStatus;
  extractedAt: number;
  received?: TimelineEventEvidence;
  revisions: TimelineEventEvidence[];
  accepted?: TimelineEventEvidence;
  online?: TimelineEventEvidence;
  published?: TimelineEventEvidence;
  issues: string[];
}

export interface StoredTimelineEntry {
  key: string;
  libraryID: number;
  itemKey: string;
  journalTitle?: string;
  publishing?: { issn?: string; publisher?: string };
  doi?: string;
  itemType?: string;
  auto?: TimelineAutoRecord;
  manual?: ManualTimelineOverride;
}

export interface ResolvedTimelineView {
  entry: StoredTimelineEntry;
  effectiveStatus: TimelineRecordStatus;
  received?: TimelineEventEvidence;
  revisions: TimelineEventEvidence[];
  accepted?: TimelineEventEvidence;
  online?: TimelineEventEvidence;
  published?: TimelineEventEvidence;
  hasManualOverride: boolean;
  hasCandidateConflict: boolean;
  metrics: TimelineMetrics;
}
