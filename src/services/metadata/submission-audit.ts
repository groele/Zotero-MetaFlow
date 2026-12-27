import type { ComplianceStyleProfileId } from "../preferences/style-profiles";
import type { TrackEntry } from "../storage/tracking-data";
import { getString } from "../../utils/locale";
import { evaluateSubmissionCompliance, requiredSubmissionFields, submissionDOIStatus } from "../preferences/style-profiles";
import { getTimelineEntrySync, resolveTimelineView } from "../publication-timeline/store";
import { trackingEntries, trackKey } from "../storage/tracking-data";
import { isTrashedItem } from "../transactions/item-write-policy";
import { readEditorialNotices } from "./editorial-notices";
import { extractItemISSNs } from "./journal-entity";
import { isSupportedPreprintDOI } from "./preprint-status";
import { isPlaceholderCreator, normalizeDOI } from "./tool-update-metadata/policy";
import { hasScientificTitleConflict } from "./tool-update-metadata/scientific-title";

export interface SubmissionIssue {
  item: Zotero.Item;
  level: "review" | "fix" | "waiting";
  message: string;
}

interface Paper {
  item: Zotero.Item;
  title: string;
  preprint: boolean;
  publishedDOI: string;
  journals?: JournalGroup[];
}

interface JournalGroup {
  first: string;
  conflict: boolean;
}

const editorialKeys = {
  retracted: "diag-editorial-retracted",
  correction: "diag-editorial-correction",
  concern: "diag-editorial-concern",
} as const;

function savedNotices(extra: string, doi: string, track?: TrackEntry) {
  const kinds = new Set<string>();
  if (extra) {
    for (const notice of readEditorialNotices(extra, doi))
      kinds.add(notice.kind);
    const alert = extra.match(/^Integrity Alert:\s*(retracted|correction|concern)\b/im);
    if (alert)
      kinds.add(alert[1].toLowerCase());
  }
  for (const notice of track?.notices ?? [])
    kinds.add(notice.split(":", 1)[0]);
  return kinds;
}

function onlineOnly(item: Zotero.Item, doi: string, track?: TrackEntry): boolean {
  if (track?.printed || track?.status === "conflict")
    return false;
  const entry = getTimelineEntrySync(item.libraryID, item.key);
  if (!entry || (entry.doi && normalizeDOI(entry.doi) !== doi))
    return Boolean(track?.online && track.status === "waiting");
  const view = resolveTimelineView(entry);
  return !view.published && !view.metrics.hasDateInversion && view.effectiveStatus !== "doi-mismatch"
    && view.effectiveStatus !== "needs-review" && Boolean(view.online?.date || (track?.online && track.status === "waiting"));
}

function read(item: Zotero.Item, field: string): string {
  try {
    return String(item.getField(field) || "").trim();
  }
  catch {
    return "";
  }
}

function fieldLabel(field: string): string {
  if (field === "creators")
    return getString("normalize-field-creators");
  try {
    return Zotero.ItemFields.getLocalizedString(field as _ZoteroTypes.Item.ItemField) || field;
  }
  catch {
    return field;
  }
}

function related(item: Zotero.Item): string[] {
  const keys = (item as Zotero.Item & { relatedItems?: string[] }).relatedItems;
  return Array.isArray(keys) ? keys : [];
}

async function yieldToWindow() {
  if (typeof Zotero !== "undefined" && Zotero.Promise?.delay)
    await Zotero.Promise.delay(0);
  else if (typeof setTimeout === "function")
    await new Promise<void>(resolve => setTimeout(resolve, 0));
}

/** Read-only, bounded passes over just the requested selection. Never load PDFs, other items or remote services. */
export async function auditSubmission(
  items: Zotero.Item[],
  profile: ComplianceStyleProfileId,
  signal?: AbortSignal,
  yieldControl: () => Promise<void> = yieldToWindow,
): Promise<SubmissionIssue[]> {
  signal?.throwIfAborted();
  const issues: SubmissionIssue[] = [];
  const papers = new Map<string, Paper>();
  const byDOI = new Map<string, Paper>();
  const journals = new Map<string, JournalGroup>();
  const validISSNs = new Map<string, string[]>();
  const flags = new Set<Paper>();
  const repeated = new Set<Paper>();
  const conflictingTitles = new Set<Paper>();
  let includesPreprint = false;
  const strings = new Map<string, string>();
  const trackIndex = trackingEntries();
  const message = (id: string) => {
    if (!strings.has(id))
      strings.set(id, getString(id as any));
    return strings.get(id)!;
  };
  const missingLabel = (missing: string[]) => {
    const key = missing.join(",");
    if (!strings.has(key))
      strings.set(key, getString("compliance-report-missing" as any, { args: { profile, fields: missing.map(fieldLabel).join(", ") } }));
    return strings.get(key)!;
  };
  let processed = 0;
  for (const item of items) {
    if (++processed % 200 === 0) {
      await yieldControl();
      signal?.throwIfAborted();
    }
    if (!item || isTrashedItem(item) || !item.isRegularItem())
      continue;
    const key = trackKey(item) || (`id:${item.id}`);
    if (papers.has(key))
      continue;
    const type = item.itemType;
    const fields: Record<string, string> = { DOI: read(item, "DOI") };
    for (const field of requiredSubmissionFields(type, profile)) {
      if (field !== "creators" && field !== "DOI")
        fields[field] = read(item, field);
    }
    const add = (level: SubmissionIssue["level"], id: string) => issues.push({ item, level, message: message(id) });
    const creators = item.getCreators() || [];
    if (creators.some(isPlaceholderCreator))
      add("review", "submission-placeholder-author");
    const doiState = submissionDOIStatus(fields.DOI);
    const missing = evaluateSubmissionCompliance({ itemType: type, creatorsCount: creators.length, fields }, profile, doiState);
    const doi = doiState === "invalid" || !fields.DOI ? "" : normalizeDOI(fields.DOI);
    const extra = read(item, "extra");
    const url = read(item, "url");
    const alternate = extra.match(/^[ \t]*DOI[ \t]*:[ \t]*(\S+)/im)?.[1];
    const urlDOI = /^https?:\/\/(?:dx\.)?doi\.org\//i.test(url) ? normalizeDOI(url) : "";
    const extraDOI = alternate ? normalizeDOI(alternate) : "";
    const fallback = extraDOI || urlDOI;
    const mismatch = Boolean((doi && fallback && doi !== fallback) || (urlDOI && extraDOI && urlDOI !== extraDOI));
    if (mismatch)
      add("review", "submission-conflicting-doi");
    else if (doiState === "invalid")
      add("review", "submission-invalid-doi");
    else if (doiState === "prefixed")
      add("fix", "diag-non-standard-doi");
    else if (!doi && fallback)
      add("fix", "submission-elsewhere-doi");
    const prior = trackIndex.get(key);
    const samePreprint = type === "preprint" && !fields.DOI && prior?.doi === "" && prior.status === "version"
      && prior.stamp?.startsWith(`${item.version}|${item.dateModified}|`);
    const track = (doi && prior?.doi === doi) || samePreprint ? prior : undefined;
    if (track?.missing?.length || track?.status === "failed")
      add("waiting", "submission-incomplete-coverage");
    if (extra || track?.notices?.length) {
      for (const kind of savedNotices(extra, doi, track)) {
        if (Object.hasOwn(editorialKeys, kind))
          add("review", editorialKeys[kind as keyof typeof editorialKeys]);
      }
    }
    const waiting = type === "journalArticle" && !fields.pages && doiState !== "invalid" && !mismatch && onlineOnly(item, doi, track);
    if (waiting)
      add("waiting", "submission-online-first");
    const required = missing.filter(field =>
      !(field === "DOI" && (doiState === "invalid" || fallback))
      && !(waiting && (field === "volume" || field === "pages")));
    if (required.length)
      issues.push({ item, level: "review", message: missingLabel(required) });
    const preprint = type === "preprint" || isSupportedPreprintDOI(doi) || doi.startsWith("10.48550/arxiv.")
      || (type === "journalArticle" && !doi && /^https?:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf)\//i.test(url) && !fields.publicationTitle);
    includesPreprint ||= preprint;
    const row: Paper = { item, title: fields.title, preprint, publishedDOI: track?.status === "version" ? track.publishedDOI || "" : "" };
    papers.set(key, row);
    if (doi) {
      const id = `${item.libraryID}:${doi}`;
      const other = byDOI.get(id);
      if (other) {
        repeated.add(other);
        repeated.add(row);
        if (hasScientificTitleConflict(other.title, row.title)) {
          conflictingTitles.add(other);
          conflictingTitles.add(row);
        }
      }
      else {
        byDOI.set(id, row);
      }
    }
    if (type !== "journalArticle" || !fields.publicationTitle || preprint)
      continue;
    const abbr = fields.journalAbbreviation ?? read(item, "journalAbbreviation");
    const issn = read(item, "ISSN");
    if (!abbr || !issn)
      continue;
    if (!validISSNs.has(issn))
      validISSNs.set(issn, extractItemISSNs(issn).valid);
    const title = fields.publicationTitle.normalize("NFKC").replace(/\s+/g, " ").toLowerCase();
    const normalized = abbr.normalize("NFKC").replace(/\s+/g, " ").toLowerCase();
    const year = fields.date?.match(/\b\d{4}\b/)?.[0] || "";
    row.journals = validISSNs.get(issn)!.map((id) => {
      const groupKey = [item.libraryID, id, year, title].join(":");
      const group = journals.get(groupKey) || { first: normalized, conflict: false };
      if (group.first !== normalized)
        group.conflict = true;
      journals.set(groupKey, group);
      return group;
    });
  }
  const markVersions = (a: Paper, b?: Paper) => {
    if (!b || a.preprint === b.preprint)
      return;
    const formal = a.preprint ? b : a;
    if (formal.item.itemType === "journalArticle" || formal.item.itemType === "conferencePaper") {
      flags.add(a);
      flags.add(b);
    }
  };
  for (const paper of papers.values()) {
    if (++processed % 500 === 0) {
      await yieldControl();
      signal?.throwIfAborted();
    }
    const { item, publishedDOI } = paper;
    if (paper.journals?.some(group => group.conflict))
      issues.push({ item, level: "fix", message: message("submission-journal-abbr") });
    if (repeated.has(paper))
      issues.push({ item, level: "review", message: message(conflictingTitles.has(paper) ? "submission-conflicting-titles" : "submission-repeated-doi") });
    if (!includesPreprint)
      continue;
    if (publishedDOI && paper.preprint)
      markVersions(paper, byDOI.get(`${item.libraryID}:${normalizeDOI(publishedDOI)}`));
    for (const linkedKey of related(item))
      markVersions(paper, papers.get(`${item.libraryID}:${linkedKey}`));
  }
  for (const { item } of flags)
    issues.push({ item, level: "review", message: message("submission-linked-versions") });
  signal?.throwIfAborted();
  return issues;
}
