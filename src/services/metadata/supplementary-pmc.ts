import type { SupplementaryFileCandidate, SupplementaryFileFilter } from "./supplementary-patterns";
import { requestGET } from "../network/http";
import { buildPlosDirectUrl, buildSpringerEsmUrl, deriveFilename, guessMimeType, isSafeHttpUrl, matchesSupplementaryFilter } from "./supplementary-patterns";

const OPEN_PMC = "https://pmc-oa-opendata.s3.amazonaws.com/";
const SUPPLEMENT = /<supplementary-material\b[^>]*?(?:\/>|>[\s\S]*?<\/supplementary-material>)/gi;
const MEDIA = /<(?:supplementary-material|media|inline-supplementary-material)\b[^>]*?\s(?:xlink:)?href\s*=\s*["']([^"']+)["']/gi;
const DOI = /<article-id\b[^>]*\spub-id-type=["']doi["'][^>]*>([^<]+)<\/article-id>/i;

function attachments(xml: string) {
  const files = new Map<string, boolean>();
  for (const block of xml.matchAll(SUPPLEMENT)) {
    const data = /\b(?:source|raw|underlying)\s+data\b/i.test(block[0].replace(/<[^>]+>/g, " "));
    for (const m of block[0].matchAll(MEDIA)) {
      const href = m[1].trim().replaceAll("&amp;", "&");
      if (/\.[a-z0-9]{2,5}(?:\?|$)/i.test(href))
        files.set(href, data);
    }
  }
  return files;
}

export function extractJatsSupplementaryHrefs(xml: string) {
  return [...attachments(xml).keys()];
}

// Only use the newest listed version. Figures, main texts and prior versions
// are never candidates merely because they share the article prefix.
export function pmcInventory(pmcid: string, listing: string) {
  const objects = new Map<number, Set<string>>();
  for (const m of listing.matchAll(/<Key>(PMC\d+)\.(\d+)\/([^/<]+)<\/Key>/g)) {
    if (m[1] !== pmcid)
      continue;
    const version = Number(m[2]);
    const names = objects.get(version) ?? new Set<string>();
    names.add(m[3].replaceAll("&amp;", "&"));
    objects.set(version, names);
  }
  const version = Math.max(...objects.keys());
  const prefix = `${pmcid}.${version}`;
  const files = objects.get(version);
  if (!files?.has(`${prefix}.xml`))
    return;
  return { files, base: `${OPEN_PMC}${prefix}/`, xmlUrl: `${OPEN_PMC}${prefix}/${prefix}.xml` };
}

export function jatsCandidates(
  doi: string,
  xml: string,
  filter: SupplementaryFileFilter,
  inventory?: ReturnType<typeof pmcInventory>,
) {
  const articleDoi = xml.match(DOI)?.[1]?.trim().toLowerCase();
  if ((articleDoi || inventory) && articleDoi !== doi.toLowerCase())
    return [];
  const out: SupplementaryFileCandidate[] = [];
  for (const [href, data] of attachments(xml)) {
    const name = isSafeHttpUrl(href) ? deriveFilename(href, out.length + 1) : href;
    if (!matchesSupplementaryFilter(href, name, filter) || /[\\/:]/.test(name))
      continue;
    const alt = inventory?.files.has(name) ? inventory.base + encodeURIComponent(name) : undefined;
    const kind = data ? "related-dataset" : "supplementary";
    const common = { filename: name, contentType: guessMimeType(name) };
    const plos = buildPlosDirectUrl(doi, name);
    let candidate: SupplementaryFileCandidate | undefined;
    if (isSafeHttpUrl(href))
      candidate = { ...common, url: href, source: "pmc-jats" };
    else if (plos)
      candidate = plos;
    else if (/^10\.(?:1038|1007|1186)\//.test(doi) && /MOESM\d+/i.test(name))
      candidate = { ...common, url: buildSpringerEsmUrl(doi, name), source: "springer-cdn", referrer: "https://www.nature.com/" };
    else if (alt)
      candidate = { ...common, url: alt, source: "pmc-open" };
    if (candidate) {
      candidate.kind = kind;
      if (alt && candidate.url !== alt)
        candidate.alternateUrl = alt;
      out.push(candidate);
    }
    if (out.length === 50)
      break;
  }
  return out;
}

async function xmlText(url: string, signal?: AbortSignal) {
  const res = await requestGET(url, { responseType: "text", timeout: 8_000 }, signal);
  return String(res.responseText || res.response || "");
}

export async function lookupPmcFiles(pmcid: string, doi: string, filter: SupplementaryFileFilter, signal?: AbortSignal) {
  try {
    const listing = await xmlText(`${OPEN_PMC}?list-type=2&prefix=${pmcid}.`, signal);
    const inventory = pmcInventory(pmcid, listing);
    if (inventory && !signal?.aborted) {
      const xml = await xmlText(inventory.xmlUrl, signal);
      if (xml.match(DOI)?.[1]?.trim().toLowerCase() === doi.toLowerCase())
        return jatsCandidates(doi, xml, filter, inventory);
    }
  }
  catch {
    // Articles outside the open archive may still have publisher links in JATS.
  }
  if (signal?.aborted)
    return [];
  const xml = await xmlText(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pmc&id=${pmcid}`, signal);
  return jatsCandidates(doi, xml, filter);
}
