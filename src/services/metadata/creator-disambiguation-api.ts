import type { SimpleCreator } from "./creator-disambiguation-format";
import { parseResponseJSON, requestServiceGET } from "../network/http";
import { getPref } from "../preferences/prefs";
import {
  creatorsCompatibleForDisambiguation,
  isInitialOnlyGivenName,
  scoreCreatorCompleteness,
} from "./creator-disambiguation-format";
import { normalizeDOI } from "./tool-update-metadata/policy";

export type CreatorApiProfile = "auto" | "orcid" | "openalex" | "crossref" | "local-only";

export const CREATOR_API_PROFILES: readonly CreatorApiProfile[] = [
  "auto",
  "orcid",
  "openalex",
  "crossref",
  "local-only",
] as const;

export interface ResolvedCreatorCandidate extends SimpleCreator {
  orcid?: string;
  source: "crossref" | "openalex" | "orcid";
}

export interface CreatorDisambiguationQuery {
  doi?: string;
  title?: string;
  creators: readonly SimpleCreator[];
}

const ORCID_ID_RE = /\b(\d{4}-\d{4}-\d{4}-\d{3}[\dX])\b/i;

export function normalizeOrcid(raw?: string | null): string | undefined {
  if (!raw)
    return undefined;
  const match = String(raw).match(ORCID_ID_RE);
  return match ? match[1].toUpperCase() : undefined;
}

function splitDisplayName(displayName: string): { firstName: string; lastName: string } | null {
  const cleaned = displayName.trim().replace(/\s+/g, " ");
  if (!cleaned)
    return null;
  if (cleaned.includes(",")) {
    const [last, ...rest] = cleaned.split(",").map(s => s.trim());
    return last ? { firstName: rest.join(" "), lastName: last } : null;
  }
  const parts = cleaned.split(" ");
  if (parts.length < 2)
    return null;
  const lastName = parts.pop()!;
  return { firstName: parts.join(" "), lastName };
}

async function fetchCrossrefCreators(doi: string, signal?: AbortSignal): Promise<ResolvedCreatorCandidate[]> {
  const mailto = String(getPref("metadata.crossrefMailto" as any, "") || "").trim();
  const base = `https://api.crossref.org/works/${encodeURIComponent(doi)}`;
  const url = mailto ? `${base}?mailto=${encodeURIComponent(mailto)}` : base;
  try {
    const response = await requestServiceGET("crossref-creators", url, { timeout: 10000 }, signal);
    const data = parseResponseJSON<{ message?: { author?: Array<{ given?: string; family?: string; ORCID?: string }> } }>(response);
    const authors = data?.message?.author;
    if (!Array.isArray(authors))
      return [];
    return authors
      .filter(a => a && typeof a.family === "string" && a.family.trim())
      .map(a => ({
        firstName: String(a.given || "").trim(),
        lastName: String(a.family || "").trim(),
        orcid: normalizeOrcid(a.ORCID),
        source: "crossref" as const,
      }));
  }
  catch {
    return [];
  }
}

async function fetchOpenAlexCreators(doi?: string, title?: string, signal?: AbortSignal): Promise<ResolvedCreatorCandidate[]> {
  const mailto = String(getPref("metadata.crossrefMailto" as any, "") || "").trim();
  const mailParam = mailto ? `&mailto=${encodeURIComponent(mailto)}` : "";
  const url = doi
    ? `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}?select=authorships${mailParam}`
    : title
      ? `https://api.openalex.org/works?search=${encodeURIComponent(title)}&per-page=1&select=title,authorships${mailParam}`
      : "";
  if (!url)
    return [];
  try {
    const response = await requestServiceGET("openalex-creators", url, { timeout: 10000 }, signal);
    const data = parseResponseJSON<{
      authorships?: Array<{ author?: { display_name?: string; orcid?: string } }>;
      results?: Array<{ authorships?: Array<{ author?: { display_name?: string; orcid?: string } }> }>;
    }>(response);
    const authorships = Array.isArray(data?.authorships)
      ? data.authorships
      : Array.isArray(data?.results?.[0]?.authorships)
        ? data.results[0].authorships
        : [];
    const out: ResolvedCreatorCandidate[] = [];
    for (const entry of authorships) {
      const displayName = entry?.author?.display_name;
      if (!displayName)
        continue;
      const split = splitDisplayName(displayName);
      if (!split)
        continue;
      out.push({
        firstName: split.firstName,
        lastName: split.lastName,
        orcid: normalizeOrcid(entry?.author?.orcid),
        source: "openalex",
      });
    }
    return out;
  }
  catch {
    return [];
  }
}

async function fetchOrcidPerson(orcid: string, signal?: AbortSignal): Promise<ResolvedCreatorCandidate | null> {
  try {
    const url = `https://pub.orcid.org/v3.0/${encodeURIComponent(orcid)}/person`;
    const response = await requestServiceGET("orcid-person", url, {
      timeout: 8000,
      headers: { Accept: "application/json" },
    }, signal);
    const data = parseResponseJSON<{
      name?: {
        "given-names"?: { value?: string } | null;
        "family-name"?: { value?: string } | null;
        "credit-name"?: { value?: string } | null;
      };
    }>(response);
    const given = data?.name?.["given-names"]?.value?.trim() || "";
    const family = data?.name?.["family-name"]?.value?.trim() || "";
    if (family)
      return { firstName: given, lastName: family, orcid, source: "orcid" };
    const credit = data?.name?.["credit-name"]?.value?.trim() || "";
    const split = credit ? splitDisplayName(credit) : null;
    return split ? { ...split, orcid, source: "orcid" } : null;
  }
  catch {
    return null;
  }
}

async function enrichCandidatesWithOrcid(
  candidates: ResolvedCreatorCandidate[],
  signal?: AbortSignal,
): Promise<ResolvedCreatorCandidate[]> {
  const result = [...candidates];
  let fetched = 0;
  for (let i = 0; i < result.length && fetched < 6; i++) {
    if (signal?.aborted)
      break;
    const orcid = result[i].orcid;
    if (!orcid)
      continue;
    fetched++;
    const person = await fetchOrcidPerson(orcid, signal);
    if (person && scoreCreatorCompleteness(person) >= scoreCreatorCompleteness(result[i]))
      result[i] = person;
  }
  return result;
}

export async function resolveCreatorCandidatesByProfile(
  query: CreatorDisambiguationQuery,
  profile: CreatorApiProfile,
  signal?: AbortSignal,
): Promise<ResolvedCreatorCandidate[]> {
  if (profile === "local-only" || signal?.aborted)
    return [];

  const doi = query.doi ? normalizeDOI(query.doi) : undefined;
  const title = query.title?.trim() || undefined;

  if (profile === "crossref")
    return doi ? fetchCrossrefCreators(doi, signal) : [];

  if (profile === "openalex")
    return fetchOpenAlexCreators(doi, title, signal);

  if (profile === "orcid") {
    const seed = doi
      ? (await fetchCrossrefCreators(doi, signal))
      : [];
    const base = seed.some(c => c.orcid) ? seed : await fetchOpenAlexCreators(doi, title, signal);
    const merged = base.length ? base : seed;
    return merged.some(c => c.orcid) ? enrichCandidatesWithOrcid(merged, signal) : merged;
  }

  // "auto": Crossref structured given/family first, OpenAlex entity fallback for initials or missing DOI.
  const crossref = doi ? await fetchCrossrefCreators(doi, signal) : [];
  const needsDisambiguation = !crossref.length || crossref.some(c => isInitialOnlyGivenName(c.firstName || ""));
  if (!needsDisambiguation)
    return crossref;

  const openalex = await fetchOpenAlexCreators(doi, title, signal);
  if (!crossref.length)
    return openalex;

  return crossref.map((entry) => {
    const match = openalex.find(cand => creatorsCompatibleForDisambiguation(entry, cand));
    if (!match)
      return entry;
    const betterName = scoreCreatorCompleteness(match) > scoreCreatorCompleteness(entry) ? match : entry;
    return {
      ...betterName,
      orcid: entry.orcid || match.orcid,
    };
  });
}

export function isCreatorApiProfile(value: unknown): value is CreatorApiProfile {
  return typeof value === "string" && (CREATOR_API_PROFILES as readonly string[]).includes(value);
}
