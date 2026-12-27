/**
 * Publisher supplementary material (SI) link extraction, deterministic URL builders,
 * MIME mapping, and binary payload validation.
 * Publisher HTML patterns adapted from MIT-licensed Israfil-Hossen/zotero-supplementary-downloader
 * (Copyright (c) 2026 Israfil Hossen) and extended for Springer ESM CDN, NCBI PMC JATS XML,
 * PLOS direct files, Zenodo, Figshare, and Elsevier embedded links.
 */

import { guessMimeType } from "./supplementary-mime";

export { guessMimeType };
export { extractSupplementaryLinksFromHTML } from "./supplementary-html";
export type SupplementaryFileFilter = "all" | "pdf-only";
export type SupplementaryKind = "supplementary" | "related-dataset";

export type SupplementarySource
  = | "springer-cdn"
    | "pmc-open"
    | "rsc-direct"
    | "elsevier-cdn"
    | "aps-direct"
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
  alternateUrl?: string;
  figure?: string;
}

const IGNORED_ASSET_EXT_RE = /\.(?:css|js|mjs|ico|svg|gif|woff2?|ttf|eot|webp)(?:$|[?#])/i;
const ALLOWED_EXTENSIONS_RE = /\.(?:pdf|docx?|xlsx?|pptx?|zip|gz|tar|csv|tsv|txt|rtf|xml|mp4|png|jpe?g|tiff?|cif|pdb)(?:$|[?#])/i;
const PDF_EXTENSION_RE = /\.pdf(?:$|[?#])/i;
const EXTENSIONLESS_SI_ENDPOINT_RE = /\/(?:action\/downloadSupplement|supplementaryFiles\b|ndownloader\/files\/|files\/\d+|article\/file\?(?=[^#]*type=supplementary)|downloadSupplFile\b)/i;

const ELSEVIER_CDN_RE = /https?:\/\/ars\.els-cdn\.com\/content\/image\/[^"'\s<>\\]+mmc\d+\.[a-z0-9]{2,5}/gi;
const SPRINGER_ESM_RE = /https?:\/\/static-content\.springer\.com\/esm\/[^"'\s<>\\]+\.[a-z0-9]{2,5}/gi;
const ZENODO_ID_RE = /(?:10\.5281\/zenodo\.|zenodo\.org\/records?\/)(\d{4,12})/gi;
const FIGSHARE_ID_RE = /(?:10\.6084\/m9\.figshare\.|figshare\.com\/articles\/[^/\s]+\/[^/\s]+\/)(\d{4,12})/gi;
const SPRINGER_MODERN_DOI_RE = /^10\.(?:1038|1007|1186)\/s(\d{4,5})-(\d{3})-(\d+)-[a-z0-9]+$/i;
const ELSEVIER_PII_RE = /(?:\/pii\/|1-s2\.0-)([SB][\dX]{15,17})/i;

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return !u.username && !u.password && (u.protocol === "https:" || u.protocol === "http:");
  }
  catch {
    return false;
  }
}

export function deriveFilename(url: string, fallbackIndex: number): string {
  try {
    const parsed = new URL(url);
    const paramFile = ["file", "filename", "fileName", "name", "supplementaryFile", "download"]
      .map(key => parsed.searchParams.get(key))
      .find(value => value && ALLOWED_EXTENSIONS_RE.test(value));
    if (paramFile) {
      const cleanParam = paramFile.split(/[\\/]/).pop()!.replace(/[<>:"/\\|?*]+/g, "_").trim();
      if (cleanParam)
        return cleanParam;
    }
    const plosId = parsed.searchParams.get("type") === "supplementary" ? parsed.searchParams.get("id") : null;
    if (plosId)
      return `${plosId.replace(/^10\.1371\//, "").replace(/[<>:"/\\|?*]+/g, "_")}.pending`;
    const segment = decodeURIComponent(parsed.pathname.split("/").filter(Boolean).pop() || "");
    const clean = segment.replace(/[<>:"/\\|?*]+/g, "_").trim();
    if (clean && ALLOWED_EXTENSIONS_RE.test(clean))
      return clean;
  }
  catch {
    // Ignore malformed URL
  }
  return `supplementary_${fallbackIndex}.pending`;
}

export function matchesSupplementaryFilter(url: string, filename: string, filter: SupplementaryFileFilter): boolean {
  if (IGNORED_ASSET_EXT_RE.test(url))
    return false;
  if (filename.endsWith(".pending"))
    return EXTENSIONLESS_SI_ENDPOINT_RE.test(url);
  if (filter === "pdf-only")
    return PDF_EXTENSION_RE.test(url) || PDF_EXTENSION_RE.test(filename);
  return ALLOWED_EXTENSIONS_RE.test(url) || ALLOWED_EXTENSIONS_RE.test(filename);
}

export function looksLikeHtmlErrorPage(bytes: Uint8Array, contentType: string, filename: string): boolean {
  const lowerType = (contentType || "").toLowerCase();
  if (/\.html?$/i.test(filename) || lowerType.includes("application/json"))
    return true;
  if (lowerType.includes("text/html") || lowerType.includes("application/xhtml"))
    return true;
  if (bytes.byteLength < 16)
    return true;
  const head = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 512)).trimStart().toLowerCase();
  if (/^(?:<!doctype html|<html|<head|<body|<script|<error\b|\{\s*"error")/i.test(head))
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
  if (!/^[SB][\dX]{15,17}$/.test(cleanPii))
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
  const [, journalId, year3, rawArticleId] = match;
  const fullYear = 2000 + Number(year3);
  const articleId = String(Number(rawArticleId));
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
  const paths: Record<string, string> = {
    pone: "plosone",
    pbio: "plosbiology",
    pgen: "plosgenetics",
    pmed: "plosmedicine",
    pcbi: "ploscompbiol",
    ppat: "plospathogens",
    pntd: "plosntds",
    pclm: "climate",
    pgph: "globalpublichealth",
    pdig: "digitalhealth",
    pwat: "water",
  };
  const hostPath = paths[journalSlug || ""];
  if (!hostPath)
    return null;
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
  const explicitSiLineRe = /(?:supplementary|supporting|supplemental|\u8865\u5145\u6750\u6599|\u652F\u6491\u6750\u6599)[^\r\n]{0,40}?(https?:\/\/[^\s"'<>\\]+\.(?:pdf|zip|docx?|xlsx?|csv|mp4)(?:\?[^\s"'<>\\]*)?)/gi;
  for (const m of text.matchAll(explicitSiLineRe)) {
    const url = (m[1] || "").replace(/[.,;)\]]+$/, "");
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
