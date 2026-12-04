import type { TransformedData } from "./tool-update-metadata/services/base-service";
import { requestCachedGET } from "../../utils/http";
import { getString } from "../../utils/locale";
import { normalizeMetadata } from "./tool-update-metadata";
import { normalizeDOI } from "./tool-update-metadata/policy";
import * as serviceRegistry from "./tool-update-metadata/services";
import { CrossrefService } from "./tool-update-metadata/services/crossref-service";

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

/** Resolves formal publication metadata for a published DOI via Crossref, Zotero translators, or Semantic Scholar. */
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
  }

  return { candidate: undefined, source: "" };
}
