import type { SupplementaryFileCandidate, SupplementaryFileFilter } from "./supplementary-patterns";
import { deriveFilename, guessMimeType, isSafeHttpUrl, matchesSupplementaryFilter } from "./supplementary-patterns";

const SI_LABEL = /\b(?:supplement(?:ary|al)?|supporting\s+(?:information|material|data)|additional\s+files?|extended\s+data|source\s+data|appendix|ESI|SI\s+(?:appendix|file)|(?:fig(?:ure)?\.?|table|movie|video|file|data)\s+S\d+)\b|补充(?:材料|信息|文件)|支持信息/i;
const SOURCE_DATA = /\b(?:source|raw|underlying)[\s_-]+data\b|\bdatasets?\b|源数据/i;
const FILE_PATH = /\/(?:doi\/suppl|suppl_file|suppdata|esi|esm|suppl|supplemental|supplementary|supplementary-materials?|suppinfo|supinfo|sapp|suppl_files|supplementary_files)\/|MOESM\d+|[-_]mmc\d+\.|[-_]sup[-_]\d+|[-_]si[-_]\d+|[_-]sm\.pdf|pnas\.\d+si|\.suppl\.|[-_.]supp(?:lement(?:ary|al)?)?[-_.]|\/(?:supplementary|supporting|additional)[_-]?(?:material|info(?:rmation)?|data|file|table|figure)|\/s\d+[_-](?:file|table|text|figure|appendix)|\/action\/downloadSupplement\b|\/downloadSupplFile\b|[?&]type=supplementary\b/i;
const KNOWN_ASSETS: [RegExp, RegExp][] = [
  [/(?:^|\.)aps\.org$/, /\/(?:multimedia|supplemental|media)\//i],
  [/(?:^|\.)(?:oup\.com|silverchair-cdn\.com|aip\.org)$/, /\/(?:suppl|supplementary-data|suppdata|supplementarymaterial)\/|_supp(?:lementary)?\d*\./i],
  [/(?:^|\.)(?:mdpi\.com|mdpi-res\.com)$/, /\/(?:article_deploy\/suppl|supplementary)|[-_]s\d+\./i],
  [/(?:^|\.)frontiersin\.org$/, /[/\-_](?:file|data|table|video|image|presentation|audio|media|datasheet|dataset)[_-]?\d+\./i],
  [/(?:^|\.)(?:iop\.org|iopscience\.iop\.org)$/, /\/(?:multimedia|suppdata)\/|[_-](?:sm|suppmat)\d*\./i],
  [/(?:^|\.)(?:tandfonline\.com|sagepub\.com|liebertpub\.com|wiley\.com|acs\.org)$/, /\/(?:suppl|supinfo|suppmat)\/|[-_]suppl?\d+\./i],
  [/(?:^|\.)(?:biorxiv|medrxiv)\.org$/, /\/content\/.*\.suppl|\/DC\d+\//i],
  [/(?:^|\.)ncbi\.nlm\.nih\.gov$/, /\/articles\/(?:instance\/\d+|PMC\d+)\/bin\//i],
];
const FILE_ATTR = /(?:^|\s)(href|data-href|data-download-url|data-file-url|data-url|aria-label|title|download|content|name|property)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+))/gi;
const CDN_ASSET = /https?:\/\/(?:ars\.els-cdn\.com\/content\/image\/[^"'\s<>\\]+-mmc\d+|static-content\.springer\.com\/esm\/[^"'\s<>\\]+_ESM|(?:www\.)?rsc\.org\/suppdata\/[^"'\s<>\\]+)\.[a-z0-9]{2,5}(?:\?[^"'\s<>\\]*)?/gi;

function decode(raw: string): string {
  return raw.replace(/&(?:amp|#0*38|#x0*26);/gi, "&").replace(/&(?:nbsp|#160);/gi, " ").replace(/&#(?:47|x2f);/gi, "/").trim();
}

export function extractSupplementaryLinksFromHTML(
  html: string,
  baseUrl: string,
  filter: SupplementaryFileFilter = "all",
  source: "publisher-html" | "pmc-jats" = "publisher-html",
): SupplementaryFileCandidate[] {
  if (!html || !isSafeHttpUrl(baseUrl))
    return [];
  const results = new Map<string, SupplementaryFileCandidate>();
  const add = (raw: string, label = "", explicit = false) => {
    if (!raw || raw.startsWith("#") || results.size >= 100)
      return;
    let u: URL;
    try {
      u = new URL(decode(raw), baseUrl);
    }
    catch {
      return;
    }
    u.hash = "";
    if (!isSafeHttpUrl(u.href) || results.has(u.href) || /\/(?:doi\/(?:epdf|pdf|pdfdirect)|articlepdf|article\/pdf)\//i.test(u.pathname))
      return;
    const file = deriveFilename(u.href, results.size + 1);
    if (!matchesSupplementaryFilter(u.href, file, filter))
      return;
    const path = u.pathname + u.search;
    const known = FILE_PATH.test(path) || KNOWN_ASSETS.some(([domain, pattern]) => domain.test(u.hostname) && pattern.test(u.pathname));
    if (!explicit && !known && !SI_LABEL.test(label))
      return;
    const dataset = SOURCE_DATA.test(label) || /(?:^|[_.-])(?:source|raw)[_-]?data[_.-]/i.test(file);
    const figures = dataset ? [...label.matchAll(/(?:\bfig(?:ure)?\.?\s*|图\s*)(s?\d{1,3}[a-z]?)\b/gi)] : [];
    const figure = figures.length === 1 && !/^\s*(?:[,，、&/–—\-及和至]|and|to)\s*s?\d/i.test(label.slice(figures[0].index! + figures[0][0].length))
      ? figures[0][1]
      : undefined;
    results.set(u.href, {
      url: u.href,
      filename: file,
      source,
      kind: dataset ? "related-dataset" : "supplementary",
      ...(figure ? { figure } : {}),
      contentType: guessMimeType(file),
      referrer: baseUrl,
    });
  };

  const markup = html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  for (const tag of markup.matchAll(/<(a|button|link|meta|div|span)\b([^>]{0,8192})>/gi)) {
    const attrs: Record<string, string> = {};
    for (const a of tag[2].matchAll(FILE_ATTR))
      attrs[a[1].toLowerCase()] = decode(a[2] || a[3] || a[4] || "");
    const meta = tag[1].toLowerCase() === "meta";
    const siMeta = meta && /^(?:citation_supplement(?:ary|al)(?:_material)?_url|dc\.relation\.haspart\.supplement)$/i.test(attrs.name || attrs.property);
    const raw = siMeta ? attrs.content : attrs["data-download-url"] || attrs["data-file-url"] || attrs["data-href"] || attrs["data-url"] || attrs.href;
    if (!raw)
      continue;
    const start = tag.index! + tag[0].length;
    const text = /^(?:a|button)$/i.test(tag[1]) ? markup.slice(start, start + 1024).split(/<\/?(?:a|button)\b/i, 1)[0].replace(/<[^>]*>/g, " ") : "";
    const label = decode([attrs["aria-label"], attrs.title, attrs.download, text].join(" ")).replace(/\s+/g, " ");
    add(raw, label, siMeta);
  }
  const embedded = html.replace(/\\(?:\/|u002f)/gi, "/").replace(/\\u0026/gi, "&");
  for (const match of embedded.matchAll(CDN_ASSET))
    add(match[0]);
  return [...results.values()];
}
