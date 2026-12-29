import type { Identifiers } from "./identifiers";
import { extractArxivID } from "../preprint-status";
import { extractIdentifiers } from "./identifiers";
import { parsePaperID } from "./services/semantic-scholar-service";

export function escapeHTML(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  "&quot;": "\"",
  "&#039;": "'",
  "&apos;": "'",
  "&lt;": "<",
  "&gt;": ">",
  "&nbsp;": " ",
  "&mdash;": "—",
  "&ndash;": "–",
  "&hellip;": "…",
  "&lsquo;": "‘",
  "&rsquo;": "’",
  "&ldquo;": "“",
  "&rdquo;": "”",
};

const HTML_ENTITY_RE = /&(?:#(\d+)|#x([0-9a-f]+)|quot|apos|lt|gt|nbsp|mdash|ndash|hellip|lsquo|rsquo|ldquo|rdquo);/gi;
const TLDR_METAFLOW_BLOCK_RE = /<div\s(?:[^>]*\s)?data-metaflow-tldr\b[^>]*>[\s\S]*?<\/div>/i;
const DEDICATED_TLDR_HEADING_RE = /^\s*(?:<div[^>]*>\s*)?<(?:h[1-6]|strong|b|p)[^>]*>\s*(?:<(?:strong|b)[^>]*>\s*)?(?:💡\s*)?(?:TL;?DR|撷论)(?:\s*\([^)]*\))?\s*(?:[:：]|<\/(?:strong|b|h[1-6])>)/i;

export function unescapeHTML(str: string): string {
  return str
    .replace(HTML_ENTITY_RE, (match, dec?: string, hex?: string) => {
      if (dec) {
        const code = Number.parseInt(dec, 10);
        return code > 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : match;
      }
      if (hex) {
        const code = Number.parseInt(hex, 16);
        return code > 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : match;
      }
      return NAMED_HTML_ENTITIES[match.toLowerCase()] ?? match;
    })
    .replace(/&amp;/g, "&");
}

export function isDedicatedTLDRNoteContent(noteContent: string): boolean {
  if (!noteContent)
    return false;
  return (
    TLDR_METAFLOW_BLOCK_RE.test(noteContent)
    || noteContent.includes("TL;DR (Semantic Scholar)")
    || noteContent.includes("TL;DR 核心论点")
    || DEDICATED_TLDR_HEADING_RE.test(noteContent)
    || /^(?:💡\s*)?(?:TL;?DR|撷论)\s*[:：]/i.test(noteContent.trim())
  );
}

export function upsertTLDRBlockInNoteHtml(existingHtml: string, blockHtml: string): string {
  if (TLDR_METAFLOW_BLOCK_RE.test(existingHtml))
    return existingHtml.replace(TLDR_METAFLOW_BLOCK_RE, () => blockHtml);
  return blockHtml;
}

export function stripTLDRBlockFromNoteHtml(existingHtml: string): { remainingHtml: string; shouldErase: boolean } {
  if (TLDR_METAFLOW_BLOCK_RE.test(existingHtml)) {
    const remainingHtml = existingHtml.replace(TLDR_METAFLOW_BLOCK_RE, "").trim();
    const visibleText = remainingHtml.replace(/<[^>]+>/g, "").replace(/&nbsp;/gi, " ").trim();
    const hasEmbeddedMedia = /<(?:img|table|hr|iframe)\b/i.test(remainingHtml);
    if (visibleText || hasEmbeddedMedia)
      return { remainingHtml, shouldErase: false };
  }
  return { remainingHtml: "", shouldErase: true };
}

export function extractTLDRFromExtra(extra: string): string | undefined {
  if (!extra)
    return undefined;
  for (const line of extra.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (/^(?:💡\s*)?(?:TL;?DR|撷论)\s*[:：]/i.test(trimmed)) {
      const colonMatch = trimmed.match(/[:：]/);
      if (colonMatch && typeof colonMatch.index === "number") {
        const val = trimmed.slice(colonMatch.index + 1).trim();
        if (val)
          return val;
      }
    }
  }
  return undefined;
}

export function extractTLDRFromNote(noteContent: string): string | undefined {
  if (!isDedicatedTLDRNoteContent(noteContent))
    return undefined;

  const metaflowBlock = noteContent.match(TLDR_METAFLOW_BLOCK_RE)?.[0] ?? noteContent;
  const bqMatch = metaflowBlock.match(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/i);
  if (bqMatch)
    return unescapeHTML(bqMatch[1].replace(/<[^>]+>/g, "").trim());

  const pMatch = metaflowBlock.match(/<p[^>]*>([\s\S]*?)<\/p>/gi);
  if (pMatch && pMatch.length > 1)
    return unescapeHTML(pMatch[pMatch.length - 1].replace(/<[^>]+>/g, "").trim());

  const plain = metaflowBlock.replace(/<[^>]+>/g, "").replace(/(?:💡\s*)?(?:TL;?DR|撷论)[^\n:：]*[:：]\s*/i, "").trim();
  return unescapeHTML(plain);
}

const tldrItemCache = new WeakMap<Zotero.Item, { cacheKey: string; value: string | undefined }>();
let tldrNoteMutationEpoch = 0;

export function bumpTLDRNoteMutationEpoch(): void {
  tldrNoteMutationEpoch++;
}

export function extractTLDRFromItem(item: Zotero.Item): string | undefined {
  if (!item)
    return undefined;
  if (typeof item.isRegularItem === "function" && !item.isRegularItem())
    return undefined;
  const extra = typeof item.getField === "function" ? String(item.getField("extra") || "") : "";
  const canReadNotes = typeof item.getNotes === "function" && typeof Zotero !== "undefined" && Boolean(Zotero.Items?.get);
  const noteIDs = canReadNotes ? item.getNotes() : [];
  let cacheKey = `${extra}\0${tldrNoteMutationEpoch}`;
  let reusable = true;
  for (const id of noteIDs) {
    const note = Zotero.Items.get(id);
    // Unsynced notes can change without changing either length or version.
    // Parse them once on demand and never retain the raw note in the key.
    if (!note || !(note.version > 0)) {
      reusable = false;
      break;
    }
    cacheKey += `|${id}:${note.version}:${note.deleted ? 1 : 0}`;
  }
  if (reusable && typeof item === "object") {
    const cached = tldrItemCache.get(item);
    if (cached && cached.cacheKey === cacheKey)
      return cached.value;
  }

  let resolved: string | undefined;
  if (canReadNotes) {
    let fallbackNote: string | undefined;
    for (const id of noteIDs) {
      const note = Zotero.Items.get(id);
      if (note && !note.deleted && typeof note.getNote === "function") {
        const rawNote = note.getNote();
        if (rawNote.includes("data-metaflow-tldr") || rawNote.includes("Semantic Scholar")) {
          const fromNote = extractTLDRFromNote(rawNote);
          if (fromNote) {
            resolved = fromNote;
            break;
          }
        }
        else if (!fallbackNote) {
          const fromNote = extractTLDRFromNote(rawNote);
          if (fromNote)
            fallbackNote = fromNote;
        }
      }
    }
    if (!resolved && fallbackNote)
      resolved = fallbackNote;
  }
  if (!resolved && extra) {
    resolved = extractTLDRFromExtra(extra);
  }
  if (reusable && typeof item === "object")
    tldrItemCache.set(item, { cacheKey, value: resolved });
  else if (typeof item === "object")
    tldrItemCache.delete(item);
  return resolved;
}

export function resolvePaperIDForTLDR(item: Zotero.Item, identifiers?: Partial<Identifiers>): string | undefined {
  if (identifiers?.SemanticScholarID)
    return parsePaperID("SemanticScholarID", identifiers.SemanticScholarID);
  if (identifiers?.DOI)
    return parsePaperID("DOI", identifiers.DOI);
  if (identifiers?.arXiv)
    return parsePaperID("arXiv", identifiers.arXiv);
  if (identifiers?.PMID)
    return parsePaperID("PMID", identifiers.PMID);
  if (identifiers?.PMCID)
    return parsePaperID("PMCID", identifiers.PMCID);

  if (item && typeof item.getField === "function") {
    try {
      const extracted = extractIdentifiers(item);
      if (extracted.SemanticScholarID)
        return parsePaperID("SemanticScholarID", extracted.SemanticScholarID);
      if (extracted.DOI)
        return parsePaperID("DOI", extracted.DOI);
      if (extracted.arXiv)
        return parsePaperID("arXiv", extracted.arXiv);
      if (extracted.PMID)
        return parsePaperID("PMID", extracted.PMID);
      if (extracted.PMCID)
        return parsePaperID("PMCID", extracted.PMCID);
    }
    catch {
      // Fallback to basic field access if extractIdentifiers throws
    }

    const doi = String(item.getField("DOI") || "").trim();
    if (doi)
      return parsePaperID("DOI", doi);

    const arxiv = extractArxivID(item);
    if (arxiv)
      return parsePaperID("arXiv", arxiv);
  }

  return undefined;
}

export function findExistingTLDRNote(item: Zotero.Item): Zotero.Item | null {
  if (typeof item.getNotes !== "function" || typeof Zotero === "undefined" || !Zotero.Items?.get)
    return null;
  const noteIDs = item.getNotes();
  let legacyFallback: Zotero.Item | null = null;
  for (const id of noteIDs) {
    const note = Zotero.Items.get(id);
    if (note && !note.deleted && typeof note.getNote === "function") {
      const content = String(note.getNote() || "");
      if (TLDR_METAFLOW_BLOCK_RE.test(content))
        return note;
      if (!legacyFallback && isDedicatedTLDRNoteContent(content))
        legacyFallback = note;
    }
  }
  return legacyFallback;
}
