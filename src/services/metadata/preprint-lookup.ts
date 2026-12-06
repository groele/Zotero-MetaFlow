import type { TransformedData } from "./tool-update-metadata/services/base-service";
import { requestCachedGET } from "../../utils/http";
import { getString } from "../../utils/locale";
import { isSupportedPreprintDOI } from "./preprint-status";
import { firstCreator } from "./review-policy";
import { normalizeMetadata } from "./tool-update-metadata";
import { extractDOIFromUrl } from "./tool-update-metadata/identifiers";
import { normalizeDOI, titlesAgree } from "./tool-update-metadata/policy";
import * as serviceRegistry from "./tool-update-metadata/services";
import { CrossrefService } from "./tool-update-metadata/services/crossref-service";
import { OpenAlexService, transformOpenAlexWork } from "./tool-update-metadata/services/openalex-service";

const ARXIV_DOI_RE = /^10\.48550\/arxiv\./i;

function isPublishedFormalDOI(raw?: string): string {
  const doi = normalizeDOI(raw);
  if (!doi || ARXIV_DOI_RE.test(doi) || isSupportedPreprintDOI(doi))
    return "";
  return doi;
}

function creatorsCorroborate(expected: TransformedData, candidate: TransformedData): boolean {
  const left = firstCreator(expected);
  const right = firstCreator(candidate);
  if (!left || !right)
    return true;
  if (left === right)
    return true;
  const extractSurnames = (list?: TransformedData["creators"]) =>
    new Set((list || []).map((c: any) => String(c?.lastName || c?.name || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")).filter(Boolean));
  const leftSet = extractSurnames(expected.creators);
  const rightSet = extractSurnames(candidate.creators);
  for (const name of leftSet) {
    if (rightSet.has(name))
      return true;
  }
  return false;
}

/** Queries the bioRxiv/medRxiv publication endpoint when Crossref lacks an is-preprint-of relation. */
export async function lookupBiorxivPublishedDOI(preprintDOI: string, signal?: AbortSignal): Promise<string> {
  const barePreprintDOI = normalizeDOI(preprintDOI);
  if (!barePreprintDOI || !/^10\.1101\//.test(barePreprintDOI))
    return "";
  for (const server of ["biorxiv", "medrxiv"] as const) {
    try {
      const res = await requestCachedGET(
        `https://api.biorxiv.org/pubs/${server}/${encodeURIComponent(barePreprintDOI)}`,
        { responseType: "json" },
        signal,
      );
      const collection = (res?.response as any)?.collection;
      if (Array.isArray(collection) && collection.length > 0) {
        const pubDoi = normalizeDOI(collection[0]?.published_doi);
        if (pubDoi && !/^10\.1101\//.test(pubDoi))
          return pubDoi;
      }
    }
    catch {
      signal?.throwIfAborted();
    }
  }
  return "";
}

/**
 * Multi-tier verified fallback to discover a formally published DOI for a preprint
 * whose upstream XML/Crossref record lacks an explicit publication link.
 * Tier 1: Semantic Scholar (by arXiv ID or preprint DOI)
 * Tier 2: OpenAlex (by arXiv DOI or preprint DOI)
 */
export async function lookupPublishedDOIViaFallback(
  item: Zotero.Item,
  info: { arxivID?: string; preprintDOI?: string; preprintData: TransformedData },
  signal?: AbortSignal,
): Promise<string> {
  const expectedTitle = String(info.preprintData.title || "").trim();
  const s2Service = serviceRegistry.services.find(s => s.id === "semantic-scholar-service");
  if (s2Service?.fetch) {
    try {
      const ids = info.arxivID ? { arXiv: info.arxivID } : info.preprintDOI ? { DOI: info.preprintDOI } : {};
      if (Object.keys(ids).length > 0) {
        const res = await s2Service.fetch({ item, identifiers: ids, isPreprint: true, debug: () => {}, signal });
        const s2Data = normalizeMetadata(res && s2Service.transform?.(res));
        const candidateDOI = isPublishedFormalDOI(s2Data?.DOI || (res as any)?.externalIds?.DOI);
        if (candidateDOI && (!expectedTitle || !s2Data?.title || titlesAgree(expectedTitle, s2Data.title)) && creatorsCorroborate(info.preprintData, s2Data || {}))
          return candidateDOI;
      }
    }
    catch {
      signal?.throwIfAborted();
    }
  }

  const openAlexService = serviceRegistry.services.find(s => s.id === "openalex-service") || OpenAlexService;
  if (openAlexService?.fetch) {
    try {
      const ids = info.arxivID ? { arXiv: info.arxivID } : info.preprintDOI ? { DOI: info.preprintDOI } : {};
      if (Object.keys(ids).length > 0) {
        const work = await openAlexService.fetch({ item, identifiers: ids, isPreprint: true, debug: () => {}, signal });
        if (work) {
          const oaData = normalizeMetadata(transformOpenAlexWork(work));
          const locations: Array<{ landing_page_url?: string | null }> = Array.isArray(work.locations) ? work.locations : [];
          const candidateDOI = isPublishedFormalDOI(oaData?.DOI || work.doi)
            || locations
              .map(loc => isPublishedFormalDOI(extractDOIFromUrl(String(loc?.landing_page_url || "")) || ""))
              .find(Boolean)
              || "";
          if (candidateDOI && (!expectedTitle || !oaData?.title || titlesAgree(expectedTitle, oaData.title)) && creatorsCorroborate(info.preprintData, oaData || {}))
            return candidateDOI;
        }
      }
    }
    catch {
      signal?.throwIfAborted();
    }
  }

  return "";
}

/** Resolves formal publication metadata for a published DOI via Crossref, Zotero translators, OpenAlex, or Semantic Scholar. */
export async function resolvePublishedCandidate(
  item: Zotero.Item,
  publishedDOI: string,
  translateByIdentifier: (target: Zotero.Item, ids: { DOI: string }, signal?: AbortSignal) => Promise<TransformedData>,
  signal?: AbortSignal,
): Promise<{ candidate?: TransformedData; source: string }> {
  try {
    const response = await CrossrefService.fetch!({ item, identifiers: { DOI: publishedDOI }, isPreprint: false, debug: () => {}, signal });
    const transformed = normalizeMetadata(response && CrossrefService.transform!(response));
    if (transformed?.title)
      return { candidate: transformed, source: "Crossref" };
  }
  catch {
    signal?.throwIfAborted();
  }

  try {
    const candidate = await translateByIdentifier(item, { DOI: publishedDOI }, signal);
    return { candidate, source: candidate.libraryCatalog || getString("review-source-translator") };
  }
  catch {
    signal?.throwIfAborted();
  }

  const openAlexService = serviceRegistry.services.find(s => s.id === "openalex-service") || OpenAlexService;
  if (openAlexService?.fetch) {
    try {
      const res = await openAlexService.fetch({ item, identifiers: { DOI: publishedDOI }, isPreprint: false, debug: () => {}, signal });
      const data = normalizeMetadata(res && openAlexService.transform?.(res));
      if (data?.title)
        return { candidate: data, source: "OpenAlex" };
    }
    catch {
      signal?.throwIfAborted();
    }
  }

  const s2Service = serviceRegistry.services.find(s => s.id === "semantic-scholar-service");
  if (s2Service?.fetch) {
    try {
      const res = await s2Service.fetch({ item, identifiers: { DOI: publishedDOI }, isPreprint: false, debug: () => {}, signal });
      const data = normalizeMetadata(res && s2Service.transform?.(res));
      if (data?.title)
        return { candidate: data, source: "Semantic Scholar" };
    }
    catch {
      signal?.throwIfAborted();
    }
  }

  return { candidate: undefined, source: "" };
}
