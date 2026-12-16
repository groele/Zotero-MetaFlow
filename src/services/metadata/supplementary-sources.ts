import type { SupplementaryFileCandidate, SupplementaryFileFilter } from "./supplementary-patterns";
import { parseResponseJSON, requestGET, requestHEAD, requestServiceGET } from "../network/http";
import { SUPPLEMENTARY_BROWSER_UA } from "./supplementary-attach";
import {
  buildPlosDirectUrl,
  buildSpringerEsmProbeCandidates,
  buildSpringerEsmUrl,
  deriveFilename,
  guessMimeType,
  isSafeHttpUrl,
  matchesSupplementaryFilter,
} from "./supplementary-patterns";

const JATS_SUPPL_BLOCK_RE = /<supplementary-material\b[^>]*>[\s\S]*?<\/supplementary-material>/gi;
const JATS_HREF_RE = /xlink:href=["']([^"']+)["']/gi;
const SPRINGER_DOI_PREFIX_RE = /^10\.(?:1038|1007|1186)\//;

export async function discoverFromZenodoId(
  recordId: string,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<SupplementaryFileCandidate[]> {
  try {
    const res = await requestServiceGET("zenodo-si", `https://zenodo.org/api/records/${encodeURIComponent(recordId)}`, { timeout: 12_000 }, signal);
    const data = parseResponseJSON<{ files?: Array<{ key?: string; links?: { self?: string; download?: string } }> }>(res);
    const out: SupplementaryFileCandidate[] = [];
    for (const file of data?.files || []) {
      const dl = (file?.links?.self || file?.links?.download || "").trim();
      const name = file?.key?.trim() || deriveFilename(dl, out.length + 1);
      if (!dl || !isSafeHttpUrl(dl) || !matchesSupplementaryFilter(dl, name, filter))
        continue;
      out.push({
        url: dl,
        filename: name,
        source: "zenodo",
        contentType: guessMimeType(name),
      });
    }
    return out;
  }
  catch {
    return [];
  }
}

export async function discoverFromFigshareId(
  articleId: string,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<SupplementaryFileCandidate[]> {
  try {
    const res = await requestServiceGET("figshare-si-detail", `https://api.figshare.com/v2/articles/${encodeURIComponent(articleId)}`, { timeout: 12_000 }, signal);
    const detail = parseResponseJSON<{ files?: Array<{ download_url?: string; name?: string; mimetype?: string }> }>(res);
    const out: SupplementaryFileCandidate[] = [];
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
    return out;
  }
  catch {
    return [];
  }
}

export async function resolvePmcIdViaNcbi(doi: string, signal?: AbortSignal): Promise<string | undefined> {
  try {
    const url = `https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/?ids=${encodeURIComponent(doi)}&format=json`;
    const res = await requestServiceGET("ncbi-idconv", url, { timeout: 10_000 }, signal);
    const data = parseResponseJSON<{ records?: Array<{ pmcid?: string }> }>(res);
    const pmcid = data?.records?.[0]?.pmcid?.trim();
    return pmcid && /^PMC\d+$/i.test(pmcid) ? pmcid.toUpperCase() : undefined;
  }
  catch {
    return undefined;
  }
}

export function extractJatsSupplementaryHrefs(xml: string): string[] {
  if (!xml)
    return [];
  const hrefs = new Set<string>();
  for (const block of xml.matchAll(JATS_SUPPL_BLOCK_RE)) {
    for (const m of block[0].matchAll(JATS_HREF_RE)) {
      const clean = m[1]?.trim();
      if (clean && /\.[a-z0-9]{2,5}$/i.test(clean))
        hrefs.add(clean);
    }
  }
  return [...hrefs];
}

export async function discoverFromNcbiPmcJats(
  doi: string,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<{ pmcid?: string; candidates: SupplementaryFileCandidate[] }> {
  const pmcid = await resolvePmcIdViaNcbi(doi, signal);
  if (!pmcid || signal?.aborted)
    return { pmcid, candidates: [] };

  try {
    const xmlUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pmc&id=${encodeURIComponent(pmcid)}`;
    const xmlRes = await requestGET(xmlUrl, {
      responseType: "text",
      timeout: 15_000,
      headers: { "User-Agent": SUPPLEMENTARY_BROWSER_UA },
    }, signal);
    const xml = String(xmlRes?.responseText || xmlRes?.response || "");
    const hrefs = extractJatsSupplementaryHrefs(xml);
    const out: SupplementaryFileCandidate[] = [];

    for (const href of hrefs) {
      if (SPRINGER_DOI_PREFIX_RE.test(doi)) {
        const esmUrl = buildSpringerEsmUrl(doi, href);
        if (matchesSupplementaryFilter(esmUrl, href, filter)) {
          out.push({
            url: esmUrl,
            filename: href,
            source: "springer-cdn",
            contentType: guessMimeType(href),
            referrer: "https://www.nature.com/",
          });
        }
        continue;
      }

      const plos = buildPlosDirectUrl(doi, href);
      if (plos && matchesSupplementaryFilter(plos.url, plos.filename, filter)) {
        out.push(plos);
        continue;
      }

      if (isSafeHttpUrl(href) && matchesSupplementaryFilter(href, deriveFilename(href, out.length + 1), filter)) {
        const name = deriveFilename(href, out.length + 1);
        out.push({
          url: href,
          filename: name,
          source: "pmc-jats",
          contentType: guessMimeType(name),
        });
      }
    }

    return { pmcid, candidates: out };
  }
  catch {
    return { pmcid, candidates: [] };
  }
}

export async function probeSpringerCdnDirect(
  doi: string,
  filter: SupplementaryFileFilter,
  maxFiles: number,
  signal?: AbortSignal,
): Promise<SupplementaryFileCandidate[]> {
  const probes = buildSpringerEsmProbeCandidates(doi, Math.min(maxFiles, 4));
  if (!probes.length)
    return [];

  const confirmed: SupplementaryFileCandidate[] = [];
  for (const probe of probes) {
    if (signal?.aborted || confirmed.length >= maxFiles)
      break;
    if (!matchesSupplementaryFilter(probe.url, probe.filename, filter))
      continue;
    try {
      const res = await requestHEAD(probe.url, {
        timeout: 8_000,
        headers: {
          "User-Agent": SUPPLEMENTARY_BROWSER_UA,
          "Referer": "https://www.nature.com/",
        },
      }, signal);
      const status = Number(res?.status || 0);
      const ct = String((res as any)?.getResponseHeader?.("Content-Type") || "").toLowerCase();
      if (status >= 200 && status < 300 && !ct.includes("text/html")) {
        confirmed.push(probe);
      }
      else if (confirmed.length === 0) {
        // If MOESM1 does not exist at this deterministic filename, stop early.
        break;
      }
      else {
        break;
      }
    }
    catch {
      break;
    }
  }
  return confirmed;
}
