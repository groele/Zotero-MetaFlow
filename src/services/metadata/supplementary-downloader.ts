import type { SupplementaryFileCandidate, SupplementaryFileFilter, SupplementaryKind } from "./supplementary-patterns";
import { parseResponseJSON, requestGET, requestServiceGET } from "../network/http";
import { downloadAndAttachSupplementary } from "./supplementary-attach";
import {
  discoverFromDryadSearch,
  discoverFromEuropePmcZip,
  discoverFromFigshareSearch,
  discoverFromZenodoSearch,
  probeElsevierCdnByPii,
} from "./supplementary-mirrors";
import {
  extractElsevierPii,
  extractRepositoryRefsFromText,
  extractSupplementaryLinksFromHTML,
  isSafeHttpUrl,
  matchesSupplementaryFilter,
} from "./supplementary-patterns";
import {
  discoverFromApsSupplemental,
  discoverFromFigshareId,
  discoverFromNcbiPmcJats,
  discoverFromZenodoId,
  probePublisherCdnDirect,
} from "./supplementary-sources";
import { normalizeDOI } from "./tool-update-metadata/policy";

export type { SupplementaryFileCandidate, SupplementaryFileFilter, SupplementaryKind };
export { downloadAndAttachSupplementary, extractSupplementaryLinksFromHTML };

export interface SupplementaryDiscoveryDiagnostics {
  candidates: SupplementaryFileCandidate[];
  triedSources: string[];
  failedSources: string[];
  blockedSources: string[];
  blockedReason?: string;
  relatedDatasetCount: number;
  totalDiscovered: number;
}

const ZENODO_DOI_RE = /^10\.5281\/zenodo\.(\d+)$/i;
const FIGSHARE_DOI_RE = /^10\.6084\/m9\.figshare\.(\d+)/i;
const SOURCE_PRIORITY: Record<string, number> = {
  "pmc-open": 1,
  "rsc-direct": 1,
  "springer-cdn": 1,
  "elsevier-cdn": 1,
  "aps-direct": 1,
  "plos-direct": 1,
  "pmc-jats": 1,
  "publisher-html": 2,
  "local-pdf-link": 2,
  "europepmc": 3,
  "crossref-relation": 4,
  "figshare": 5,
  "zenodo": 5,
  "dryad": 6,
};

function resolveFinalUrl(res: any, fallbackUrl: string): string {
  const fromResp = typeof res?.responseURL === "string" && res.responseURL ? res.responseURL : "";
  const fromChannel = typeof res?.channel?.URI?.spec === "string" && res.channel.URI.spec ? res.channel.URI.spec : "";
  const candidate = fromResp || fromChannel || fallbackUrl;
  return isSafeHttpUrl(candidate) ? candidate : fallbackUrl;
}

async function resolveCrossRefInfo(
  doi: string,
  signal?: AbortSignal,
): Promise<{ publisherUrl?: string; supplementDOIs: string[]; error?: string }> {
  try {
    const url = `https://api.crossref.org/works/${encodeURIComponent(doi)}`;
    const res = await requestServiceGET("crossref-si", url, { timeout: 10_000 }, signal);
    const data = parseResponseJSON<{
      message?: {
        URL?: string;
        resource?: { primary?: { URL?: string } };
        relation?: Record<string, Array<{ "id"?: string; "id-type"?: string }>>;
      };
    }>(res);
    const msg = data?.message;
    const publisherUrl = msg?.resource?.primary?.URL || msg?.URL;
    const supplementDOIs: string[] = [];
    for (const relKey of ["has-supplement", "is-supplemented-by"]) {
      for (const rel of msg?.relation?.[relKey] || []) {
        if (rel?.["id-type"] === "doi" && rel.id) {
          const clean = normalizeDOI(rel.id);
          if (clean)
            supplementDOIs.push(clean);
        }
      }
    }
    return {
      publisherUrl: publisherUrl && isSafeHttpUrl(publisherUrl) ? publisherUrl : undefined,
      supplementDOIs,
    };
  }
  catch (error: any) {
    const status = Number(error?.status || error?.xmlhttp?.status || 0);
    return {
      supplementDOIs: [],
      error: status === 404 ? undefined : status ? `crossref: HTTP ${status}` : `crossref: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

async function scrapePublisherPage(
  targetUrl: string,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<{ candidates: SupplementaryFileCandidate[]; blockedReason?: string; error?: string }> {
  try {
    const res = await requestGET(targetUrl, {
      responseType: "text",
      timeout: 12_000,
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    }, signal);
    const html = String(res?.responseText || res?.response || "");
    const finalUrl = resolveFinalUrl(res, targetUrl);
    if (!html)
      return { candidates: [] };
    if (/<title[^>]*>\s*(?:client challenge|just a moment|attention required|access denied)/i.test(html))
      return { candidates: [], blockedReason: `Publisher anti-bot challenge (${new URL(finalUrl).hostname})` };
    return {
      candidates: extractSupplementaryLinksFromHTML(html, finalUrl, filter, "publisher-html")
        .slice(0, 25),
    };
  }
  catch (error: any) {
    const status = Number(error?.status || error?.xmlhttp?.status || 0);
    let host = targetUrl;
    try {
      host = new URL(targetUrl).hostname;
    }
    catch {
      // keep fallback host
    }
    if (status === 401 || status === 403 || status === 429)
      return { candidates: [], blockedReason: `HTTP ${status} (${host})` };
    return { candidates: [], error: status ? `publisher-html: HTTP ${status} (${host})` : `publisher-html: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function discoverSupplementaryWithDiagnostics(input: {
  doi?: string;
  landingUrl?: string;
  localText?: string;
  filter: SupplementaryFileFilter;
  allowPublisherScrape: boolean;
  searchBeyondMirrors?: boolean;
  includeRelatedDatasets?: boolean;
  maxFiles?: number;
}, signal?: AbortSignal): Promise<SupplementaryDiscoveryDiagnostics> {
  const cleanDoi = normalizeDOI(input.doi) || normalizeDOI(input.landingUrl);
  const includeDatasets = input.includeRelatedDatasets === true;
  const allFound: SupplementaryFileCandidate[] = [];
  const seenUrls = new Set<string>();
  const triedSources: string[] = [];
  const failedSources: string[] = [];
  const blockedSources: string[] = [];
  let blockedReason: string | undefined;

  const pushUnique = (items: SupplementaryFileCandidate[]) => {
    for (const item of items) {
      if (seenUrls.has(item.url))
        continue;
      seenUrls.add(item.url);
      allFound.push({ ...item, kind: item.kind || "supplementary" });
    }
  };
  const recordError = (err?: string) => {
    if (err)
      failedSources.push(err);
  };

  // Layer 1: Direct SI URLs and Zenodo/Figshare IDs already present in local item text.
  if (input.localText && !signal?.aborted) {
    const refs = extractRepositoryRefsFromText(input.localText);
    if (refs.directUrls.length || refs.zenodoIds.length || refs.figshareIds.length)
      triedSources.push("local-refs");
    pushUnique(refs.directUrls.filter(c => matchesSupplementaryFilter(c.url, c.filename, input.filter)));
    // One lookup at a time per provider. Merge in source order even if the
    // Figshare requests complete before the corresponding Zenodo requests.
    const resolveIds = async (ids: readonly string[], lookup: typeof discoverFromZenodoId) => {
      const results = [];
      for (const id of ids.slice(0, 3)) {
        if (signal?.aborted)
          break;
        results.push(await lookup(id, input.filter, signal));
      }
      return results;
    };
    const repositories = await Promise.all([
      resolveIds(refs.zenodoIds, discoverFromZenodoId),
      resolveIds(refs.figshareIds, discoverFromFigshareId),
    ]);
    for (const r of repositories.flat()) {
      pushUnique(r.candidates);
      recordError(r.error);
    }
  }

  // Layer 2: Official zero-WAF APIs & static CDNs in parallel (never truncated before dedup).
  let knownPmcId: string | undefined;
  let crossrefPublisherUrl: string | undefined;
  if (cleanDoi && !signal?.aborted) {
    triedSources.push("ncbi-pmc", "crossref");
    if (/^10\.(?:1007|1038|1186)\//.test(cleanDoi))
      triedSources.push("springer-cdn");
    if (cleanDoi.startsWith("10.1039/"))
      triedSources.push("rsc-direct");
    const isAps = /^10\.1103\//.test(cleanDoi);
    if (isAps)
      triedSources.push("aps-direct");
    const [ncbi, springerDirect, crossref, apsDirect] = await Promise.all([
      discoverFromNcbiPmcJats(cleanDoi, input.filter, signal),
      probePublisherCdnDirect(cleanDoi, input.filter, 6, signal),
      resolveCrossRefInfo(cleanDoi, signal),
      isAps ? discoverFromApsSupplemental(cleanDoi, input.filter, signal) : Promise.resolve({ candidates: [], error: undefined }),
    ]);
    knownPmcId = ncbi.pmcid;
    crossrefPublisherUrl = crossref.publisherUrl;
    pushUnique(ncbi.candidates);
    pushUnique(springerDirect.candidates);
    pushUnique(apsDirect.candidates);
    recordError(ncbi.error);
    recordError(springerDirect.error);
    recordError(crossref.error);
    recordError(apsDirect.error);

    const pii = extractElsevierPii(crossrefPublisherUrl || "")
      || extractElsevierPii(input.landingUrl || "")
      || extractElsevierPii(input.localText || "");
    if (pii && !signal?.aborted) {
      triedSources.push("elsevier-cdn");
      const els = await probeElsevierCdnByPii(pii, input.filter, 6, signal);
      pushUnique(els.candidates);
      recordError(els.error);
    }

    for (const suppDoi of [...new Set(crossref.supplementDOIs)].slice(0, 4)) {
      if (signal?.aborted)
        break;
      const zenodoMatch = suppDoi.match(ZENODO_DOI_RE);
      if (zenodoMatch) {
        const r = await discoverFromZenodoId(zenodoMatch[1], input.filter, signal);
        pushUnique(r.candidates.map(c => ({ ...c, source: "crossref-relation" as const })));
        recordError(r.error);
        continue;
      }
      const figshareMatch = suppDoi.match(FIGSHARE_DOI_RE);
      if (figshareMatch) {
        const r = await discoverFromFigshareId(figshareMatch[1], input.filter, signal);
        pushUnique(r.candidates.map(c => ({ ...c, source: "crossref-relation" as const })));
        recordError(r.error);
        continue;
      }
      const r = await discoverFromFigshareSearch(suppDoi, input.filter, signal);
      pushUnique(r.candidates.map(c => ({ ...c, source: "crossref-relation" as const })));
      recordError(r.error);
    }
  }

  // Layer 3: Zero-WAF open repository mirrors in parallel.
  if (cleanDoi && !signal?.aborted) {
    triedSources.push("figshare", "zenodo", "dryad");
    triedSources.push(allFound.some(c => c.source === "pmc-open" || c.alternateUrl) ? "pmc-open" : "europepmc");
    const [figshare, zenodo, dryad, epmcZip] = await Promise.all([
      discoverFromFigshareSearch(cleanDoi, input.filter, signal),
      discoverFromZenodoSearch(cleanDoi, input.filter, signal),
      discoverFromDryadSearch(cleanDoi, input.filter, signal),
      allFound.some(c => c.source === "pmc-open" || c.alternateUrl)
        ? Promise.resolve({ candidates: [], error: undefined })
        : discoverFromEuropePmcZip(cleanDoi, knownPmcId, signal),
    ]);
    for (const r of [figshare, zenodo, dryad, epmcZip]) {
      pushUnique(r.candidates);
      recordError(r.error);
    }
  }

  const hasSI = allFound.some(c => c.kind === "supplementary");
  if ((!hasSI || input.searchBeyondMirrors) && input.allowPublisherScrape && !signal?.aborted) {
    const candidateUrls: string[] = [];
    for (const u of [input.landingUrl, crossrefPublisherUrl, cleanDoi ? `https://doi.org/${encodeURI(cleanDoi)}` : undefined]) {
      if (u && isSafeHttpUrl(u) && !candidateUrls.includes(u))
        candidateUrls.push(u);
    }
    if (candidateUrls.length) {
      triedSources.push("publisher-html");
      for (const url of candidateUrls) {
        if (signal?.aborted)
          break;
        const scraped = await scrapePublisherPage(url, input.filter, signal);
        if (scraped.candidates.length) {
          pushUnique(scraped.candidates);
          if (scraped.candidates.some(c => c.kind !== "related-dataset"))
            break;
        }
        if (scraped.blockedReason) {
          blockedSources.push(scraped.blockedReason);
          if (!blockedReason)
            blockedReason = scraped.blockedReason;
        }
        recordError(scraped.error);
      }
    }
  }

  allFound.sort((a, b) => {
    const kindOrder = (a.kind === "related-dataset" ? 1 : 0) - (b.kind === "related-dataset" ? 1 : 0);
    if (kindOrder !== 0)
      return kindOrder;
    const pdf = Number(/\.pdf$/i.test(b.filename)) - Number(/\.pdf$/i.test(a.filename));
    if (pdf)
      return pdf;
    return (SOURCE_PRIORITY[a.source] ?? 9) - (SOURCE_PRIORITY[b.source] ?? 9);
  });

  const relatedDatasetCount = allFound.filter(c => c.kind === "related-dataset").length;
  const filtered = includeDatasets ? allFound : allFound.filter(c => c.kind !== "related-dataset");

  return {
    candidates: filtered,
    triedSources: [...new Set(triedSources)],
    failedSources: [...new Set(failedSources)],
    blockedSources: [...new Set(blockedSources)],
    blockedReason,
    relatedDatasetCount,
    totalDiscovered: filtered.length,
  };
}

export async function discoverSupplementaryFiles(input: {
  doi?: string;
  landingUrl?: string;
  localText?: string;
  filter: SupplementaryFileFilter;
  allowPublisherScrape: boolean;
  searchBeyondMirrors?: boolean;
  includeRelatedDatasets?: boolean;
  maxFiles?: number;
}, signal?: AbortSignal): Promise<SupplementaryFileCandidate[]> {
  const result = await discoverSupplementaryWithDiagnostics(input, signal);
  return result.candidates;
}
