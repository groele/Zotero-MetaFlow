import type { JournalEntity } from "../journal-entity";
import { parseResponseJSON, requestCachedGET, requestServiceGET } from "../../network/http";
import { publicationCacheName } from "../../storage/service-cache-policy";
import {
  assessJournalEntityStandardization,
  extractJournalEntityFromCrossref,
  extractJournalEntityFromOpenAlex,
  normalizeISSN,
} from "../journal-entity";
import { normalizeDOI } from "./policy";

export { normalizeISSN };

const CROSSREF_WORK_OPTIONS = {
  timeout: 15_000,
  headers: {
    "User-Agent": "Zotero MetaFlow (https://github.com/groele/Zotero-MetaFlow; mailto:gro_ele@163.com)",
    "Accept": "application/json",
  },
};

const attemptedISSNItems = new WeakMap<object, string>();
const recentNegativeISSNKeys = new Map<string, number>();
const NEGATIVE_ISSN_TTL = 30_000;
const NEGATIVE_ISSN_LIMIT = 512;

function issnAttemptSignature(doi?: string, publicationTitle?: string): string {
  return `${normalizeDOI(doi)}::${publicationCacheName(publicationTitle || "")}`;
}

export function markISSNResolutionAttempted(item: object | undefined, doi?: string, publicationTitle?: string): void {
  const sig = issnAttemptSignature(doi, publicationTitle);
  if (item && typeof item === "object")
    attemptedISSNItems.set(item, sig);
  if (sig !== "::") {
    recentNegativeISSNKeys.set(sig, Date.now() + NEGATIVE_ISSN_TTL);
    while (recentNegativeISSNKeys.size > NEGATIVE_ISSN_LIMIT)
      recentNegativeISSNKeys.delete(recentNegativeISSNKeys.keys().next().value!);
  }
}

export function clearISSNResolutionAttempts(item?: object): void {
  if (item && typeof item === "object")
    attemptedISSNItems.delete(item);
  recentNegativeISSNKeys.clear();
}

export function wasISSNResolutionAttempted(item: object | undefined, doi?: string, publicationTitle?: string): boolean {
  const sig = issnAttemptSignature(doi, publicationTitle);
  if (item && typeof item === "object" && attemptedISSNItems.get(item) === sig)
    return true;
  if (sig !== "::") {
    const expires = recentNegativeISSNKeys.get(sig);
    if (expires && expires > Date.now())
      return true;
    if (expires)
      recentNegativeISSNKeys.delete(sig);
  }
  return false;
}

export interface ResolveISSNOptions {
  doi?: string;
  publicationTitle?: string;
  expectedPublicationTitle?: string;
  existingISSN?: string;
  signal?: AbortSignal;
  debug?: (msg: string) => void;
}

export interface ResolveISSNResult {
  issn: string;
  source: "OpenAlex" | "Crossref";
}

export interface ResolveJournalEntityResult extends ResolveISSNResult {
  entity: JournalEntity;
}

function acceptResolvedEntity(
  entity: JournalEntity | null,
  opts: ResolveISSNOptions,
): JournalEntity | undefined {
  if (!entity?.preferredISSN)
    return undefined;
  const expectedTitle = opts.expectedPublicationTitle ?? opts.publicationTitle;
  const assessment = assessJournalEntityStandardization(
    { publicationTitle: expectedTitle, ISSN: opts.existingISSN },
    entity,
  );
  if (assessment.status === "mismatch")
    return undefined;
  return entity;
}

/**
 * Query OpenAlex for a validated journal entity via DOI or publicationTitle.
 */
export async function fetchJournalEntityFromOpenAlex(opts: ResolveISSNOptions): Promise<JournalEntity | undefined> {
  const { doi, publicationTitle, signal, debug } = opts;
  const cleanDOI = normalizeDOI(doi);

  // 1. Query by DOI
  if (cleanDOI) {
    try {
      const url = `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(cleanDOI)}`;
      debug?.(`[OpenAlex] Fetching work by DOI: ${cleanDOI}`);
      const res = await requestCachedGET(url, {
        timeout: 10_000,
      }, signal);
      if (res && (res.status === 200 || res.status === undefined)) {
        const body = parseResponseJSON(res);
        const entity = acceptResolvedEntity(extractJournalEntityFromOpenAlex(body, cleanDOI), opts);
        if (entity?.preferredISSN) {
          debug?.(`[OpenAlex] Resolved ISSN via DOI: ${entity.preferredISSN}`);
          return entity;
        }
      }
    }
    catch (e) {
      signal?.throwIfAborted();
      debug?.(`[OpenAlex] Work query failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // 2. Query by publicationTitle
  const normalizedTitle = publicationCacheName(publicationTitle || "");
  if (normalizedTitle) {
    try {
      const url = `https://api.openalex.org/sources?search=${encodeURIComponent(normalizedTitle)}&per-page=5&select=display_name,issn_l,issn`;
      debug?.(`[OpenAlex] Searching source by publicationTitle: ${publicationTitle}`);
      const res = await requestCachedGET(url, {
        timeout: 10_000,
      }, signal);
      if (res && (res.status === 200 || res.status === undefined)) {
        const body = parseResponseJSON(res);
        const source = body.results?.find((entry: any) => sameJournal(entry.display_name, publicationTitle));
        const entity = acceptResolvedEntity(
          source ? extractJournalEntityFromOpenAlex({ primary_location: { source } }) : null,
          opts,
        );
        if (entity?.preferredISSN) {
          debug?.(`[OpenAlex] Resolved ISSN via publicationTitle: ${entity.preferredISSN}`);
          return entity;
        }
      }
    }
    catch (e) {
      signal?.throwIfAborted();
      debug?.(`[OpenAlex] Source search failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return undefined;
}

/**
 * Query OpenAlex for journal ISSN via DOI or publicationTitle.
 */
export async function fetchISSNFromOpenAlex(opts: ResolveISSNOptions): Promise<string | undefined> {
  return (await fetchJournalEntityFromOpenAlex(opts))?.preferredISSN;
}

/**
 * Query Crossref for a validated journal entity via DOI or publicationTitle.
 */
export async function fetchJournalEntityFromCrossref(opts: ResolveISSNOptions): Promise<JournalEntity | undefined> {
  const { doi, publicationTitle, signal, debug } = opts;
  const cleanDOI = normalizeDOI(doi);

  // 1. Query by DOI
  if (cleanDOI) {
    try {
      const url = `https://api.crossref.org/works/${encodeURIComponent(cleanDOI)}`;
      debug?.(`[Crossref] Fetching work by DOI: ${cleanDOI}`);
      const res = await requestServiceGET("crossref", url, CROSSREF_WORK_OPTIONS, signal);
      if (res && (res.status === 200 || res.status === undefined)) {
        const body = parseResponseJSON(res);
        const entity = acceptResolvedEntity(extractJournalEntityFromCrossref(body.message, cleanDOI), opts);
        if (entity?.preferredISSN) {
          debug?.(`[Crossref] Resolved ISSN via DOI: ${entity.preferredISSN}`);
          return entity;
        }
      }
    }
    catch (e) {
      signal?.throwIfAborted();
      debug?.(`[Crossref] Work query failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // 2. Query by publicationTitle
  const normalizedTitle = publicationCacheName(publicationTitle || "");
  if (normalizedTitle) {
    try {
      const url = `https://api.crossref.org/works?query.container-title=${encodeURIComponent(normalizedTitle)}&filter=type:journal-article&rows=5&select=container-title,ISSN,issn-type`;
      debug?.(`[Crossref] Searching journal by title: ${publicationTitle}`);
      const res = await requestCachedGET(url, {
        timeout: 10_000,
      }, signal);
      if (res && (res.status === 200 || res.status === undefined)) {
        const body = parseResponseJSON(res);
        const journal = body.message?.items?.find((entry: any) => entry["container-title"]?.some((title: string) => sameJournal(title, publicationTitle)));
        const entity = acceptResolvedEntity(extractJournalEntityFromCrossref(journal), opts);
        if (entity?.preferredISSN) {
          debug?.(`[Crossref] Resolved ISSN via publicationTitle: ${entity.preferredISSN}`);
          return entity;
        }
      }
    }
    catch (e) {
      signal?.throwIfAborted();
      debug?.(`[Crossref] Journal query failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return undefined;
}

/**
 * Query Crossref for journal ISSN via DOI or publicationTitle.
 */
export async function fetchISSNFromCrossref(opts: ResolveISSNOptions): Promise<string | undefined> {
  return (await fetchJournalEntityFromCrossref(opts))?.preferredISSN;
}

function sameJournal(actual: unknown, expected: string | undefined) {
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return typeof actual === "string" && Boolean(expected?.trim()) && normalize(actual) === normalize(expected!);
}

/** Prefer DOI evidence from either provider before searching journal names. */
export async function resolveJournalEntity(opts: ResolveISSNOptions): Promise<ResolveJournalEntityResult | null> {
  opts.signal?.throwIfAborted();
  const queries: ResolveISSNOptions[] = [
    { ...opts, publicationTitle: undefined, expectedPublicationTitle: opts.expectedPublicationTitle ?? opts.publicationTitle },
    { ...opts, doi: undefined },
  ];
  for (const query of queries) {
    if (!query.doi && !query.publicationTitle?.trim())
      continue;
    const crossref = await fetchJournalEntityFromCrossref(query);
    if (crossref?.preferredISSN)
      return { entity: crossref, issn: crossref.preferredISSN, source: "Crossref" };
    opts.signal?.throwIfAborted();
    const openalex = await fetchJournalEntityFromOpenAlex(query);
    if (openalex?.preferredISSN)
      return { entity: openalex, issn: openalex.preferredISSN, source: "OpenAlex" };
  }
  return null;
}

/** Prefer DOI evidence from either provider before searching journal names. */
export async function resolveMissingISSN(opts: ResolveISSNOptions): Promise<ResolveISSNResult | null> {
  const resolved = await resolveJournalEntity(opts);
  return resolved ? { issn: resolved.issn, source: resolved.source } : null;
}
