import type { AuthorMatchIssue, ResearchMetadataExtraction, VerifiedAuthorMetadata } from "../metadata/research-metadata";
import type { OpenAlexWork } from "../metadata/tool-update-metadata/services/openalex-service";
import type { ResolvedTimelineView } from "../publication-timeline/timeline-types";
import type { PrimaryCreatorOptions, RawCreatorLike } from "./primary-creators";
import { extractResearchMetadataFromOpenAlex, normalizeAuthorName } from "../metadata/research-metadata";
import { classifyDOI } from "../metadata/tool-update-metadata/identifiers";
import { normalizeDOI } from "../metadata/tool-update-metadata/policy";
import { getPref } from "../preferences/prefs";
import { diffCalendarDays } from "../publication-timeline/dates";
import { readServiceCache } from "../storage/service-cache-storage";
import { normalizeValidOrcid } from "./author-lookup";
import { isGroupSignature, signatureText } from "./author-signature";
import { creatorRole, filterPrimaryCreators, formatCompactAuthorLabel, isCJKName } from "./primary-creators";

export type CycleSpanKind = "exact" | "fallback" | "missing" | "invalid";

export interface PaperCycleClassification {
  exactCycleDays: number | null;
  cycleKind: CycleSpanKind;
}

export interface CanonicalPaperAuthor {
  key: string;
  displayName: string;
  rawIndex: number;
  ambiguous?: boolean;
  matchIssue?: AuthorMatchIssue["reason"];
  collective?: boolean;
  role?: string;
}

export interface CachedAuthorResearch extends ResearchMetadataExtraction {
  cacheExpiresAt?: number;
}

export interface VerifiedPaperAttribution {
  source: "OpenAlex";
  matchedByKey: Map<string, VerifiedAuthorMetadata>;
  verifiedCorrespondingKeys: Set<string>;
}

const DEFAULT_POLITE_EMAIL = "gro_ele@163.com";

export function normalizeAuthorIdentityKey(creator: RawCreatorLike, displayName?: string): string {
  const formatted = displayName ?? formatCompactAuthorLabel(creator, "full");
  if (!formatted)
    return "";
  if (isCJKName(formatted)) {
    const compact = formatted.replace(/\s+/g, "");
    return normalizeAuthorName(compact);
  }
  const first = String(creator.firstName || "").trim();
  const last = String(creator.lastName || "").trim();
  if (first && last) {
    const tokens = [first, last].map(normalizeAuthorName).filter(Boolean).sort();
    if (tokens.length === 2)
      return tokens.join("|");
  }
  const normalized = normalizeAuthorName(formatted);
  return normalized ? normalized.split(" ").filter(Boolean).sort().join("|") : "";
}

export function pickPreferredAuthorDisplayName(current: string, candidate: string): string {
  if (!current)
    return candidate;
  if (!candidate)
    return current;
  const currentHasFull = /\b[a-z]{2,}\b/i.test(current) && !/\b[A-Z]\.?$/.test(current);
  const candidateHasFull = /\b[a-z]{2,}\b/i.test(candidate) && !/\b[A-Z]\.?$/.test(candidate);
  if (candidateHasFull && !currentHasFull)
    return candidate;
  return candidate.length > current.length && candidateHasFull === currentHasFull ? candidate : current;
}

/**
 * Extracts per-paper deduplicated primary authors using the shared primary-creator rules.
 * Editors and other secondary creator roles are ignored unless declared primary for the itemType.
 */
export function extractDedupedPaperAuthors(
  creators: readonly RawCreatorLike[] | null | undefined,
  itemType?: string,
  options?: PrimaryCreatorOptions,
  preserveByline = false,
): CanonicalPaperAuthor[] {
  if (!Array.isArray(creators) || !creators.length)
    return [];
  const primary = new Set(filterPrimaryCreators(creators, itemType || "journalArticle", options));
  const out: CanonicalPaperAuthor[] = [];
  const seen = new Map<string, CanonicalPaperAuthor>();
  for (let rawIndex = 0; rawIndex < creators.length; rawIndex++) {
    const creator = creators[rawIndex];
    if (!primary.has(creator))
      continue;
    const displayName = formatCompactAuthorLabel(creator, "full");
    if (!displayName)
      continue;
    const key = normalizeAuthorIdentityKey(creator, displayName);
    if (!key)
      continue;
    const role = creatorRole(creator);
    const row = { key, displayName, rawIndex, ...(isGroupSignature(displayName) && { collective: true }), ...(role && role !== "author" && { role }) };
    const duplicate = seen.get(key);
    if (duplicate) {
      duplicate.ambiguous = true;
      if (preserveByline)
        out.push({ ...row, ambiguous: true });
      continue;
    }
    seen.set(key, row);
    out.push(row);
  }
  return out;
}

/**
 * Maps verified OpenAlex research metadata onto canonical per-paper author keys.
 * Strictly relies on explicitCorresponding flags from extractResearchMetadataFromOpenAlex;
 * first/last author positions are never guessed as corresponding.
 */
export function resolveVerifiedPaperAttribution(
  paperAuthors: readonly CanonicalPaperAuthor[],
  research?: CachedAuthorResearch | null,
): VerifiedPaperAttribution | null {
  if (!research || !paperAuthors.length)
    return null;

  const issues = new Map(research.issues?.map(issue => [issue.creatorIndex, issue.reason]));
  const byIndex = new Map<number, CanonicalPaperAuthor>();
  const keyByName = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const author of paperAuthors) {
    const issue = issues.get(author.rawIndex);
    if (issue) {
      author.matchIssue = issue;
      if (issue !== "weak")
        author.ambiguous = true;
    }
    if (author.collective || author.role || issue)
      continue;
    byIndex.set(author.rawIndex, author);
    if (author.ambiguous)
      ambiguous.add(author.key);
    keyByName.set(author.key, author.key);
    const nameKey = normalizeAuthorIdentityKey({ name: author.displayName }, author.displayName);
    if (nameKey && keyByName.has(nameKey) && keyByName.get(nameKey) !== author.key) {
      ambiguous.add(keyByName.get(nameKey)!);
      ambiguous.add(author.key);
    }
    if (nameKey)
      keyByName.set(nameKey, author.key);
  }

  const matchedByKey = new Map<string, VerifiedAuthorMetadata>();
  const verifiedCorrespondingKeys = new Set<string>();

  for (const verified of research.authors) {
    let canonicalKey: string | undefined;
    if (verified.matchedCreatorIndex !== undefined) {
      const local = byIndex.get(verified.matchedCreatorIndex);
      if (local && signatureText(local.displayName) === signatureText(verified.matchedCreator))
        canonicalKey = local.key;
    }
    else if (verified.matchedCreator) {
      const normalized = normalizeAuthorIdentityKey({ name: verified.matchedCreator }, verified.matchedCreator);
      canonicalKey = keyByName.get(normalized);
    }
    if (!canonicalKey)
      continue;
    if (matchedByKey.has(canonicalKey)) {
      ambiguous.add(canonicalKey);
      matchedByKey.delete(canonicalKey);
      verifiedCorrespondingKeys.delete(canonicalKey);
    }
    if (ambiguous.has(canonicalKey))
      continue;
    matchedByKey.set(canonicalKey, verified);
    if (verified.explicitCorresponding)
      verifiedCorrespondingKeys.add(canonicalKey);
  }

  if (ambiguous.size) {
    for (const author of paperAuthors) {
      if (ambiguous.has(author.key))
        author.ambiguous = true;
    }
  }
  if (!matchedByKey.size)
    return null;

  return {
    source: research.source,
    matchedByKey,
    verifiedCorrespondingKeys,
  };
}

export function extractValidatedVerifiedOrcid(verified?: VerifiedAuthorMetadata | null): string | null {
  return normalizeValidOrcid(verified?.orcid);
}

/**
 * Classifies a dashboard timeline row strictly separating valid exact
 * received-to-accepted cycles from fallback (received-to-online/published) spans.
 */
export function classifyTimelineRowCycle(row: {
  view: ResolvedTimelineView;
  invalid: boolean;
  reason: string;
  span: number | null;
}): PaperCycleClassification {
  if (row.invalid || row.reason === "doi-mismatch" || row.reason === "inverted-order" || row.reason === "needs-review")
    return { exactCycleDays: null, cycleKind: "invalid" };
  const exact = row.view.metrics.receivedToAcceptedDays;
  if (exact !== null && Number.isFinite(exact) && exact >= 0)
    return { exactCycleDays: exact, cycleKind: "exact" };
  const alternative = row.view.metrics.receivedToPublishedDays ?? diffCalendarDays(row.view.received?.date, row.view.online?.date);
  if (alternative !== null && alternative >= 0)
    return { exactCycleDays: null, cycleKind: "fallback" };
  return { exactCycleDays: null, cycleKind: "missing" };
}

export function resolvePaperExactCycle(input: {
  span: number | null;
  exactCycleDays?: number | null;
  cycleKind?: CycleSpanKind;
}): { days: number | null; kind: CycleSpanKind } {
  if (input.cycleKind === "fallback" || input.cycleKind === "invalid" || input.cycleKind === "missing")
    return { days: null, kind: input.cycleKind };
  if (input.exactCycleDays !== undefined) {
    if (input.exactCycleDays !== null && Number.isFinite(input.exactCycleDays) && input.exactCycleDays >= 0)
      return { days: input.exactCycleDays, kind: "exact" };
    if (input.span !== null && Number.isFinite(input.span) && input.span >= 0)
      return { days: null, kind: "fallback" };
    return { days: null, kind: "missing" };
  }
  if (input.span !== null && Number.isFinite(input.span) && input.span >= 0)
    return { days: input.span, kind: "exact" };
  return { days: null, kind: "missing" };
}

function buildOpenAlexServiceCacheKeys(doi: string, politeEmail?: string): string[] {
  const clean = normalizeDOI(doi);
  if (!clean)
    return [];
  const url = `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(clean)}`;
  const mailto = politeEmail && /^[^\s@]+@[^\s@][^\s.@]*\.[^\s@]+$/.test(politeEmail)
    ? politeEmail
    : DEFAULT_POLITE_EMAIL;
  const withHeaders = [
    ["Accept", "application/json"],
    ["User-Agent", `Zotero MetaFlow (https://github.com/groele/Zotero-MetaFlow; mailto:${mailto})`],
  ];
  return [
    `openalex:${JSON.stringify([url, [], "text", undefined])}`,
    `openalex:${JSON.stringify([url, withHeaders, "text", undefined])}`,
  ];
}

/**
 * Reads already-cached OpenAlex works strictly from local api-cache.json without
 * triggering any network request, then runs verified DOI + creator matching.
 */
export async function readCachedOpenAlexResearchByDOI(
  doi: string | undefined,
  creators: readonly RawCreatorLike[],
  options?: {
    politeEmail?: string;
    cacheReader?: (key: string) => Promise<{ status: number; response: string; responseText?: string; _metaflowCacheExpires?: number } | undefined>;
  },
): Promise<CachedAuthorResearch | null> {
  if (classifyDOI(doi) === "invalid")
    return null;
  const clean = normalizeDOI(doi);
  if (!clean || !creators.length)
    return null;
  let email = options?.politeEmail;
  if (!email) {
    try {
      email = String(getPref("metadata.politeEmail" as any, "") || "").trim();
    }
    catch {
      email = "";
    }
  }
  const reader = options?.cacheReader ?? readServiceCache;
  for (const key of buildOpenAlexServiceCacheKeys(clean, email)) {
    const cached = await reader(key);
    if (!cached || cached.status !== 200)
      continue;
    const expires = cached._metaflowCacheExpires;
    if (expires !== undefined && (!Number.isFinite(expires) || expires <= Date.now()))
      continue;
    const raw = cached.responseText || cached.response;
    if (!raw)
      continue;
    try {
      const work = JSON.parse(raw) as OpenAlexWork;
      const extracted = extractResearchMetadataFromOpenAlex(work, { expectedDOI: clean, creators, includeIssues: true });
      if (extracted)
        return { ...extracted, cacheExpiresAt: expires };
    }
    catch {
      continue;
    }
  }
  return null;
}
