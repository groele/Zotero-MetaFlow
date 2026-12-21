import type { ResearchMetadataExtraction, VerifiedAuthorMetadata } from "../metadata/research-metadata";
import type { OpenAlexWork } from "../metadata/tool-update-metadata/services/openalex-service";
import type { ResolvedTimelineView } from "../publication-timeline/timeline-types";
import type { PrimaryCreatorOptions, RawCreatorLike } from "./primary-creators";
import { extractResearchMetadataFromOpenAlex, normalizeAuthorName } from "../metadata/research-metadata";
import { normalizeDOI } from "../metadata/tool-update-metadata/policy";
import { getPref } from "../preferences/prefs";
import { readServiceCache } from "../storage/service-cache-storage";
import { normalizeValidOrcid } from "./author-lookup";
import { formatCompactAuthorLabel, isCJKName, resolvePrimaryCreatorTypes } from "./primary-creators";

export type CycleSpanKind = "exact" | "fallback" | "missing" | "invalid";

export interface PaperCycleClassification {
  exactCycleDays: number | null;
  cycleKind: CycleSpanKind;
}

export interface CanonicalPaperAuthor {
  key: string;
  displayName: string;
  rawIndex: number;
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
): CanonicalPaperAuthor[] {
  if (!Array.isArray(creators) || !creators.length)
    return [];
  const allowedTypes = resolvePrimaryCreatorTypes(itemType, options);
  const out: CanonicalPaperAuthor[] = [];
  const seen = new Set<string>();
  for (let rawIndex = 0; rawIndex < creators.length; rawIndex++) {
    const creator = creators[rawIndex];
    if (!creator)
      continue;
    if (creator.creatorType && !allowedTypes.includes(creator.creatorType))
      continue;
    const displayName = formatCompactAuthorLabel(creator, "full");
    if (!displayName)
      continue;
    const key = normalizeAuthorIdentityKey(creator, displayName);
    if (!key || seen.has(key))
      continue;
    seen.add(key);
    out.push({ key, displayName, rawIndex });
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
  research?: ResearchMetadataExtraction | null,
): VerifiedPaperAttribution | null {
  if (!research || !research.authors.length || !paperAuthors.length)
    return null;

  const keyByName = new Map<string, string>();
  for (const author of paperAuthors) {
    keyByName.set(author.key, author.key);
    const nameKey = normalizeAuthorIdentityKey({ name: author.displayName }, author.displayName);
    if (nameKey)
      keyByName.set(nameKey, author.key);
  }

  const matchedByKey = new Map<string, VerifiedAuthorMetadata>();
  const verifiedCorrespondingKeys = new Set<string>();

  for (const verified of research.authors) {
    const candidates = [verified.matchedCreator, verified.name].filter(Boolean);
    let canonicalKey: string | undefined;
    for (const candidate of candidates) {
      const normalized = normalizeAuthorIdentityKey({ name: candidate }, candidate);
      if (normalized && keyByName.has(normalized)) {
        canonicalKey = keyByName.get(normalized);
        break;
      }
    }
    if (!canonicalKey)
      continue;
    const existing = matchedByKey.get(canonicalKey);
    if (!existing || (verified.explicitCorresponding && !existing.explicitCorresponding))
      matchedByKey.set(canonicalKey, verified);
    if (verified.explicitCorresponding)
      verifiedCorrespondingKeys.add(canonicalKey);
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
  if (row.span !== null && Number.isFinite(row.span) && row.span >= 0)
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
    cacheReader?: (key: string) => Promise<{ status: number; response: string; responseText?: string } | undefined>;
  },
): Promise<ResearchMetadataExtraction | null> {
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
    const raw = cached.responseText || cached.response;
    if (!raw)
      continue;
    try {
      const work = JSON.parse(raw) as OpenAlexWork;
      const extracted = extractResearchMetadataFromOpenAlex(work, { expectedDOI: clean, creators });
      if (extracted)
        return extracted;
    }
    catch {
      continue;
    }
  }
  return null;
}
