import type { EasyScholarResult } from "../../utils/easyscholar";
import { fetchEasyScholarRank } from "../../utils/easyscholar";
import { parseResponseJSON, requestCachedGET, requestServiceGET } from "../../utils/http";
import { extractValidISSNs } from "../../utils/journal-identity";
import { publicationCacheName } from "../../utils/service-cache-policy";
import { normalizeDOI } from "./tool-update-metadata/policy";

const CROSSREF_HEADERS = {
  "User-Agent": "Zotero MetaFlow (https://github.com/groele/Zotero-MetaFlow; mailto:gro_ele@163.com)",
  "Accept": "application/json",
};

const MAX_FALLBACK_ATTEMPTS = 4;

export interface EasyScholarFallbackOptions {
  primaryTitle: string;
  journalAbbreviation?: string;
  expectedISSNs?: readonly string[];
  doi?: string;
  signal?: AbortSignal;
  debug?: (msg: string) => void;
  fetchRank?: typeof fetchEasyScholarRank;
}

export interface EasyScholarFallbackOutcome {
  result: EasyScholarResult;
  matchedTitle?: string;
  resolvedISSNs: string[];
}

function stripSubtitle(title: string): string {
  const trimmed = title.trim();
  const delimiters = [": ", "： ", " — ", " – ", " - ", ":", "："];
  let earliest = -1;
  for (const delim of delimiters) {
    const idx = trimmed.indexOf(delim);
    if (idx >= 2 && (earliest < 0 || idx < earliest))
      earliest = idx;
  }
  return earliest >= 2 ? trimmed.slice(0, earliest).trim() : trimmed;
}

function stripTrailingParenthetical(title: string): string {
  const trimmed = title.trim();
  if (!trimmed.endsWith(")"))
    return trimmed;
  const open = trimmed.lastIndexOf("(");
  if (open < 2 || trimmed.length - open > 42)
    return trimmed;
  return trimmed.slice(0, open).trim();
}

export function buildJournalTitleFallbackCandidates(primaryTitle: string, journalAbbreviation?: string): string[] {
  const base = primaryTitle.trim();
  const seen = new Set<string>();
  const baseKey = publicationCacheName(base);
  if (baseKey)
    seen.add(baseKey);

  const candidates: string[] = [];
  const push = (raw?: string) => {
    const trimmed = String(raw || "").trim();
    if (!trimmed)
      return;
    const key = publicationCacheName(trimmed);
    if (!key || seen.has(key))
      return;
    seen.add(key);
    candidates.push(trimmed);
  };

  const noSubtitle = stripSubtitle(base);
  const noParen = stripTrailingParenthetical(base);
  const cleaned = stripTrailingParenthetical(noSubtitle);

  push(noSubtitle);
  push(noParen);
  push(cleaned);
  if (/\s+&\s+/.test(cleaned))
    push(cleaned.replace(/\s+&\s+/g, " and "));
  else if (/\s+and\s+/i.test(cleaned))
    push(cleaned.replace(/\s+and\s+/gi, " & "));
  push(journalAbbreviation);

  return candidates;
}

function collectStrings(value: unknown): string[] {
  if (typeof value === "string")
    return value.trim() ? [value.trim()] : [];
  if (Array.isArray(value))
    return value.flatMap(entry => typeof entry === "string" && entry.trim() ? [entry.trim()] : []);
  return [];
}

export async function resolveCanonicalJournalFromAPIs(opts: {
  doi?: string;
  issns?: readonly string[];
  signal?: AbortSignal;
  debug?: (msg: string) => void;
}): Promise<{ titles: string[]; issns: string[] }> {
  const titles: string[] = [];
  const issns = new Set<string>();
  const cleanDOI = normalizeDOI(opts.doi);
  const primaryISSN = opts.issns?.[0];

  const addTitles = (...values: unknown[]) => {
    for (const value of values) {
      for (const title of collectStrings(value))
        titles.push(title);
    }
  };
  const addISSNs = (...values: unknown[]) => {
    for (const value of values) {
      const raw = Array.isArray(value) ? value.join(" ") : String(value || "");
      for (const issn of extractValidISSNs(raw))
        issns.add(issn);
    }
  };

  if (cleanDOI) {
    try {
      const res = await requestServiceGET("crossref", `https://api.crossref.org/works/${encodeURIComponent(cleanDOI)}`, {
        timeout: 8000,
        headers: CROSSREF_HEADERS,
      }, opts.signal);
      if (res && (res.status === 200 || res.status === undefined)) {
        const msg = parseResponseJSON(res)?.message;
        if (msg && normalizeDOI(msg.DOI) === cleanDOI) {
          addTitles(msg["container-title"], msg["short-container-title"]);
          addISSNs(msg.ISSN, (msg["issn-type"] || []).map((entry: any) => entry?.value));
        }
      }
    }
    catch (error) {
      opts.signal?.throwIfAborted();
      opts.debug?.(`[EasyScholar fallback] Crossref DOI lookup skipped: ${error instanceof Error ? error.message : String(error)}`);
    }

    if (!titles.length) {
      try {
        const res = await requestCachedGET(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(cleanDOI)}`, {
          timeout: 8000,
        }, opts.signal);
        if (res && (res.status === 200 || res.status === undefined)) {
          const source = parseResponseJSON(res)?.primary_location?.source;
          if (source) {
            addTitles(source.display_name, source.abbreviated_title, source.alternate_titles);
            addISSNs(source.issn_l, source.issn);
          }
        }
      }
      catch (error) {
        opts.signal?.throwIfAborted();
        opts.debug?.(`[EasyScholar fallback] OpenAlex DOI lookup skipped: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  else if (primaryISSN) {
    const dashedISSN = `${primaryISSN.slice(0, 4)}-${primaryISSN.slice(4)}`;
    try {
      const res = await requestCachedGET(`https://api.openalex.org/sources/issn:${encodeURIComponent(dashedISSN)}?select=display_name,abbreviated_title,alternate_titles,issn_l,issn`, {
        timeout: 8000,
      }, opts.signal);
      if (res && (res.status === 200 || res.status === undefined)) {
        const source = parseResponseJSON(res);
        addTitles(source?.display_name, source?.abbreviated_title, source?.alternate_titles);
        addISSNs(source?.issn_l, source?.issn);
      }
    }
    catch (error) {
      opts.signal?.throwIfAborted();
      opts.debug?.(`[EasyScholar fallback] OpenAlex ISSN lookup skipped: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return { titles: [...new Set(titles)], issns: [...issns] };
}

export async function fetchEasyScholarWithFallback(opts: EasyScholarFallbackOptions): Promise<EasyScholarFallbackOutcome> {
  const fetchRank = opts.fetchRank ?? fetchEasyScholarRank;
  const primary = opts.primaryTitle.trim();
  const initialISSNs = [...(opts.expectedISSNs || [])];
  const initialResult = await fetchRank(primary, opts.signal, initialISSNs);
  if (initialResult.status !== "not-found") {
    return {
      result: initialResult,
      matchedTitle: initialResult.status === "success" ? primary : undefined,
      resolvedISSNs: initialISSNs,
    };
  }

  const attempted = new Set<string>();
  const primaryKey = publicationCacheName(primary);
  if (primaryKey)
    attempted.add(primaryKey);

  let attempts = 0;
  const tryCandidates = async (candidates: readonly string[], expectedISSNs: readonly string[]): Promise<EasyScholarFallbackOutcome | undefined> => {
    for (const candidate of candidates) {
      if (attempts >= MAX_FALLBACK_ATTEMPTS)
        break;
      opts.signal?.throwIfAborted();
      const key = publicationCacheName(candidate);
      if (!key || attempted.has(key))
        continue;
      attempted.add(key);
      attempts++;
      opts.debug?.(`[EasyScholar fallback] Querying fallback title "${candidate}"`);
      const next = await fetchRank(candidate, opts.signal, expectedISSNs);
      if (next.status === "success")
        return { result: next, matchedTitle: candidate, resolvedISSNs: [...expectedISSNs] };
      if (next.status !== "not-found")
        return { result: next, resolvedISSNs: [...expectedISSNs] };
    }
  };

  const localCandidates = buildJournalTitleFallbackCandidates(primary, opts.journalAbbreviation);
  const localHit = await tryCandidates(localCandidates, initialISSNs);
  if (localHit)
    return localHit;

  if (attempts < MAX_FALLBACK_ATTEMPTS && (opts.doi || initialISSNs.length)) {
    const canonical = await resolveCanonicalJournalFromAPIs({
      doi: opts.doi,
      issns: initialISSNs,
      signal: opts.signal,
      debug: opts.debug,
    });
    const effectiveISSNs = initialISSNs.length ? initialISSNs : canonical.issns;
    const remoteCandidates = canonical.titles.flatMap(title => [title, ...buildJournalTitleFallbackCandidates(title)]);
    const remoteHit = await tryCandidates(remoteCandidates, effectiveISSNs);
    if (remoteHit)
      return remoteHit;
    return { result: { status: "not-found" }, resolvedISSNs: effectiveISSNs };
  }

  return { result: { status: "not-found" }, resolvedISSNs: initialISSNs };
}
