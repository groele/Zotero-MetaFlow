import { hasEnabledJournalMetrics } from "../journals/journal-permissions";
import { getPref } from "../preferences/prefs";
import { normalizeArxiv } from "./review-policy";
import { isSnapshotItem } from "./snapshot-reviver";

export function extractArxivID(item?: Zotero.Item): string | undefined {
  if (!item || !item.isRegularItem())
    return undefined;
  const doi = String(item.getField("DOI") || "");
  const url = String(item.getField("url") || "");
  const extra = String(item.getField("extra") || "");
  let archiveID = "";
  try {
    archiveID = String(item.getField("archiveID" as any) || "");
  }
  catch {
    archiveID = "";
  }
  for (const candidate of [doi, url, archiveID]) {
    const norm = normalizeArxiv(candidate);
    if (norm)
      return norm;
  }
  const allText = `${doi}\n${url}\n${extra}\n${archiveID}`;
  const match = allText.match(/(?:arxiv\.org\/(?:abs|pdf|html)\/|(?:doi:|https?:\/\/doi\.org\/)?10\.48550\/arxiv\.|arxiv:\s*)((?:\d{4}\.\d{4,5}|[a-z.-]+\/\d{7})(?:v\d+)?)/i);
  if (match)
    return match[1].toLowerCase();
  if (archiveID && /^(?:\d{4}\.\d{4,5}|[a-z.-]+\/\d{7})(?:v\d+)?$/i.test(archiveID.trim()))
    return archiveID.trim().toLowerCase();
  return undefined;
}

const PREPRINT_DOI_RE = /\b(10\.(?:1101\/[0-9a-z.-]+|26434\/chemrxiv[-.][a-z0-9-]+|21203\/rs\.3\.rs-\d+|2139\/ssrn\.\d+|312(?:19|23|34|35)\/osf\.io\/[a-z0-9]+|20944\/preprints\d+\.\d+))\b/i;

function stripPreprintVersionSuffix(doi: string): string {
  return doi.replace(/[-/.]?v\d+$/i, "").toLowerCase();
}

export function normalizePreprintDOI(rawDoi: string): string {
  const match = rawDoi.trim().match(PREPRINT_DOI_RE);
  return match ? stripPreprintVersionSuffix(match[1]) : "";
}

const PREPRINT_PUB_RE = /^(?:biorxiv|medrxiv|chemrxiv|research\s*square|ssrn|osf\s*preprints|psyarxiv|socarxiv|eartharxiv|preprints(?:\.org)?)(?:\.org)?$/i;

export function isSupportedPreprintDOI(rawDoi?: string): boolean {
  return Boolean(rawDoi && PREPRINT_DOI_RE.test(rawDoi));
}

export function detectPreprintPlatformLabel(doiOrArxiv?: string): string {
  if (!doiOrArxiv)
    return "Preprint";
  const lower = doiOrArxiv.toLowerCase();
  if (!lower.startsWith("10.") || lower.startsWith("10.48550/arxiv."))
    return "arXiv Preprint";
  if (lower.startsWith("10.1101/"))
    return "bioRxiv / medRxiv Preprint";
  if (lower.startsWith("10.26434/"))
    return "ChemRxiv Preprint";
  if (lower.startsWith("10.21203/"))
    return "Research Square Preprint";
  if (lower.startsWith("10.2139/"))
    return "SSRN Preprint";
  if (/^10\.312(?:19|23|34|35)\//.test(lower))
    return "OSF Preprint";
  if (lower.startsWith("10.20944/"))
    return "Preprints.org";
  return "Preprint";
}

function hasLinkedFormalPublication(item: Zotero.Item): boolean {
  const relatedKeys: string[] = Array.isArray((item as any).relatedItems) ? (item as any).relatedItems : [];
  if (!relatedKeys.length || typeof Zotero === "undefined" || typeof Zotero.Items?.getByLibraryAndKey !== "function")
    return false;
  for (const key of relatedKeys) {
    try {
      const related = Zotero.Items.getByLibraryAndKey(item.libraryID, key);
      if (
        related
        && !related.deleted
        && typeof related.isRegularItem === "function"
        && related.isRegularItem()
        && ["journalArticle", "conferencePaper"].includes(related.itemType)
      ) {
        const relDoi = String(related.getField("DOI") || "").trim();
        if (relDoi && !/^10\.48550\/arxiv\./i.test(relDoi) && !PREPRINT_DOI_RE.test(relDoi))
          return true;
      }
    }
    catch {
      // Ignore unresolvable relation keys
    }
  }
  return false;
}

export function extractPreprintDOI(item?: Zotero.Item): string | undefined {
  if (!item || !item.isRegularItem())
    return undefined;
  const doi = String(item.getField("DOI") || "");
  const url = String(item.getField("url") || "");
  const extra = String(item.getField("extra") || "");
  const allText = `${doi}\n${url}\n${extra}`;
  const match = allText.match(PREPRINT_DOI_RE);
  return match ? stripPreprintVersionSuffix(match[1]) : undefined;
}

export function isUnconvertedArxivPreprint(item?: Zotero.Item): boolean {
  if (!item || !item.isRegularItem())
    return false;
  const arxivID = extractArxivID(item);
  if (!arxivID)
    return false;
  const extra = String(item.getField("extra") || "");
  if (extra.includes("MetaFlow preprint") || hasLinkedFormalPublication(item))
    return false;
  if (item.itemType === "preprint")
    return true;
  const doi = String(item.getField("DOI") || "");
  const publication = String(item.getField(item.itemType === "conferencePaper" ? "proceedingsTitle" : "publicationTitle") || "").trim();
  const isArxivDOI = /^10\.48550\/arxiv\./i.test(doi);
  const isArxivPub = !publication || /^(?:arxiv|corr)(?:\.org)?$/i.test(publication) || publication.toLowerCase().includes("arxiv preprint");
  return isArxivDOI || isArxivPub;
}

export function isUnconvertedBiorxivPreprint(item?: Zotero.Item): boolean {
  if (!item || !item.isRegularItem())
    return false;
  const preprintDOI = extractPreprintDOI(item);
  if (!preprintDOI)
    return false;
  const extra = String(item.getField("extra") || "");
  if (extra.includes("MetaFlow preprint") || hasLinkedFormalPublication(item))
    return false;
  if (item.itemType === "preprint")
    return true;
  const doi = String(item.getField("DOI") || "");
  const publication = String(item.getField(item.itemType === "conferencePaper" ? "proceedingsTitle" : "publicationTitle") || "").trim();
  const isPreprintDOI = PREPRINT_DOI_RE.test(doi);
  const isPreprintPub = !publication || PREPRINT_PUB_RE.test(publication);
  return isPreprintDOI || isPreprintPub;
}

export function isUnrevivedSnapshot(item?: Zotero.Item): boolean {
  if (!item || !isSnapshotItem(item))
    return false;
  if (!getPref("workflow.reviveSnapshots" as any, true))
    return false;
  if (typeof item.getField === "function") {
    const extra = String(item.getField("extra") || "");
    if (extra.includes("MetaFlow revived from"))
      return false;
    const url = String(item.getField("url") || "").trim();
    if (url)
      return true;
  }
  if (typeof item.getAttachments === "function") {
    const atts = item.getAttachments();
    if (Array.isArray(atts) && atts.length > 0)
      return true;
  }
  return false;
}

export function supportsRankings(item?: Zotero.Item) {
  return Boolean(item?.isRegularItem() && ["journalArticle", "conferencePaper"].includes(item.itemType));
}

export function supportsSection(item?: Zotero.Item): boolean {
  return Boolean(
    item && getPref("insights.showPane", true) && (
      isUnconvertedArxivPreprint(item)
      || isUnconvertedBiorxivPreprint(item)
      || isUnrevivedSnapshot(item)
      || (supportsRankings(item) && hasEnabledJournalMetrics())
    ),
  );
}
