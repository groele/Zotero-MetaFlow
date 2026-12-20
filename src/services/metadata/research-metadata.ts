// OpenAlex explicit correspondence selection adapted from
// siyuanj/zotero-author-profiles (MIT License, Copyright (c) 2026 siyuanj).
// Heuristic first/last-author guessing is intentionally omitted; verified DOI
// and Zotero creator identity matching are enforced.

import type { SimpleCreator } from "./creator-disambiguation-format";
import type { OpenAlexAuthorship, OpenAlexWork } from "./tool-update-metadata/services/openalex-service";
import { creatorsCompatibleForDisambiguation } from "./creator-disambiguation-format";
import { isPlaceholderCreator, normalizeDOI } from "./tool-update-metadata/policy";

export interface AuthorAffiliation {
  name: string;
  countryCode?: string;
  ror?: string;
  source: "institution" | "raw";
}

export interface OpenAlexCorrespondenceCandidate {
  source: "OpenAlex";
  name: string;
  isCorresponding: boolean;
  explicitCorresponding: boolean;
  position: number;
  authorCount: number;
  openAlexID?: string;
  orcid?: string;
  authorship: OpenAlexAuthorship;
}

export interface VerifiedAuthorMetadata {
  name: string;
  matchedCreator: string;
  position: number;
  authorCount: number;
  isCorresponding: boolean;
  explicitCorresponding: boolean;
  openAlexID?: string;
  orcid?: string;
  affiliations: AuthorAffiliation[];
}

export interface ResearchMetadataExtraction {
  doi: string;
  source: "OpenAlex";
  verifiedAuthorCount: number;
  totalOpenAlexAuthors: number;
  correspondingAuthors: VerifiedAuthorMetadata[];
  authors: VerifiedAuthorMetadata[];
}

const ORCID_ID_RE = /\b(\d{4}-\d{4}-\d{4}-\d{3}[\dX])\b/i;

function foldDiacritics(value: string): string {
  return value.normalize("NFKD").replace(/\p{Diacritic}/gu, "");
}

/**
 * Normalizes an author name for deduplication and identity comparison.
 * Adapted from siyuanj/zotero-author-profiles normalizeName (MIT License).
 */
export function normalizeAuthorName(name: unknown): string {
  return foldDiacritics(String(name || ""))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function normalizeOrcidId(raw?: string | null): string | undefined {
  if (!raw)
    return undefined;
  const match = String(raw).match(ORCID_ID_RE);
  return match ? match[1].toUpperCase() : undefined;
}

function splitDisplayName(displayName: string): SimpleCreator | null {
  const cleaned = displayName.trim().replace(/\s+/g, " ");
  if (!cleaned)
    return null;
  if (cleaned.includes(",")) {
    const [last, ...rest] = cleaned.split(",").map(part => part.trim());
    return last ? { firstName: rest.join(" "), lastName: last } : null;
  }
  const parts = cleaned.split(" ");
  if (parts.length >= 2) {
    const lastName = parts.pop()!;
    return { firstName: parts.join(" "), lastName };
  }
  return { firstName: "", lastName: cleaned };
}

function foldCreator(creator: SimpleCreator): SimpleCreator {
  return {
    firstName: foldDiacritics(String(creator.firstName || "")).trim(),
    lastName: foldDiacritics(String(creator.lastName || "")).trim(),
    name: creator.name ? foldDiacritics(String(creator.name)).trim() : undefined,
    creatorType: creator.creatorType,
    fieldMode: creator.fieldMode,
  };
}

function formatCreatorLabel(creator: SimpleCreator): string {
  if (creator.name?.trim())
    return creator.name.trim();
  return [creator.firstName?.trim(), creator.lastName?.trim()].filter(Boolean).join(" ").trim();
}

function isVerifiedAuthorCreator(creator: SimpleCreator): boolean {
  if (!creator || isPlaceholderCreator(creator))
    return false;
  if (creator.creatorType && creator.creatorType !== "author")
    return false;
  return Boolean(formatCreatorLabel(creator));
}

function creatorMatchesCandidateName(local: SimpleCreator, candidateName: string): boolean {
  const normCand = normalizeAuthorName(candidateName);
  if (!normCand)
    return false;

  const localFull = normalizeAuthorName(formatCreatorLabel(local));
  if (localFull && localFull === normCand)
    return true;

  if (local.firstName && local.lastName) {
    const reversed = normalizeAuthorName(`${local.lastName} ${local.firstName}`);
    if (reversed && reversed === normCand)
      return true;
  }

  const localStruct = local.lastName
    ? foldCreator(local)
    : splitDisplayName(foldDiacritics(String(local.name || "")));
  const candStruct = splitDisplayName(foldDiacritics(candidateName));
  if (!localStruct?.lastName || !candStruct?.lastName)
    return false;

  // Reject single-character surname-only matches when no given name can disambiguate.
  if ((!localStruct.firstName || !candStruct.firstName) && localStruct.lastName.trim().length < 2)
    return false;

  if (creatorsCompatibleForDisambiguation(localStruct, candStruct))
    return true;

  // Support CJK/Western order swaps when both given and family tokens are complete.
  if (localStruct.firstName && candStruct.firstName) {
    const swappedCandidate: SimpleCreator = { firstName: candStruct.lastName, lastName: candStruct.firstName };
    return creatorsCompatibleForDisambiguation(localStruct, swappedCandidate);
  }

  return false;
}

function matchAuthorshipToCreator(
  authorship: OpenAlexAuthorship,
  creators: readonly SimpleCreator[],
): string | undefined {
  const names = [
    String(authorship.author?.display_name || "").trim(),
    String(authorship.raw_author_name || "").trim(),
  ].filter(Boolean);
  if (!names.length)
    return undefined;

  for (const creator of creators) {
    if (names.some(name => creatorMatchesCandidateName(creator, name)))
      return formatCreatorLabel(creator);
  }
  return undefined;
}

function isExplicitlyCorresponding(
  authorship: OpenAlexAuthorship,
  correspondingIds: ReadonlySet<string>,
): boolean {
  if (authorship.is_corresponding === true)
    return true;
  if (authorship.is_corresponding === false)
    return false;
  const authorId = String(authorship.author?.id || "").trim();
  return Boolean(authorId && correspondingIds.has(authorId));
}

function extractPerAuthorAffiliations(authorship: OpenAlexAuthorship): AuthorAffiliation[] {
  const affiliations: AuthorAffiliation[] = [];
  const seen = new Set<string>();

  if (Array.isArray(authorship.institutions)) {
    for (const inst of authorship.institutions) {
      const name = String(inst?.display_name || "").trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key))
        continue;
      seen.add(key);
      affiliations.push({
        name,
        countryCode: String(inst?.country_code || "").trim().toUpperCase() || undefined,
        ror: String(inst?.ror || "").trim() || undefined,
        source: "institution",
      });
    }
  }

  if (!affiliations.length && Array.isArray(authorship.raw_affiliation_strings)) {
    for (const raw of authorship.raw_affiliation_strings) {
      const name = String(raw || "").replace(/\s+/g, " ").trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key))
        continue;
      seen.add(key);
      affiliations.push({
        name,
        source: "raw",
      });
    }
  }

  return affiliations;
}

/**
 * Selects corresponding authors strictly from OpenAlex explicit flags without
 * guessing first or last authors. Adapted from siyuanj/zotero-author-profiles
 * selectCorrespondingAuthors (MIT License).
 */
export function selectExplicitOpenAlexCorresponding(
  work: OpenAlexWork | null | undefined,
): OpenAlexCorrespondenceCandidate[] {
  const authorships = Array.isArray(work?.authorships) ? work.authorships : [];
  if (!authorships.length)
    return [];

  const correspondingIds = new Set(
    (Array.isArray(work?.corresponding_author_ids) ? work.corresponding_author_ids : [])
      .map(id => String(id || "").trim())
      .filter(Boolean),
  );

  const candidates: OpenAlexCorrespondenceCandidate[] = [];
  const seenNames = new Set<string>();

  for (let index = 0; index < authorships.length; index++) {
    const authorship = authorships[index];
    if (!authorship || !isExplicitlyCorresponding(authorship, correspondingIds))
      continue;
    const name = String(authorship.author?.display_name || authorship.raw_author_name || "").trim();
    const key = normalizeAuthorName(name || authorship.raw_author_name);
    if (!key || seenNames.has(key))
      continue;
    seenNames.add(key);
    candidates.push({
      source: "OpenAlex",
      name,
      isCorresponding: true,
      explicitCorresponding: true,
      position: index + 1,
      authorCount: authorships.length,
      openAlexID: String(authorship.author?.id || "").trim() || undefined,
      orcid: normalizeOrcidId(authorship.author?.orcid),
      authorship,
    });
  }

  return candidates;
}

export function extractResearchMetadataFromOpenAlex(
  work: OpenAlexWork | null | undefined,
  context: { expectedDOI?: string; creators?: readonly SimpleCreator[] },
): ResearchMetadataExtraction | null {
  const expectedDOI = normalizeDOI(context.expectedDOI);
  const workDOI = normalizeDOI(work?.doi);
  if (!expectedDOI || !workDOI || workDOI !== expectedDOI)
    return null;

  const creators = (context.creators || []).filter(isVerifiedAuthorCreator);
  if (!creators.length)
    return null;

  const authorships = Array.isArray(work?.authorships) ? work.authorships : [];
  if (!authorships.length)
    return null;

  const correspondingIds = new Set(
    (Array.isArray(work?.corresponding_author_ids) ? work.corresponding_author_ids : [])
      .map(id => String(id || "").trim())
      .filter(Boolean),
  );

  const verifiedAuthors: VerifiedAuthorMetadata[] = [];
  const seenNames = new Set<string>();

  for (let index = 0; index < authorships.length; index++) {
    const authorship = authorships[index];
    if (!authorship)
      continue;
    const name = String(authorship.author?.display_name || authorship.raw_author_name || "").trim();
    const key = normalizeAuthorName(name);
    if (!key || seenNames.has(key))
      continue;
    const matchedCreator = matchAuthorshipToCreator(authorship, creators);
    if (!matchedCreator)
      continue;

    seenNames.add(key);
    const explicitCorresponding = isExplicitlyCorresponding(authorship, correspondingIds);
    verifiedAuthors.push({
      name,
      matchedCreator,
      position: index + 1,
      authorCount: authorships.length,
      isCorresponding: explicitCorresponding,
      explicitCorresponding,
      openAlexID: String(authorship.author?.id || "").trim() || undefined,
      orcid: normalizeOrcidId(authorship.author?.orcid),
      affiliations: extractPerAuthorAffiliations(authorship),
    });
  }

  if (!verifiedAuthors.length)
    return null;

  return {
    doi: workDOI,
    source: "OpenAlex",
    verifiedAuthorCount: verifiedAuthors.length,
    totalOpenAlexAuthors: authorships.length,
    correspondingAuthors: verifiedAuthors.filter(author => author.explicitCorresponding),
    authors: verifiedAuthors,
  };
}

function formatAuthorWithAffiliations(author: VerifiedAuthorMetadata): string {
  return author.affiliations.length
    ? `${author.name} (${author.affiliations.slice(0, 2).map(aff => aff.name).join("; ")})`
    : author.name;
}

export function formatResearchMetadataSummary(extraction: ResearchMetadataExtraction | null): string {
  if (!extraction)
    return "";
  const parts: string[] = [];
  if (extraction.correspondingAuthors.length)
    parts.push(`Corresponding: ${extraction.correspondingAuthors.map(formatAuthorWithAffiliations).join(", ")}`);
  const affiliatedAuthors = extraction.authors.filter(author => author.affiliations.length > 0);
  if (affiliatedAuthors.length) {
    const nonCorrAffiliated = affiliatedAuthors.filter(author => !author.explicitCorresponding);
    if (nonCorrAffiliated.length) {
      const more = nonCorrAffiliated.length > 4 ? ` +${nonCorrAffiliated.length - 4}` : "";
      parts.push(`Affiliations: ${nonCorrAffiliated.slice(0, 4).map(formatAuthorWithAffiliations).join("; ")}${more}`);
    }
    else if (!extraction.correspondingAuthors.length) {
      parts.push(`Affiliations: ${affiliatedAuthors.slice(0, 4).map(formatAuthorWithAffiliations).join("; ")}`);
    }
  }
  return parts.join(" · ");
}
