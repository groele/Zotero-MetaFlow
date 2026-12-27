import type { IdentifierCandidate, MetadataDecision, ReviewProposal } from "./review-policy";
import type { TransformedData } from "./tool-update-metadata/services/base-service";

import { creatorsAgree, firstCreator, isbnEquivalent, isPlaceholderCreator, normalizeArxiv } from "./review-policy";
import { extractDOIFromUrl, extraWithoutEditorialNotices } from "./tool-update-metadata/identifiers";
import { normalizeDOI, sanitizeWebTitle, titlesAgree } from "./tool-update-metadata/policy";
import { hasScientificTitleConflict, wouldFlattenTitle } from "./tool-update-metadata/scientific-title";

export function hasLocalCorroboration(original: TransformedData, kind?: IdentifierCandidate["kind"]): boolean {
  if (!original.title?.trim())
    return false;
  if (kind === "Title")
    return Boolean(firstCreator(original) || original.publicationTitle?.trim() || original.proceedingsTitle?.trim() || original.url?.trim());
  return Boolean(original.date?.match(/\b\d{4}\b/) || firstCreator(original) || original.publicationTitle?.trim() || original.proceedingsTitle?.trim());
}

/** PDF references and multiple editions are not resolved by candidate order. */
export function automaticIdentifier(candidates: IdentifierCandidate[]): IdentifierCandidate | undefined {
  const unique = [...new Map(candidates.map(candidate => [`${candidate.kind}:${candidate.value}`, candidate])).values()];
  const explicit = unique.filter(candidate => !candidate.excerpt);
  const source = explicit.length ? explicit : unique;
  for (const kind of ["DOI", "arXiv", "PMID", "PMCID", "ISBN", "Title"] as const) {
    const matches = source.filter(candidate => candidate.kind === kind);
    if (!matches.length)
      continue;
    const first = matches[0];
    const equivalent = (candidate: IdentifierCandidate) => kind === "ISBN" ? isbnEquivalent(first.value, candidate.value) : kind === "DOI" ? normalizeDOI(first.value) === normalizeDOI(candidate.value) : kind === "arXiv" ? normalizeArxiv(first.value) === normalizeArxiv(candidate.value) : first.value === candidate.value;
    return matches.every(equivalent) ? first : undefined;
  }
}

/** Unknown free text stays with the existing policy. Negative means an invalid numeric date. */
function publicationPrecision(value: unknown): number {
  const match = typeof value === "string" && value.trim().match(/^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/);
  if (!match)
    return 0;
  const year = Number(match[1]);
  if (!year)
    return -1;
  if (!match[2])
    return 1;
  const month = Number(match[2]);
  if (month < 1 || month > 12)
    return -1;
  if (!match[3])
    return 2;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const last = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  const day = Number(match[3]);
  return day >= 1 && day <= last ? 3 : -1;
}

export function shouldSkipPublicationDate(before: unknown, after: unknown): boolean {
  const next = publicationPrecision(after);
  return next < 0 || (next > 0 && publicationPrecision(before) > next);
}

export function automaticSelection(
  proposal: ReviewProposal,
  overwrite = false,
  repairCreators = false,
  preprintMode: "related" | "in-place" = "related",
): { selection?: MetadataDecision; reason?: "blocked" | "conflict" | "evidence" } {
  if (proposal.blocked)
    return { reason: "blocked" };
  const originalDOI = normalizeDOI(
    proposal.original.DOI
    || extractDOIFromUrl(proposal.original.url || "")
    || (typeof proposal.original.extra === "string" ? extractDOIFromUrl(extraWithoutEditorialNotices(proposal.original.extra)) || "" : ""),
  );
  const returnedDOI = normalizeDOI(proposal.candidate.DOI);
  if (!proposal.preprintURL && originalDOI && returnedDOI && !originalDOI.startsWith("10/") && originalDOI !== returnedDOI)
    return { reason: "conflict" };
  // User authority applies to field differences only after an explicit DOI is verified.
  const verifiedDOI = !proposal.preprintURL && proposal.identifier.kind === "DOI" && !proposal.identifier.excerpt
    && originalDOI && !originalDOI.startsWith("10/") && originalDOI === returnedDOI
    && originalDOI === normalizeDOI(proposal.identifier.value);

  const creatorsEmptyOrPlaceholder = !proposal.original.creators?.length || proposal.original.creators.every(isPlaceholderCreator);
  const titleContaminated = Boolean(proposal.original.title && sanitizeWebTitle(proposal.original.title) !== proposal.original.title && titlesAgree(proposal.original.title, proposal.candidate.title || ""));

  const beforeYear = proposal.original.date?.match(/\b\d{4}\b/)?.[0];
  const afterYear = proposal.candidate.date?.match(/\b\d{4}\b/)?.[0];
  const dateNear = Boolean(beforeYear && afterYear && Math.abs(Number(beforeYear) - Number(afterYear)) <= 1);

  const allowableConflicts = proposal.conflicts.every(field =>
    (field === "title" && titleContaminated)
    || (field === "creators" && creatorsEmptyOrPlaceholder)
    || (field === "date" && dateNear)
    || (overwrite && ["title", "date", "creators"].includes(field)),
  );

  const titleMismatch = proposal.conflicts.includes("title") && !titleContaminated;
  if (proposal.conflicts.length && !(verifiedDOI && (allowableConflicts || (!titleMismatch && !overwrite))))
    return { reason: "conflict" };
  // A title search needs first-author corroboration; a PDF excerpt needs year or author agreement.
  if (proposal.identifier.kind === "Title" || proposal.identifier.excerpt) {
    const beforeYear = proposal.original.date?.match(/\b\d{4}\b/)?.[0];
    const afterYear = proposal.candidate.date?.match(/\b\d{4}\b/)?.[0];
    const author = firstCreator(proposal.original);
    const candidateAuthor = firstCreator(proposal.candidate);
    const firstAuthorMatch = Boolean(author && candidateAuthor && author === candidateAuthor);
    const hasAuthors = Boolean((proposal.original.creators || []).some(c => c && !isPlaceholderCreator(c))
      && (proposal.candidate.creators || []).some(c => c && !isPlaceholderCreator(c)));
    const authorsMatch = hasAuthors && Boolean(firstAuthorMatch || creatorsAgree(proposal.original, proposal.candidate));
    const yearsMatch = Boolean(beforeYear && afterYear && beforeYear === afterYear);
    const localJournal = String(proposal.original.publicationTitle || proposal.original.proceedingsTitle || "").trim();
    const candidateJournal = String(proposal.candidate.publicationTitle || proposal.candidate.proceedingsTitle || "").trim();
    const journalMatch = Boolean(!author && localJournal && candidateJournal && titlesAgree(localJournal, candidateJournal));
    if (!proposal.original.title || !proposal.candidate.title || !titlesAgree(proposal.original.title, proposal.candidate.title))
      return { reason: "evidence" };
    if (proposal.identifier.kind === "Title" ? (!firstAuthorMatch && !journalMatch) : (!yearsMatch && !authorsMatch))
      return { reason: "evidence" };
  }
  const related = Boolean(proposal.preprintURL) && preprintMode !== "in-place";
  // A revived snapshot's local title/date are capture artefacts: adopt the verified record.
  const revived = !!proposal.revival;
  const excluded = new Set<string>(proposal.excludedFields);
  const unallowedConflicts = new Set(allowableConflicts ? [] : proposal.conflicts);
  const fields = new Set(proposal.changes.filter((change) => {
    if (excluded.has(change.field))
      return false;
    if (change.field === "title" && !related && !revived
      && (hasScientificTitleConflict(String(change.before || ""), String(change.after || ""))
        || wouldFlattenTitle(String(change.before || ""), String(change.after || "")))) {
      return false;
    }
    // Guard against unwanted overwrites: unallowed conflict fields cannot be overwritten in blank mode.
    if (unallowedConflicts.has(change.field) && !overwrite) {
      if (change.field === "creators") {
        const beforeList = Array.isArray(change.before) ? change.before : proposal.original.creators || [];
        const hasBefore = beforeList.length > 0 && !beforeList.every(isPlaceholderCreator);
        if (hasBefore)
          return false;
      }
      else if (String(change.before ?? "").trim()) {
        return false;
      }
    }
    if (change.field === "date" && !revived && !proposal.preprintURL
      && shouldSkipPublicationDate(change.before, change.after)) {
      return false;
    }
    if (related || revived || overwrite)
      return true;
    if (change.field === "creators") {
      const beforeList = Array.isArray(change.before) ? change.before : proposal.original.creators || [];
      const hasBefore = beforeList.length > 0 && !beforeList.every(isPlaceholderCreator);
      return repairCreators || !hasBefore;
    }
    if (verifiedDOI && titleContaminated && change.field === "title")
      return true;
    return Array.isArray(change.before) ? !change.before.length : !String(change.before ?? "").trim();
  }).map(change => change.field));

  if (!fields.size && proposal.conflicts.length && !allowableConflicts)
    return { reason: "conflict" };

  return { selection: { proposal, action: related ? "related" : "update", acknowledged: true, fields } };
}
