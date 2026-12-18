import type { SupplementaryFileCandidate, SupplementaryFileFilter, SupplementaryKind } from "./supplementary-patterns";
import type { SourceDiscoveryResult } from "./supplementary-sources";
import { parseResponseJSON, requestHEAD, requestServiceGET } from "../network/http";
import {
  buildElsevierCdnProbeCandidates,
  deriveFilename,
  guessMimeType,
  isSafeHttpUrl,
  matchesSupplementaryFilter,
} from "./supplementary-patterns";
import { SUPPLEMENTARY_BROWSER_UA } from "./supplementary-transfer";
import { normalizeDOI } from "./tool-update-metadata/policy";

const ZENODO_ALLOWED_RELATIONS = new Set([
  "issupplementto",
  "isdocumentedby",
  "ispartof",
]);

const DRYAD_ALLOWED_RELATIONS = new Set([
  "primary_article",
  "issupplementto",
  "article",
]);

const FIGSHARE_REJECTED_TYPES = new Set([
  "software",
  "code",
  "presentation",
  "poster",
  "thesis",
  "preprint",
  "book",
  "conference contribution",
]);

const FORMAL_SI_TEXT_RE = /\b(?:supplement(?:ary|al)?\s+(?:info(?:rmation)?|material|file|table|figure|text|appendix|pdf|note)|supporting\s+info(?:rmation)?|additional\s+file|electronic\s+supplementary|extended\s+data|esm\d*)\b/i;
const DATASET_ONLY_TEXT_RE = /\b(?:source\s+data|raw\s+data|dataset|data\s+set|replication\s+data|code\s+and\s+data|github|repository)\b/i;

function formatMirrorError(source: string, error: any): string {
  const status = Number(error?.status || error?.xmlhttp?.status || 0);
  if (status === 404)
    return "";
  return status ? `${source}: HTTP ${status}` : `${source}: ${error instanceof Error ? error.message : String(error)}`;
}

function matchesExactDoi(raw: string | undefined, targetDoi: string): boolean {
  if (!raw)
    return false;
  const cleaned = normalizeDOI(String(raw).trim());
  return Boolean(cleaned && cleaned.toLowerCase() === targetDoi.toLowerCase());
}

function classifyFigshareRecord(
  detail: { resource_doi?: string; doi?: string; title?: string; description?: string; defined_type_name?: string; references?: string[] } | undefined,
  articleDoi: string | undefined,
  doi: string,
): SupplementaryKind | null {
  const typeName = String(detail?.defined_type_name || "").trim().toLowerCase();
  if (typeName && FIGSHARE_REJECTED_TYPES.has(typeName))
    return null;

  const metaText = `${detail?.title || ""} ${detail?.description || ""}`;
  const parent = detail?.resource_doi;
  if (parent && !matchesExactDoi(parent, doi) && !matchesExactDoi(detail?.doi, doi))
    return null;
  const child = normalizeDOI(detail?.doi || articleDoi || "")?.toLowerCase() || "";
  const exactChild = /^10\.1021\//.test(doi) && child.startsWith(doi.toLowerCase())
    && /^\.s\d{3,}(?:\.v\d+)?$/.test(child.slice(doi.length));
  if (exactChild)
    return "supplementary";
  const isDirectDoi = matchesExactDoi(articleDoi, doi) || matchesExactDoi(detail?.doi, doi);
  const isRefDoi = matchesExactDoi(parent, doi) || Boolean(Array.isArray(detail?.references) && detail.references.some(ref => matchesExactDoi(ref, doi)));
  if (!isDirectDoi && !isRefDoi)
    return null;

  if (DATASET_ONLY_TEXT_RE.test(metaText) && !FORMAL_SI_TEXT_RE.test(metaText))
    return "related-dataset";
  if (FORMAL_SI_TEXT_RE.test(metaText) || isDirectDoi)
    return typeName === "dataset" ? "related-dataset" : "supplementary";
  return null;
}

export async function discoverFromFigshareSearch(
  doi: string,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<SourceDiscoveryResult> {
  try {
    const articles = new Map<number, string | undefined>();
    const errors: string[] = [];
    const acs = /^10\.1021\//.test(doi);
    const filters = [`resource_doi=${encodeURIComponent(doi)}`, `doi=${encodeURIComponent(doi)}`];
    if (acs && !/\.s\d{3,}$/i.test(doi))
      filters.push(`doi=${encodeURIComponent(`${doi}.s001`)}`);
    await Promise.all(filters.map(async (query) => {
      try {
        const res = await requestServiceGET("figshare-si", `https://api.figshare.com/v2/articles?${query}&page_size=20`, { timeout: 10_000 }, signal);
        const list = parseResponseJSON<Array<{ id: number; doi?: string }>>(res);
        if (Array.isArray(list)) {
          for (const article of list) {
            if (Number.isSafeInteger(article?.id) && article.id > 0)
              articles.set(article.id, article.doi);
          }
        }
      }
      catch (error) {
        errors.push(formatMirrorError("figshare", error));
      }
    }));
    const out: SupplementaryFileCandidate[] = [];
    const ids = [...articles.keys()].sort((a, b) => a - b).slice(0, 20);
    const load = async (id: number) => {
      if (signal?.aborted)
        return;
      const article = { id, doi: articles.get(id) };
      const detailRes = await requestServiceGET("figshare-si-detail", `https://api.figshare.com/v2/articles/${article.id}`, { timeout: 10_000 }, signal);
      const detail = parseResponseJSON<{
        doi?: string;
        resource_doi?: string;
        title?: string;
        description?: string;
        defined_type_name?: string;
        references?: string[];
        files?: Array<{ download_url?: string; name?: string; mimetype?: string }>;
      }>(detailRes);
      const kind = classifyFigshareRecord(detail, article.doi, doi);
      if (!kind)
        return;
      for (const file of (detail?.files || []).slice(0, 25)) {
        const dl = file?.download_url?.trim();
        const name = file?.name?.trim() || deriveFilename(dl || "", out.length + 1);
        if (!dl || !isSafeHttpUrl(dl) || !matchesSupplementaryFilter(dl, name, filter))
          continue;
        out.push({
          url: dl,
          filename: name,
          source: "figshare",
          kind,
          contentType: file.mimetype || guessMimeType(name),
        });
      }
    };
    for (let i = 0; i < ids.length && !signal?.aborted; i += 4) {
      await Promise.all(ids.slice(i, i + 4).map(id => load(id).catch((error) => {
        errors.push(formatMirrorError("figshare-detail", error));
      })));
    }
    out.sort((a, b) => a.filename.localeCompare(b.filename));
    return { candidates: out, error: errors.find(Boolean) };
  }
  catch (error) {
    const msg = formatMirrorError("figshare", error);
    return { candidates: [], error: msg || undefined };
  }
}

export async function discoverFromZenodoSearch(
  doi: string,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<SourceDiscoveryResult> {
  try {
    const q = encodeURIComponent(`related.identifier:"${doi}"`);
    const url = `https://zenodo.org/api/records?q=${q}&size=3`;
    const res = await requestServiceGET("zenodo-si-search", url, { timeout: 10_000 }, signal);
    const data = parseResponseJSON<{
      hits?: {
        hits?: Array<{
          metadata?: {
            title?: string;
            resource_type?: { type?: string };
            related_identifiers?: Array<{ identifier?: string; relation?: string }>;
          };
          files?: Array<{ key?: string; links?: { self?: string; download?: string } }>;
        }>;
      };
    }>(res);
    const out: SupplementaryFileCandidate[] = [];
    for (const hit of data?.hits?.hits || []) {
      const related = hit?.metadata?.related_identifiers || [];
      const matchedRel = related.find((r) => {
        if (!matchesExactDoi(r?.identifier, doi))
          return false;
        const rel = String(r?.relation || "").trim().toLowerCase();
        return Boolean(rel && ZENODO_ALLOWED_RELATIONS.has(rel));
      });
      if (!matchedRel)
        continue;
      const resourceType = String(hit?.metadata?.resource_type?.type || "").toLowerCase();
      if (resourceType === "software")
        continue;
      const title = String(hit?.metadata?.title || "");
      const kind: SupplementaryKind = resourceType !== "dataset" && FORMAL_SI_TEXT_RE.test(title) && !DATASET_ONLY_TEXT_RE.test(title)
        ? "supplementary"
        : "related-dataset";
      for (const file of (hit?.files || []).slice(0, 25)) {
        const dl = (file?.links?.self || file?.links?.download || "").trim();
        const name = file?.key?.trim() || deriveFilename(dl, out.length + 1);
        if (!dl || !isSafeHttpUrl(dl) || !matchesSupplementaryFilter(dl, name, filter))
          continue;
        out.push({
          url: dl,
          filename: name,
          source: "zenodo",
          kind,
          contentType: guessMimeType(name),
        });
      }
    }
    return { candidates: out };
  }
  catch (error) {
    const msg = formatMirrorError("zenodo", error);
    return { candidates: [], error: msg || undefined };
  }
}

export async function discoverFromDryadSearch(
  doi: string,
  filter: SupplementaryFileFilter,
  signal?: AbortSignal,
): Promise<SourceDiscoveryResult> {
  try {
    const url = `https://datadryad.org/api/v2/search?q=${encodeURIComponent(doi)}&per_page=3`;
    const res = await requestServiceGET("dryad-si", url, { timeout: 10_000 }, signal);
    const data = parseResponseJSON<{
      _embedded?: {
        "stash:datasets"?: Array<{
          identifier?: string;
          relatedWorks?: Array<{ identifier?: string; relationship?: string }>;
          _links?: { "stash:version"?: { href?: string } };
        }>;
      };
    }>(res);
    const out: SupplementaryFileCandidate[] = [];
    for (const ds of data?._embedded?.["stash:datasets"] || []) {
      if (signal?.aborted)
        break;
      const matches = matchesExactDoi(ds?.identifier, doi)
        || (ds?.relatedWorks || []).some((w) => {
          if (!matchesExactDoi(w?.identifier, doi))
            return false;
          const rel = String(w?.relationship || "").trim().toLowerCase();
          return Boolean(rel && DRYAD_ALLOWED_RELATIONS.has(rel));
        });
      const versionHref = ds?._links?.["stash:version"]?.href;
      if (!matches || !versionHref)
        continue;
      const filesUrl = new URL(`${versionHref.replace(/\/$/, "")}/files`, "https://datadryad.org").toString();
      const filesRes = await requestServiceGET("dryad-si-files", filesUrl, { timeout: 10_000 }, signal);
      const filesData = parseResponseJSON<{
        _embedded?: {
          "stash:files"?: Array<{
            path?: string;
            mimeType?: string;
            _links?: { "stash:download"?: { href?: string } };
          }>;
        };
      }>(filesRes);
      for (const file of (filesData?._embedded?.["stash:files"] || []).slice(0, 25)) {
        const dlHref = file?._links?.["stash:download"]?.href;
        if (!dlHref)
          continue;
        const dl = new URL(dlHref, "https://datadryad.org").toString();
        const name = file?.path?.trim() || deriveFilename(dl, out.length + 1);
        if (!isSafeHttpUrl(dl) || !matchesSupplementaryFilter(dl, name, filter))
          continue;
        out.push({
          url: dl,
          filename: name,
          source: "dryad",
          kind: "related-dataset",
          contentType: file.mimeType || guessMimeType(name),
        });
      }
    }
    return { candidates: out };
  }
  catch (error) {
    const msg = formatMirrorError("dryad", error);
    return { candidates: [], error: msg || undefined };
  }
}

export async function discoverFromEuropePmcZip(
  doi: string,
  knownPmcId: string | undefined,
  signal?: AbortSignal,
): Promise<SourceDiscoveryResult> {
  try {
    const searchUrl = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=DOI:%22${encodeURIComponent(doi)}%22&format=json&resultType=core`;
    const res = await requestServiceGET("epmc-si", searchUrl, { timeout: 8_000 }, signal);
    const data = parseResponseJSON<{ resultList?: { result?: Array<{ pmcid?: string; hasSuppl?: string }> } }>(res);
    const entry = data?.resultList?.result?.[0];
    const pmcid = entry?.pmcid?.trim() || knownPmcId;
    if (!pmcid || entry?.hasSuppl !== "Y")
      return { candidates: [] };
    return {
      candidates: [{
        url: `https://www.ebi.ac.uk/europepmc/webservices/rest/${encodeURIComponent(pmcid)}/supplementaryFiles`,
        filename: `${pmcid}_supplementary.zip`,
        source: "europepmc",
        kind: "supplementary",
        contentType: "application/zip",
      }],
    };
  }
  catch (error) {
    const msg = formatMirrorError("europepmc", error);
    return { candidates: [], error: msg || undefined };
  }
}

export async function probeElsevierCdnByPii(
  pii: string,
  filter: SupplementaryFileFilter,
  maxProbes: number,
  signal?: AbortSignal,
): Promise<SourceDiscoveryResult> {
  const probes = buildElsevierCdnProbeCandidates(pii, filter, Math.min(maxProbes, 6));
  if (!probes.length)
    return { candidates: [] };
  const confirmed: SupplementaryFileCandidate[] = [];
  const matchedSlot = new Set<number>();
  for (const probe of probes) {
    if (signal?.aborted)
      break;
    const slotMatch = probe.filename.match(/-mmc(\d+)\./i);
    const slot = slotMatch ? Number(slotMatch[1]) : 0;
    if (slot > 1 && matchedSlot.size === 0)
      break;
    if (slot > 0 && matchedSlot.has(slot))
      continue;
    try {
      const res = await requestHEAD(probe.url, {
        timeout: 8_000,
        headers: {
          "User-Agent": SUPPLEMENTARY_BROWSER_UA,
          "Referer": "https://www.sciencedirect.com/",
        },
      }, signal);
      const status = Number(res?.status || 0);
      const ct = String((res as any)?.getResponseHeader?.("Content-Type") || "").toLowerCase();
      if (status >= 200 && status < 300 && !ct.includes("text/html")) {
        confirmed.push({ ...probe, kind: "supplementary" });
        if (slot > 0)
          matchedSlot.add(slot);
      }
    }
    catch {
      // Try next extension for this slot
    }
  }
  return { candidates: confirmed };
}
