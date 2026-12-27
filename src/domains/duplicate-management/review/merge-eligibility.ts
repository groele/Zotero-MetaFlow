import type { TransformedData } from "../../../services/metadata/tool-update-metadata/services/base-service";
import type { DuplicateRecord } from "./duplicate-matching";
import { firstCreator, normalizeArxiv, normalizeISBN } from "../../../services/metadata/review-policy";
import { normalizeDOI } from "../../../services/metadata/tool-update-metadata/policy";
import { hasScientificTitleConflict } from "../../../services/metadata/tool-update-metadata/scientific-title";
import { normalizedTitle, titlesAgree } from "../../../services/metadata/tool-update-metadata/title-match";

export function bookIdentity(data: TransformedData): string {
  if (data.itemType !== "book" && data.itemType !== "bookSection")
    return "";
  const isbn = normalizeISBN(data.ISBN?.match(/(?:97[89][ -]?)?(?:\d[ -]?){9}[\dX]/i)?.[0] ?? "");
  return isbn.length === 10 ? `978${isbn.slice(0, 9)}` : isbn.slice(0, 12);
}

function chapterPages(value?: string) {
  return value?.replace(/\s+/g, "").replace(/[–—−]/g, "-").toLowerCase() || "";
}

/** Independent of the reason a pair was found. A blank identifier never bridges two different ones. */
export function compatibleIdentities(records: readonly DuplicateRecord[]): boolean {
  if (records.length < 2)
    return false;
  const first = records[0];
  const chapter = first.data.itemType === "bookSection";
  const title = chapter ? normalizedTitle(first.data.title) : "";
  const ids = new Map<string, string>();
  const accept = (key: string, value?: string) => {
    if (!value)
      return true;
    const previous = ids.get(key);
    if (previous)
      return previous === value;
    ids.set(key, value);
    return true;
  };
  const titles = new Set<string>();
  let sameAuthor = true;
  let samePages = true;
  let sameDOI = true;
  const prep = first.preprint;
  for (const record of records) {
    const data = record.data;
    if (record.libraryID !== first.libraryID || record.preprint !== prep || chapter !== (data.itemType === "bookSection"))
      return false;
    const doi = normalizeDOI(data.DOI);
    if (!accept("doi", doi) || !accept("isbn", bookIdentity(data))
      || !accept("arxiv", normalizeArxiv(data.url || "")) || !accept("arxiv", normalizeArxiv(data.DOI || ""))) {
      return false;
    }
    for (const m of (data.extra || "").matchAll(/^[ \t]*(DOI|arXiv)[ \t]*:[ \t]*(\S+)/gim)) {
      const field = m[1].toLowerCase();
      if (!accept(field, field === "doi" ? normalizeDOI(m[2]) : normalizeArxiv(m[2])))
        return false;
    }
    for (const m of (data.extra || "").matchAll(/^[ \t]*(PMID|PMCID)[ \t]*[:#][ \t]*((?:PMC)?\d{4,10})\b/gim)) {
      if (!accept(m[1].toLowerCase(), m[2].toUpperCase()))
        return false;
    }
    if (data.title && !titles.has(data.title)) {
      // Bound unusually large groups of distinct titles, even if linked through a blank record.
      if (titles.size >= 16)
        return false;
      for (const known of titles) {
        if (hasScientificTitleConflict(known, data.title) || !titlesAgree(known, data.title))
          return false;
      }
      titles.add(data.title);
    }
    if (chapter) {
      if (!title || normalizedTitle(data.title) !== title)
        return false;
      const author = firstCreator(data);
      const pages = chapterPages(data.pages);
      if (!accept("author", author) || !accept("pages", pages))
        return false;
      sameDOI &&= !!doi;
      sameAuthor &&= !!author;
      samePages &&= !!pages;
    }
  }
  return !chapter || sameDOI || sameAuthor || samePages;
}
