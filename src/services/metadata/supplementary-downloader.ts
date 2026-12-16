import type { SupplementaryFileCandidate, SupplementaryFileFilter } from "./supplementary-patterns";
import { parseResponseJSON, requestGET, requestServiceGET } from "../network/http";
import { downloadAndAttachSupplementary, SUPPLEMENTARY_BROWSER_UA } from "./supplementary-attach";
import {
  deriveFilename,
  extractRepositoryRefsFromText,
  extractSupplementaryLinksFromHTML,
  guessMimeType,
  isSafeHttpUrl,
  matchesSupplementaryFilter,
} from "./supplementary-patterns";
import {
  discoverFromFigshareId,
  discoverFromNcbiPmcJats,
  discoverFromZenodoId,
  probeSpringerCdnDirect,
} from "./supplementary-sources";
import { normalizeDOI } from "./tool-update-metadata/policy";

export type { SupplementaryFileCandidate, SupplementaryFileFilter };
export { downloadAndAttachSupplementary, extractSupplementaryLinksFromHTML };

export interface SupplementaryDiscoveryDiagnostics {
  candidates: SupplementaryFileCandidate[];
  triedSources: string[];
  blockedReason?: string;
}

const ZENODO_DOI_RE = /^10\.5281\/zenodo\.(\d+)$/i;
const FIGSHARE_DOI_RE = /^10\.6084\/m9\.figshare\.(\d+)/i;

function resolveFinalUrl(res: any, fallbackUrl: string): string {
  const fromResp = typeof res?.responseURL === "string" && res.responseURL ? res.responseURL : "";
  const fromChannel = typeof res?.channel?.URI?.spec === "string" && res.channel.URI.spec ? res.channel.URI.spec : "";
  const candidate = fromResp || fromChannel || fallbackUrl;
  return isSafeHttpUrl(candidate) ? candidate : fallbackUrl;
}

async function resolveCrossRefInfo(doi: string, signal?: AbortSignal): Promise<{ publisherUrl?: string; supplementDOIs: string[] }> {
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
  catch {
    return { supplementDOIs: [] };
  }
}

async function discoverFromEuropePmcZip(
  doi: string,
  knownPmcId: string | undefined,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<SupplementaryFileCandidate[]> {
  if (filter === "pdf-only")
    return [];
  try {
    const searchUrl = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=DOI:%22${encodeURIComponent(doi)}%22&format=json&resultType=core`;
    const res = await requestServiceGET("epmc-si", searchUrl, { timeout: 8_000 }, signal);
    const data = parseResponseJSON<{ resultList?: { result?: Array<{ pmcid?: string; hasSuppl?: string }> } }>(res);
    const entry = data?.resultList?.result?.[0];
    const pmcid = entry?.pmcid?.trim() || knownPmcId;
    if (!pmcid || entry?.hasSuppl !== "Y")
      return [];
    return [{
      url: `https://www.ebi.ac.uk/europepmc/webservices/rest/${encodeURIComponent(pmcid)}/supplementaryFiles`,
      filename: `${pmcid}_supplementary.zip`,
      source: "europepmc",
      contentType: "application/zip",
    }];
  }
  catch {
    return [];
  }
}

function figshareMatchesDoi(detail: { doi?: string; title?: string; description?: string; references?: string[] } | undefined, doi: string): boolean {
  if (!detail)
    return false;
  const target = doi.toLowerCase();
  if (detail.doi && detail.doi.toLowerCase().includes(target))
    return true;
  if (Array.isArray(detail.references) && detail.references.some(ref => String(ref || "").toLowerCase().includes(target)))
    return true;
  if (detail.description && detail.description.toLowerCase().includes(target))
    return true;
  if (detail.title && detail.title.toLowerCase().includes(target))
    return true;
  return false;
}

async function discoverFromFigshareSearch(doi: string, filter: SupplementaryFileFilter, signal?: AbortSignal): Promise<SupplementaryFileCandidate[]> {
  try {
    const url = `https://api.figshare.com/v2/articles?search_for=${encodeURIComponent(`"${doi}"`)}&page_size=4`;
    const res = await requestServiceGET("figshare-si", url, { timeout: 10_000 }, signal);
    const articles = parseResponseJSON<Array<{ id?: number; doi?: string }>>(res);
    if (!Array.isArray(articles) || !articles.length)
      return [];

    const out: SupplementaryFileCandidate[] = [];
    for (const article of articles.slice(0, 3)) {
      if (signal?.aborted || !article?.id)
        continue;
      const detailRes = await requestServiceGET("figshare-si-detail", `https://api.figshare.com/v2/articles/${article.id}`, { timeout: 10_000 }, signal);
      const detail = parseResponseJSON<{
        doi?: string;
        title?: string;
        description?: string;
        references?: string[];
        files?: Array<{ download_url?: string; name?: string; mimetype?: string }>;
      }>(detailRes);
      if (!figshareMatchesDoi(detail, doi) && !(article.doi && article.doi.toLowerCase().includes(doi.toLowerCase())))
        continue;
      for (const file of detail?.files || []) {
        const dl = file?.download_url?.trim();
        const name = file?.name?.trim() || deriveFilename(dl || "", out.length + 1);
        if (!dl || !isSafeHttpUrl(dl) || !matchesSupplementaryFilter(dl, name, filter))
          continue;
        out.push({
          url: dl,
          filename: name,
          source: "figshare",
          contentType: file.mimetype || guessMimeType(name),
        });
      }
    }
    return out;
  }
  catch {
    return [];
  }
}

async function scrapePublisherPage(
  targetUrl: string,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<{ candidates: SupplementaryFileCandidate[]; blockedReason?: string }> {
  try {
    const res = await requestGET(targetUrl, {
      responseType: "text",
      timeout: 25_000,
      headers: {
        "User-Agent": SUPPLEMENTARY_BROWSER_UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    }, signal);
    const html = String(res?.responseText || res?.response || "");
    const finalUrl = resolveFinalUrl(res, targetUrl);
    if (!html)
      return { candidates: [] };
    if (/<title[^>]*>\s*(?:client challenge|just a moment|attention required|access denied)/i.test(html))
      return { candidates: [], blockedReason: `Publisher anti-bot challenge (${new URL(finalUrl).hostname})` };
    return { candidates: extractSupplementaryLinksFromHTML(html, finalUrl, filter, "publisher-html") };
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
    const blockedReason = status ? `HTTP ${status} (${host})` : error instanceof Error ? error.message : String(error);
    return { candidates: [], blockedReason };
  }
}

export async function discoverSupplementaryWithDiagnostics(input: {
  doi?: string;
  landingUrl?: string;
  localText?: string;
  filter: SupplementaryFileFilter;
  allowPublisherScrape: boolean;
  maxFiles: number;
}, signal?: AbortSignal): Promise<SupplementaryDiscoveryDiagnostics> {
  const cleanDoi = input.doi ? normalizeDOI(input.doi) : undefined;
  const collected: SupplementaryFileCandidate[] = [];
  const seenUrls = new Set<string>();
  const triedSources: string[] = [];
  let blockedReason: string | undefined;

  const pushUnique = (items: SupplementaryFileCandidate[]) => {
    for (const item of items) {
      if (collected.length >= input.maxFiles)
        break;
      if (seenUrls.has(item.url))
        continue;
      seenUrls.add(item.url);
      collected.push(item);
    }
  };

  // Layer 1: Direct SI URLs and Zenodo/Figshare IDs already present in item Extra / abstract / local PDF text.
  if (input.localText && !signal?.aborted) {
    const refs = extractRepositoryRefsFromText(input.localText);
    if (refs.directUrls.length || refs.zenodoIds.length || refs.figshareIds.length)
      triedSources.push("local-refs");
    pushUnique(refs.directUrls.filter(c => matchesSupplementaryFilter(c.url, c.filename, input.filter)));
    for (const zId of refs.zenodoIds.slice(0, 2)) {
      if (collected.length >= input.maxFiles || signal?.aborted)
        break;
      pushUnique(await discoverFromZenodoId(zId, input.filter, signal));
    }
    for (const fId of refs.figshareIds.slice(0, 2)) {
      if (collected.length >= input.maxFiles || signal?.aborted)
        break;
      pushUnique(await discoverFromFigshareId(fId, input.filter, signal));
    }
  }

  // Layer 2: Official NCBI PMC JATS XML + direct Springer Nature ESM CDN probe (zero bot challenge!).
  let knownPmcId: string | undefined;
  if (collected.length === 0 && cleanDoi && !signal?.aborted) {
    triedSources.push("ncbi-pmc", "springer-cdn");
    const [ncbi, springerDirect] = await Promise.all([
      discoverFromNcbiPmcJats(cleanDoi, input.filter, signal),
      probeSpringerCdnDirect(cleanDoi, input.filter, input.maxFiles, signal),
    ]);
    knownPmcId = ncbi.pmcid;
    pushUnique(ncbi.candidates);
    pushUnique(springerDirect);
  }

  // Layer 3: Publisher HTML page (use encodeURI so "/" in DOI is preserved for doi.org!).
  const candidateUrls: string[] = [];
  if (input.landingUrl && isSafeHttpUrl(input.landingUrl))
    candidateUrls.push(input.landingUrl);
  if (cleanDoi) {
    const doiUrl = `https://doi.org/${encodeURI(cleanDoi)}`;
    if (!candidateUrls.includes(doiUrl))
      candidateUrls.push(doiUrl);
  }
  if (collected.length === 0 && input.allowPublisherScrape && candidateUrls.length && !signal?.aborted) {
    triedSources.push("publisher-html");
    for (const url of candidateUrls) {
      if (signal?.aborted || collected.length > 0)
        break;
      const scraped = await scrapePublisherPage(url, input.filter, signal);
      if (scraped.candidates.length)
        pushUnique(scraped.candidates);
      else if (scraped.blockedReason && !blockedReason)
        blockedReason = scraped.blockedReason;
    }
  }

  // Layer 4: CrossRef relations (Zenodo/Figshare/canonical URL), Figshare DOI search, and Europe PMC ZIP.
  if (collected.length === 0 && cleanDoi && !signal?.aborted) {
    triedSources.push("crossref", "figshare", "europepmc");
    const [crossref, figshare, epmcZip] = await Promise.all([
      resolveCrossRefInfo(cleanDoi, signal),
      discoverFromFigshareSearch(cleanDoi, input.filter, signal),
      discoverFromEuropePmcZip(cleanDoi, knownPmcId, input.filter, signal),
    ]);
    pushUnique(figshare);
    pushUnique(epmcZip);

    if (collected.length === 0 && input.allowPublisherScrape && crossref.publisherUrl && !candidateUrls.includes(crossref.publisherUrl) && !signal?.aborted) {
      const scraped = await scrapePublisherPage(crossref.publisherUrl, input.filter, signal);
      if (scraped.candidates.length)
        pushUnique(scraped.candidates);
      else if (scraped.blockedReason && !blockedReason)
        blockedReason = scraped.blockedReason;
    }

    if (collected.length === 0 && crossref.supplementDOIs.length && !signal?.aborted) {
      for (const suppDoi of crossref.supplementDOIs.slice(0, 3)) {
        if (signal?.aborted || collected.length >= input.maxFiles)
          break;
        const zenodoMatch = suppDoi.match(ZENODO_DOI_RE);
        if (zenodoMatch) {
          pushUnique((await discoverFromZenodoId(zenodoMatch[1], input.filter, signal)).map(c => ({ ...c, source: "crossref-relation" as const })));
          continue;
        }
        const figshareMatch = suppDoi.match(FIGSHARE_DOI_RE);
        if (figshareMatch) {
          pushUnique((await discoverFromFigshareId(figshareMatch[1], input.filter, signal)).map(c => ({ ...c, source: "crossref-relation" as const })));
          continue;
        }
        pushUnique((await discoverFromFigshareSearch(suppDoi, input.filter, signal)).map(c => ({ ...c, source: "crossref-relation" as const })));
      }
    }
  }

  return { candidates: collected, triedSources, blockedReason };
}

export async function discoverSupplementaryFiles(input: {
  doi?: string;
  landingUrl?: string;
  localText?: string;
  filter: SupplementaryFileFilter;
  allowPublisherScrape: boolean;
  maxFiles: number;
}, signal?: AbortSignal): Promise<SupplementaryFileCandidate[]> {
  const result = await discoverSupplementaryWithDiagnostics(input, signal);
  return result.candidates;
}
