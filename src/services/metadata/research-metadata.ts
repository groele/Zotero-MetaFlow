// OpenAlex explicit correspondence selection adapted from
// siyuanj/zotero-author-profiles (MIT License, Copyright (c) 2026 siyuanj).
// Heuristic first/last-author guessing is intentionally omitted; verified DOI
// and Zotero creator identity matching are enforced.

import type { AuthorMatchIssue, AuthorMatchMethod } from "../authors/author-signature";
import type { SimpleCreator } from "./creator-disambiguation-format";
import type { OpenAlexAuthorship, OpenAlexWork } from "./tool-update-metadata/services/openalex-service";
import { normalizeValidOrcid } from "../authors/author-lookup";
import { canonicalOpenAlexID, matchPaperAuthors } from "../authors/author-matching";
import { classifyDOI } from "./tool-update-metadata/identifiers";
import { normalizeDOI } from "./tool-update-metadata/policy";

export type { AuthorMatchIssue, AuthorMatchMethod } from "../authors/author-signature";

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
  matchedCreatorIndex?: number;
  matchMethod?: AuthorMatchMethod;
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
  issues?: AuthorMatchIssue[];
  doi: string;
  source: "OpenAlex";
  verifiedAuthorCount: number;
  totalOpenAlexAuthors: number;
  correspondingAuthors: VerifiedAuthorMetadata[];
  authors: VerifiedAuthorMetadata[];
}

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
  return normalizeValidOrcid(raw) || undefined;
}

function isExplicitlyCorresponding(
  authorship: OpenAlexAuthorship,
  correspondingIds: ReadonlySet<string>,
): boolean {
  if (authorship.is_corresponding === true)
    return true;
  if (authorship.is_corresponding === false)
    return false;
  const authorId = canonicalOpenAlexID(authorship.author?.id);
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
      .map(id => canonicalOpenAlexID(id) || "")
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
  context: { expectedDOI?: string; creators?: readonly SimpleCreator[]; includeIssues?: boolean },
): ResearchMetadataExtraction | null {
  if (typeof work?.doi !== "string" || classifyDOI(context.expectedDOI) === "invalid" || classifyDOI(work.doi) === "invalid")
    return null;
  const expectedDOI = normalizeDOI(context.expectedDOI);
  const workDOI = normalizeDOI(work?.doi);
  if (!expectedDOI || !workDOI || workDOI !== expectedDOI)
    return null;

  const creators = context.creators ?? [];
  if (!creators.length)
    return null;

  const authorships = Array.isArray(work?.authorships) ? work.authorships : [];
  if (!authorships.length)
    return null;

  const correspondingIds = new Set(
    (Array.isArray(work?.corresponding_author_ids) ? work.corresponding_author_ids : [])
      .map(id => canonicalOpenAlexID(id) || "")
      .filter(Boolean),
  );

  const verifiedAuthors: VerifiedAuthorMetadata[] = [];
  const { matches, issues } = matchPaperAuthors(creators, authorships);

  for (let index = 0; index < authorships.length; index++) {
    const authorship = authorships[index];
    if (!authorship)
      continue;
    const name = String(authorship.author?.display_name || authorship.raw_author_name || "").trim();
    const match = matches.get(index);
    if (!match)
      continue;

    const explicitCorresponding = isExplicitlyCorresponding(authorship, correspondingIds);
    verifiedAuthors.push({
      name,
      matchedCreator: match.creator.label,
      matchedCreatorIndex: match.creator.index,
      matchMethod: match.method,
      position: index + 1,
      authorCount: authorships.length,
      isCorresponding: explicitCorresponding,
      explicitCorresponding,
      openAlexID: canonicalOpenAlexID(authorship.author?.id) ? String(authorship.author?.id).trim() : undefined,
      orcid: normalizeOrcidId(authorship.author?.orcid),
      affiliations: extractPerAuthorAffiliations(authorship),
    });
  }

  if (!verifiedAuthors.length && (!context.includeIssues || !issues.length))
    return null;

  return {
    doi: workDOI,
    ...(issues.length && { issues }),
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
