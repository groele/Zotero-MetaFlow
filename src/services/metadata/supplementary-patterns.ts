/**
 * Publisher supplementary material (SI) link extraction, deterministic URL builders,
 * MIME mapping, and binary payload validation.
 * Publisher HTML patterns adapted from MIT-licensed Israfil-Hossen/zotero-supplementary-downloader
 * (Copyright (c) 2026 Israfil Hossen) and extended for Springer ESM CDN, NCBI PMC JATS XML,
 * PLOS direct files, Zenodo, Figshare, and Elsevier embedded links.
 */

export type SupplementaryFileFilter = "all" | "pdf-only";
export type SupplementaryKind = "supplementary" | "related-dataset";

export type SupplementarySource
  = | "springer-cdn"
    | "elsevier-cdn"
    | "plos-direct"
    | "zenodo"
    | "figshare"
    | "dryad"
    | "publisher-html"
    | "pmc-jats"
    | "europepmc"
    | "crossref-relation"
    | "local-pdf-link";

export interface SupplementaryFileCandidate {
  url: string;
  filename: string;
  source: SupplementarySource;
  kind?: SupplementaryKind;
  contentType?: string;
  referrer?: string;
}

const IGNORED_ASSET_EXT_RE = /\.(?:css|js|mjs|ico|svg|gif|woff2?|ttf|eot|webp)(?:$|[?#])/i;
const ALLOWED_EXTENSIONS_RE = /\.(?:pdf|docx?|xlsx?|pptx?|zip|gz|tar|csv|tsv|txt|rtf|xml|mp4|png|jpe?g|tiff?)(?:$|[?#])/i;
const PDF_EXTENSION_RE = /\.pdf(?:$|[?#])/i;
const EXTENSIONLESS_SI_ENDPOINT_RE = /\/(?:action\/downloadSupplement|doi\/suppl\/|supplementaryFiles\b|ndownloader\/files\/|files\/\d+|article\/file\?type=supplementary)/i;

const ANCHOR_RE = /<a\b[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
const SUPPL_TEXT_RE = /supplementary|supporting\s+information|additional\s+file|electronic\s+supplementary|extended\s+data|source\s+data|appendix/i;
const HREF_ATTR_RE = /href=["']([^"'#]+)["']/gi;
const ELSEVIER_CDN_RE = /https?:\/\/ars\.els-cdn\.com\/content\/image\/[^"'\s<>\\]+mmc\d+\.[a-z0-9]{2,5}/gi;
const SPRINGER_ESM_RE = /https?:\/\/static-content\.springer\.com\/esm\/[^"'\s<>\\]+\.[a-z0-9]{2,5}/gi;
const ZENODO_ID_RE = /(?:10\.5281\/zenodo\.|zenodo\.org\/records?\/)(\d{4,12})/gi;
const FIGSHARE_ID_RE = /(?:10\.6084\/m9\.figshare\.|figshare\.com\/articles\/[^/\s]+\/[^/\s]+\/)(\d{4,12})/gi;
const SPRINGER_MODERN_DOI_RE = /^10\.(?:1038|1007|1186)\/s(\d{4,5})-(\d{3})-(\d+)-[a-z0-9]+$/i;
const ELSEVIER_PII_RE = /(?:\/pii\/|1-s2\.0-)([SB]\d{15,17}[X\d]?)/i;

const MIME_MAP: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
  gz: "application/gzip",
  tar: "application/x-tar",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  txt: "text/plain",
  rtf: "application/rtf",
  xml: "application/xml",
  mp4: "video/mp4",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  tif: "image/tiff",
  tiff: "image/tiff",
};

const GENERIC_SUPPL_URL_PATTERNS: readonly RegExp[] = [
  /MOESM\d+/i,
  /MediaObjects\//i,
  /static-content\.springer\.com\/esm\//i,
  /\/ESM[_\d]/i,
  /\/doi\/suppl\/|suppl_file/i,
  /action\/downloadSupplement|asset\/supinfo/i,
  /[/-]mmc\d+\.[a-z0-9]{2,5}/i,
  /suppdata|\/esi\//i,
  /type=supplementary/i,
  /\/sapp\/|_sm\.pdf|pnas\.\d+SI|suppl\/DC\d/i,
  /\/articles\/instance\/\d+\/bin\/[^"']+\.[a-z0-9]{2,5}/i,
  /figshare\.com\/[^"']*(?:download|ndownloader|files)/i,
  /\/s\d+[_-](?:file|table|text|figure|appendix)/i,
  /pone\.s\d+/i,
  /media-\d+\.[a-z0-9]{2,5}/i,
  /\/(?:supplementary|supporting|additional)[_-]?(?:material|info(?:rmation)?|data|file|table|figure)/i,
];

function getDomainPatterns(hostname: string): readonly RegExp[] {
  if (hostname.includes("sciencedirect.com") || hostname.includes("elsevier.com"))
    return [/[/-]mmc\d+/i, /ars\.els-cdn\.com\/content\/image\/[^"']+mmc\d+/i, /suppl/i, /appendix/i];
  if (hostname.includes("nature.com") || hostname.includes("springer.com") || hostname.includes("springerlink.com") || hostname.includes("biomedcentral.com"))
    return [/MediaObjects\//i, /static-content\.springer\.com/i, /MOESM\d+/i, /ESM[_\d]/i, /figshare\.com\/[^"']*(?:download|ndownloader|files)/i, /\/(?:esm|suppl|supplement)\//i];
  if (hostname.includes("wiley.com"))
    return [/action\/downloadSupplement/i, /asset\/supinfo/i, /supp(?:orting|lemental|lementary)?/i];
  if (hostname.includes("plos.org") || hostname.includes("plosone.org"))
    return [/type=supplementary/i, /s\d+[_-](?:file|table|text|figure|appendix)/i, /pone\.s\d+/i];
  if (hostname.includes("pnas.org") || hostname.includes("science.org") || hostname.includes("sciencemag.org") || hostname.includes("acs.org") || hostname.includes("tandfonline.com"))
    return [/\/doi\/suppl\//i, /\/sapp\//i, /pnas\.\d+SI/i, /suppl/i];
  if (hostname.includes("mdpi.com") || hostname.includes("oup.com") || hostname.includes("biorxiv.org") || hostname.includes("medrxiv.org") || hostname.includes("frontiersin.org"))
    return [/supplementary/i, /\/s\d+\b/i, /\.suppl/i, /media-\d+\.[a-z0-9]{2,5}/i];
  if (hostname.includes("ncbi.nlm.nih.gov"))
    return [/\/articles\/instance\/\d+\/bin\/[^"']+\.[a-z0-9]{2,5}/i];
  return [];
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return u.protocol === "https:" || u.protocol === "http:";
  }
  catch {
    return false;
  }
}

export function guessMimeType(filename: string): string {
  const ext = (filename.split(".").pop() || "").toLowerCase();
  return MIME_MAP[ext] || "application/octet-stream";
}

export function deriveFilename(url: string, fallbackIndex: number): string {
  try {
    const parsed = new URL(url);
    const paramFile = parsed.searchParams.get("file") || parsed.searchParams.get("filename") || parsed.searchParams.get("name");
    if (paramFile) {
      const cleanParam = decodeURIComponent(paramFile).replace(/[<>:"/\\|?*]+/g, "_").trim();
      if (cleanParam)
        return cleanParam;
    }
    const plosId = parsed.searchParams.get("type") === "supplementary" ? parsed.searchParams.get("id") : null;
    if (plosId)
      return `${plosId.replace(/^10\.1371\//, "").replace(/[<>:"/\\|?*]+/g, "_")}.zip`;
    const segment = decodeURIComponent(parsed.pathname.split("/").filter(Boolean).pop() || "");
    const clean = segment.replace(/[<>:"/\\|?*]+/g, "_").trim();
    if (clean && /\.[a-z0-9]{2,5}$/i.test(clean))
      return clean;
  }
  catch {
    // Ignore malformed URL
  }
  return `supplementary_${fallbackIndex}.pdf`;
}

export function matchesSupplementaryFilter(url: string, filename: string, filter: SupplementaryFileFilter): boolean {
  if (IGNORED_ASSET_EXT_RE.test(url))
    return false;
  if (filter === "pdf-only")
    return PDF_EXTENSION_RE.test(url) || PDF_EXTENSION_RE.test(filename);
  return ALLOWED_EXTENSIONS_RE.test(url) || ALLOWED_EXTENSIONS_RE.test(filename) || EXTENSIONLESS_SI_ENDPOINT_RE.test(url);
}

export function looksLikeHtmlErrorPage(bytes: Uint8Array, contentType: string, filename: string): boolean {
  const lowerType = (contentType || "").toLowerCase();
  if (/\.html?$/i.test(filename))
    return false;
  if (lowerType.includes("text/html") || lowerType.includes("application/xhtml"))
    return true;
  if (bytes.byteLength < 16)
    return true;
  const head = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 512)).trimStart().toLowerCase();
  if (head.startsWith("<!doctype html") || head.startsWith("<html") || head.startsWith("<head"))
    return true;
  if (/\.pdf$/i.test(filename) || lowerType === "application/pdf") {
    const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
    if (!isPdf)
      return true;
  }
  if (/\.(?:zip|docx|xlsx|pptx)$/i.test(filename) || lowerType === "application/zip") {
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4B && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
    if (!isZip)
      return true;
  }
  return false;
}

export function extractElsevierPii(raw: string): string | undefined {
  if (!raw)
    return undefined;
  const m = raw.match(ELSEVIER_PII_RE);
  return m?.[1]?.toUpperCase();
}

export function buildElsevierCdnProbeCandidates(
  pii: string,
  filter: SupplementaryFileFilter,
  maxProbes = 3,
): SupplementaryFileCandidate[] {
  const cleanPii = pii.trim().toUpperCase();
  if (!/^[SB]\d{15,17}[X\d]?$/.test(cleanPii))
    return [];
  const exts = filter === "pdf-only" ? ["pdf"] : ["pdf", "docx", "xlsx"];
  const out: SupplementaryFileCandidate[] = [];
  for (let i = 1; i <= maxProbes; i++) {
    for (const ext of exts) {
      const filename = `1-s2.0-${cleanPii}-mmc${i}.${ext}`;
      out.push({
        url: `https://ars.els-cdn.com/content/image/${filename}`,
        filename,
        source: "elsevier-cdn",
        contentType: guessMimeType(filename),
        referrer: "https://www.sciencedirect.com/",
      });
    }
  }
  return out;
}

export function buildSpringerEsmUrl(doi: string, filename: string): string {
  return `https://static-content.springer.com/esm/art%3A${encodeURIComponent(doi)}/MediaObjects/${encodeURIComponent(filename)}`;
}

export function buildSpringerEsmProbeCandidates(doi: string, maxProbes = 3): SupplementaryFileCandidate[] {
  const match = doi.trim().match(SPRINGER_MODERN_DOI_RE);
  if (!match)
    return [];
  const [, journalId, year3, articleId] = match;
  const fullYear = 2000 + Number(year3);
  const out: SupplementaryFileCandidate[] = [];
  for (let i = 1; i <= maxProbes; i++) {
    const filename = `${journalId}_${fullYear}_${articleId}_MOESM${i}_ESM.pdf`;
    out.push({
      url: buildSpringerEsmUrl(doi, filename),
      filename,
      source: "springer-cdn",
      contentType: "application/pdf",
      referrer: "https://www.nature.com/",
    });
  }
  return out;
}

export function buildPlosDirectUrl(doi: string, jatsHref: string): SupplementaryFileCandidate | null {
  if (!/^10\.1371\/journal\./i.test(doi))
    return null;
  const sMatch = jatsHref.match(/\.(s\d{3})\b/i);
  if (!sMatch)
    return null;
  const cleanName = jatsHref.replace(/[<>:"/\\|?*]+/g, "_");
  const journalSlug = doi.match(/^10\.1371\/journal\.([a-z]+)\./i)?.[1]?.toLowerCase();
  const hostPath = journalSlug === "pone" ? "plosone" : journalSlug === "pbio" ? "plosbiology" : journalSlug === "pgen" ? "plosgenetics" : journalSlug === "pmed" ? "plosmedicine" : journalSlug === "pcbi" ? "ploscompbiol" : journalSlug === "ppat" ? "plospathogens" : "plosone";
  return {
    url: `https://journals.plos.org/${hostPath}/article/file?type=supplementary&id=${encodeURI(doi)}.${sMatch[1].toLowerCase()}`,
    filename: cleanName,
    source: "plos-direct",
    contentType: guessMimeType(cleanName),
    referrer: `https://journals.plos.org/${hostPath}/`,
  };
}

export function extractRepositoryRefsFromText(text: string): {
  zenodoIds: string[];
  figshareIds: string[];
  directUrls: SupplementaryFileCandidate[];
} {
  if (!text)
    return { zenodoIds: [], figshareIds: [], directUrls: [] };
  const zenodoIds = [...new Set([...text.matchAll(ZENODO_ID_RE)].map(m => m[1]))];
  const figshareIds = [...new Set([...text.matchAll(FIGSHARE_ID_RE)].map(m => m[1]))];
  const directUrls: SupplementaryFileCandidate[] = [];
  const seen = new Set<string>();
  for (const re of [SPRINGER_ESM_RE, ELSEVIER_CDN_RE]) {
    for (const m of text.matchAll(re)) {
      const url = m[0].replace(/[.,;)\]]+$/, "");
      if (!isSafeHttpUrl(url) || seen.has(url))
        continue;
      seen.add(url);
      const filename = deriveFilename(url, directUrls.length + 1);
      directUrls.push({
        url,
        filename,
        source: "local-pdf-link",
        contentType: guessMimeType(filename),
      });
    }
  }
  return { zenodoIds, figshareIds, directUrls };
}

function decodeHtmlAttr(raw: string): string {
  return raw.replace(/&amp;/g, "&").trim();
}

export function extractSupplementaryLinksFromHTML(
  html: string,
  baseUrl: string,
  filter: SupplementaryFileFilter = "all",
  source: "publisher-html" | "pmc-jats" = "publisher-html",
): SupplementaryFileCandidate[] {
  if (!html || !baseUrl)
    return [];
  let hostname = "";
  try {
    hostname = new URL(baseUrl).hostname.toLowerCase();
  }
  catch {
    return [];
  }

  const domainPatterns = getDomainPatterns(hostname);
  const seen = new Set<string>();
  const results: SupplementaryFileCandidate[] = [];

  const tryAdd = (rawUrl: string, anchorText = "") => {
    const cleaned = decodeHtmlAttr(rawUrl);
    if (!cleaned || /^(?:javascript|mailto|#)/i.test(cleaned))
      return;
    let resolved: string;
    try {
      resolved = new URL(cleaned, baseUrl).toString();
    }
    catch {
      return;
    }
    if (!isSafeHttpUrl(resolved) || IGNORED_ASSET_EXT_RE.test(resolved) || seen.has(resolved))
      return;

    const urlMatched = domainPatterns.some(re => re.test(resolved)) || GENERIC_SUPPL_URL_PATTERNS.some(re => re.test(resolved));
    const textMatched = anchorText ? SUPPL_TEXT_RE.test(anchorText) && (ALLOWED_EXTENSIONS_RE.test(resolved) || EXTENSIONLESS_SI_ENDPOINT_RE.test(resolved)) : false;
    if (!urlMatched && !textMatched)
      return;

    const filename = deriveFilename(resolved, results.length + 1);
    if (!matchesSupplementaryFilter(resolved, filename, filter))
      return;

    seen.add(resolved);
    results.push({
      url: resolved,
      filename,
      source,
      contentType: guessMimeType(filename),
      referrer: baseUrl,
    });
  };

  for (const match of html.matchAll(ANCHOR_RE)) {
    const rawHref = match[1];
    const anchorText = (match[2] || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (rawHref)
      tryAdd(rawHref, anchorText);
  }
  for (const match of html.matchAll(HREF_ATTR_RE)) {
    if (match[1])
      tryAdd(match[1]);
  }
  for (const match of html.matchAll(ELSEVIER_CDN_RE))
    tryAdd(match[0]);
  for (const match of html.matchAll(SPRINGER_ESM_RE))
    tryAdd(match[0]);

  return results;
}
