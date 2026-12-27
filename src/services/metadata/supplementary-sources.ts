import type { SupplementaryFileCandidate, SupplementaryFileFilter } from "./supplementary-patterns";
import { parseResponseJSON, requestGET, requestHEAD, requestServiceGET } from "../network/http";
import {
  buildSpringerEsmProbeCandidates,
  deriveFilename,
  extractSupplementaryLinksFromHTML,
  guessMimeType,
  isSafeHttpUrl,
  matchesSupplementaryFilter,
} from "./supplementary-patterns";
import { lookupPmcFiles } from "./supplementary-pmc";

export { extractJatsSupplementaryHrefs } from "./supplementary-pmc";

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
    const data = parseResponseJSON<{ metadata?: { resource_type?: { type?: string } }; files?: Array<{ key?: string; links?: { self?: string; download?: string } }> }>(res);
    if (/^(?:software|code)$/i.test(data?.metadata?.resource_type?.type || ""))
      return { candidates: [] };
    const out: SupplementaryFileCandidate[] = [];
    for (const file of (data?.files || []).slice(0, 25)) {
      const dl = (file?.links?.download || file?.links?.self || "").trim().replace(/^(https:\/\/zenodo\.org\/api\/records\/\d+\/files\/[^/?#]+)$/, "$1/content");
      const name = file?.key?.trim() || deriveFilename(dl, out.length + 1);
      if (!dl || !isSafeHttpUrl(dl) || !matchesSupplementaryFilter(dl, name, filter))
        continue;
      out.push({
        url: dl,
        filename: name,
        source: "zenodo",
        kind: data.metadata?.resource_type?.type === "dataset" ? "related-dataset" : "supplementary",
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
    const detail = parseResponseJSON<{ defined_type_name?: string; files?: Array<{ download_url?: string; name?: string; mimetype?: string }> }>(res);
    if (/^(?:software|code)$/i.test(detail?.defined_type_name || ""))
      return { candidates: [] };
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
        kind: detail.defined_type_name === "dataset" ? "related-dataset" : "supplementary",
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

export async function discoverFromNcbiPmcJats(
  doi: string,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<{ pmcid?: string; candidates: SupplementaryFileCandidate[]; error?: string }> {
  const { pmcid, error: idError } = await resolvePmcIdViaNcbi(doi, signal);
  if (!pmcid || signal?.aborted)
    return { pmcid, candidates: [], error: idError };

  try {
    return { pmcid, candidates: await lookupPmcFiles(pmcid, doi, filter, signal) };
  }
  catch (error) {
    return { pmcid, candidates: [], error: formatSourceError("ncbi-pmc", error) };
  }
}

export async function probePublisherCdnDirect(
  doi: string,
  filter: SupplementaryFileFilter,
  maxProbes: number,
  signal?: AbortSignal,
): Promise<SourceDiscoveryResult> {
  const probes = buildSpringerEsmProbeCandidates(doi, Math.min(maxProbes, 6));
  const rsc = /^10\.1039\/(([cd]\d)([a-z]{2})\d{5}[a-z])$/i.exec(doi.toLowerCase());
  if (rsc) {
    const filename = `${rsc[1]}1.pdf`;
    probes.push({
      url: `https://www.rsc.org/suppdata/${rsc[2]}/${rsc[3]}/${rsc[1]}/${filename}`,
      filename,
      source: "rsc-direct",
      contentType: "application/pdf",
      referrer: "https://pubs.rsc.org/",
    });
  }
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
          Referer: probe.referrer || "https://www.nature.com/",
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
        Accept: "text/html,application/pdf,*/*;q=0.8",
      },
    }, signal);
    const status = Number(res?.status || 0);
    if (status === 404)
      return { candidates: [] };
    const ct = String((res as any)?.getResponseHeader?.("Content-Type") || "").toLowerCase();
    const finalUrl = String((res as any)?.responseURL || smUrl);
    if (ct.includes("application/pdf") || ct.includes("application/zip")) {
      const derived = deriveFilename(finalUrl, 1);
      const filename = derived.endsWith(".pending")
        ? `APS_${doi.split("/").pop()}.${ct.includes("application/pdf") ? "pdf" : "zip"}`
        : derived;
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
      .map(c => ({ ...c, source: "aps-direct" as const }));
    return { candidates: extracted };
  }
  catch (error: any) {
    const status = Number(error?.status || error?.xmlhttp?.status || 0);
    if (status === 404)
      return { candidates: [] };
    return { candidates: [], error: formatSourceError("aps-direct", error) };
  }
}
