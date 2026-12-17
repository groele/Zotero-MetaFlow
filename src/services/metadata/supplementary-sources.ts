import type { SupplementaryFileCandidate, SupplementaryFileFilter } from "./supplementary-patterns";
import { parseResponseJSON, requestGET, requestHEAD, requestServiceGET } from "../network/http";
import {
  buildPlosDirectUrl,
  buildSpringerEsmProbeCandidates,
  buildSpringerEsmUrl,
  deriveFilename,
  extractSupplementaryLinksFromHTML,
  guessMimeType,
  isSafeHttpUrl,
  matchesSupplementaryFilter,
} from "./supplementary-patterns";
import { SUPPLEMENTARY_BROWSER_UA } from "./supplementary-transfer";

const JATS_SUPPL_BLOCK_RE = /<supplementary-material\b[^>]*>[\s\S]*?<\/supplementary-material>/gi;
const JATS_HREF_RE = /xlink:href=["']([^"']+)["']/gi;
const SPRINGER_DOI_PREFIX_RE = /^10\.(?:1038|1007|1186)\//;

export interface SourceDiscoveryResult {
  candidates: SupplementaryFileCandidate[];
  error?: string;
}

function formatSourceError(prefix: string, error: any): string {
  const status = Number(error?.status || error?.xmlhttp?.status || 0);
  return status ? `${prefix}: HTTP ${status}` : `${prefix}: ${error instanceof Error ? error.message : String(error)}`;
}

export async function discoverFromZenodoId(
  recordId: string,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<SourceDiscoveryResult> {
  try {
    const res = await requestServiceGET("zenodo-si", `https://zenodo.org/api/records/${encodeURIComponent(recordId)}`, { timeout: 12_000 }, signal);
    const data = parseResponseJSON<{ files?: Array<{ key?: string; links?: { self?: string; download?: string } }> }>(res);
    const out: SupplementaryFileCandidate[] = [];
    for (const file of (data?.files || []).slice(0, 25)) {
      const dl = (file?.links?.self || file?.links?.download || "").trim();
      const name = file?.key?.trim() || deriveFilename(dl, out.length + 1);
      if (!dl || !isSafeHttpUrl(dl) || !matchesSupplementaryFilter(dl, name, filter))
        continue;
      out.push({
        url: dl,
        filename: name,
        source: "zenodo",
        kind: "supplementary",
        contentType: guessMimeType(name),
      });
    }
    return { candidates: out };
  }
  catch (error) {
    return { candidates: [], error: formatSourceError("zenodo-id", error) };
  }
}

export async function discoverFromFigshareId(
  articleId: string,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<SourceDiscoveryResult> {
  try {
    const res = await requestServiceGET("figshare-si-detail", `https://api.figshare.com/v2/articles/${encodeURIComponent(articleId)}`, { timeout: 12_000 }, signal);
    const detail = parseResponseJSON<{ files?: Array<{ download_url?: string; name?: string; mimetype?: string }> }>(res);
    const out: SupplementaryFileCandidate[] = [];
    for (const file of (detail?.files || []).slice(0, 25)) {
      const dl = file?.download_url?.trim();
      const name = file?.name?.trim() || deriveFilename(dl || "", out.length + 1);
      if (!dl || !isSafeHttpUrl(dl) || !matchesSupplementaryFilter(dl, name, filter))
        continue;
      out.push({
        url: dl,
        filename: name,
        source: "figshare",
        kind: "supplementary",
        contentType: file.mimetype || guessMimeType(name),
      });
    }
    return { candidates: out };
  }
  catch (error) {
    return { candidates: [], error: formatSourceError("figshare-id", error) };
  }
}

export async function resolvePmcIdViaNcbi(doi: string, signal?: AbortSignal): Promise<{ pmcid?: string; error?: string }> {
  try {
    const url = `https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/?ids=${encodeURIComponent(doi)}&format=json`;
    const res = await requestServiceGET("ncbi-idconv", url, { timeout: 10_000 }, signal);
    const data = parseResponseJSON<{ records?: Array<{ pmcid?: string }> }>(res);
    const pmcid = data?.records?.[0]?.pmcid?.trim();
    return { pmcid: pmcid && /^PMC\d+$/i.test(pmcid) ? pmcid.toUpperCase() : undefined };
  }
  catch (error) {
    return { error: formatSourceError("ncbi-idconv", error) };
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
): Promise<{ pmcid?: string; candidates: SupplementaryFileCandidate[]; error?: string }> {
  const { pmcid, error: idError } = await resolvePmcIdViaNcbi(doi, signal);
  if (!pmcid || signal?.aborted)
    return { pmcid, candidates: [], error: idError };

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

    for (const href of hrefs.slice(0, 25)) {
      if (SPRINGER_DOI_PREFIX_RE.test(doi)) {
        const esmUrl = buildSpringerEsmUrl(doi, href);
        if (matchesSupplementaryFilter(esmUrl, href, filter)) {
          out.push({
            url: esmUrl,
            filename: href,
            source: "springer-cdn",
            kind: "supplementary",
            contentType: guessMimeType(href),
            referrer: "https://www.nature.com/",
          });
        }
        continue;
      }

      const plos = buildPlosDirectUrl(doi, href);
      if (plos && matchesSupplementaryFilter(plos.url, plos.filename, filter)) {
        out.push({ ...plos, kind: "supplementary" });
        continue;
      }

      if (isSafeHttpUrl(href) && matchesSupplementaryFilter(href, deriveFilename(href, out.length + 1), filter)) {
        const name = deriveFilename(href, out.length + 1);
        out.push({
          url: href,
          filename: name,
          source: "pmc-jats",
          kind: "supplementary",
          contentType: guessMimeType(name),
        });
      }
    }

    return { pmcid, candidates: out };
  }
  catch (error) {
    return { pmcid, candidates: [], error: formatSourceError("ncbi-pmc", error) };
  }
}

export async function probeSpringerCdnDirect(
  doi: string,
  filter: SupplementaryFileFilter,
  maxProbes: number,
  signal?: AbortSignal,
): Promise<SourceDiscoveryResult> {
  const probes = buildSpringerEsmProbeCandidates(doi, Math.min(maxProbes, 6));
  if (!probes.length)
    return { candidates: [] };

  const confirmed: SupplementaryFileCandidate[] = [];
  for (const probe of probes) {
    if (signal?.aborted)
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
        confirmed.push({ ...probe, kind: "supplementary" });
      }
      else {
        break;
      }
    }
    catch {
      break;
    }
  }
  return { candidates: confirmed };
}

export async function discoverFromApsSupplemental(
  doi: string,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<SourceDiscoveryResult> {
  if (!/^10\.1103\//.test(doi.trim()))
    return { candidates: [] };
  const smUrl = `https://link.aps.org/supplemental/${encodeURI(doi.trim())}`;
  try {
    const res = await requestGET(smUrl, {
      responseType: "text",
      timeout: 15_000,
      headers: {
        "User-Agent": SUPPLEMENTARY_BROWSER_UA,
        "Accept": "text/html,application/pdf,*/*;q=0.8",
      },
    }, signal);
    const status = Number(res?.status || 0);
    if (status === 404)
      return { candidates: [] };
    const ct = String((res as any)?.getResponseHeader?.("Content-Type") || "").toLowerCase();
    const finalUrl = String((res as any)?.responseURL || smUrl);
    if (ct.includes("application/pdf") || ct.includes("application/zip")) {
      const filename = deriveFilename(finalUrl, 1);
      if (matchesSupplementaryFilter(finalUrl, filename, filter)) {
        return {
          candidates: [{
            url: finalUrl,
            filename,
            source: "aps-direct",
            kind: "supplementary",
            contentType: ct.split(";")[0].trim() || guessMimeType(filename),
            referrer: "https://journals.aps.org/",
          }],
        };
      }
      return { candidates: [] };
    }
    const html = String(res?.responseText || res?.response || "");
    if (!html)
      return { candidates: [] };
    const extracted = extractSupplementaryLinksFromHTML(html, finalUrl, filter, "publisher-html")
      .slice(0, 20)
      .map(c => ({ ...c, source: "aps-direct" as const, kind: "supplementary" as const }));
    return { candidates: extracted };
  }
  catch (error: any) {
    const status = Number(error?.status || error?.xmlhttp?.status || 0);
    if (status === 404)
      return { candidates: [] };
    return { candidates: [], error: formatSourceError("aps-direct", error) };
  }
}
