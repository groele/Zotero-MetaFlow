import { hasScientificTitleConflict } from "./scientific-title";

export { hasScientificTitleConflict };

const PUBLISHER_SUFFIX_PATTERNS = [
  /\s*[-|:]\s*wiley\s+online\s+library\s*$/i,
  /\s*[-|:]\s*sciencedirect\s*$/i,
  /\s*[-|:]\s*springerlink\s*$/i,
  /\s*[-|:]\s*ieee\s+xplore\s*$/i,
  /\s*[-|:]\s*acs\s+publications\s*$/i,
  /\s*[-|:]\s*oxford\s+academic\s*$/i,
  /\s*[-|:]\s*iopscience\s*$/i,
  /\s*[-|:]\s*frontiers\s*$/i,
  /\s*[-|:]\s*mdpi\s*$/i,
  /\s*[-|:]\s*nature(?:\s+\w+)*\s*$/i,
  /\s*[-|:]\s*pubmed\s*$/i,
  /\s*[-|:]\s*rsc\s+publishing\s*$/i,
  /\s*[-|:]\s*aip\s+publishing\s*$/i,
  /\s*[-|:]\s*taylor\s*&\s*francis(?:\s+online)?\s*$/i,
  /\s*[-|:]\s*plos\s*$/i,
  /\s*[-|:]\s*pnas\s*$/i,
  /\s*[-|:]\s*biorxiv\s*$/i,
  /\s*[-|:]\s*arxiv\s*$/i,
];

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "of",
  "in",
  "on",
  "at",
  "to",
  "for",
  "by",
  "with",
  "from",
  "and",
  "or",
  "as",
  "is",
  "are",
  "its",
  "their",
  "this",
  "that",
  "into",
  "over",
  "under",
  "between",
  "through",
  "via",
]);

const NON_CJK_ALNUM_RE = /[a-z0-9]+/g;

export function sanitizeWebTitle(title?: string): string {
  if (!title || typeof title !== "string")
    return "";
  let clean = title.trim();
  // 1. Wiley compound pattern: ' - author - 2024 - Journal Title - Wiley Online Library'
  clean = clean.replace(/\s*-[^-]+-\s*(?:19|20)\d{2}\s*-[^-]+-\s*wiley\s+online\s+library\s*$/i, "");
  // 2. Known academic publisher / aggregator suffixes
  for (const pattern of PUBLISHER_SUFFIX_PATTERNS)
    clean = clean.replace(pattern, "");
  return clean.trim();
}

export function normalizedTitle(value?: string): string {
  return (value || "")
    .normalize("NFKC")
    .replace(/<(?:[\w-]+:)?math\b[^>]*>[\s\S]*?<\/(?:[\w-]+:)?math\s*>/gi, math => math.replace(/<[^>]*>/g, "").replace(/\s+/g, ""))
    .replace(/(\s*)<(sub|sup)\b[^>]*>([\s\S]*?)<\/\2>/gi, (_match, leading: string, _tag, content: string) => {
      const index = content.replace(/<[^>]*>/g, "").trim();
      return /^[\p{N}+.−-]+$/u.test(index) ? index : leading + index;
    })
    .replace(/<[^>]*>/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function extractMainTitle(str: string): string {
  const match = str.match(/^([^:：\u2014\u2013?]+)[:：\u2014\u2013?]/);
  return match ? match[1].trim() : str.trim();
}

function extractNonCjkTokens(normalized: string): string[] {
  return normalized.match(NON_CJK_ALNUM_RE) ?? [];
}

function foldDiacritics(token: string): string {
  return token.normalize("NFD").replace(/[\u0300-\u036F]/g, "");
}

function areMorphologicalVariants(a: string, b: string): boolean {
  const x = foldDiacritics(a);
  const y = foldDiacritics(b);
  if (x === y)
    return true;
  const [shorter, longer] = x.length <= y.length ? [x, y] : [y, x];
  if (shorter.length >= 5 && (longer === `${shorter}s` || longer === `${shorter}es` || longer === `${shorter}ed` || longer === `${shorter}d`))
    return true;
  if (shorter.length >= 6 && x.replace(/is([ea])/g, "iz$1").replace(/our/g, "or") === y.replace(/is([ea])/g, "iz$1").replace(/our/g, "or"))
    return true;
  return false;
}

function hasWordTokenConflict(normA: string, normB: string): boolean {
  const wordsA = normA.split(" ").filter(Boolean);
  const wordsB = normB.split(" ").filter(Boolean);
  const setA = new Set(wordsA);
  const setB = new Set(wordsB);
  const onlyA = wordsA.filter(w => !setB.has(w));
  const onlyB = wordsB.filter(w => !setA.has(w));

  if (onlyA.some(w => /\d/.test(w)) || onlyB.some(w => /\d/.test(w)))
    return true;

  const contentA = onlyA.filter(w => !STOPWORDS.has(w));
  const contentB = onlyB.filter(w => !STOPWORDS.has(w));
  if (contentA.length > 0 && contentB.length > 0) {
    if (contentA.length !== contentB.length)
      return true;
    return !contentA.every((tok, idx) => areMorphologicalVariants(tok, contentB[idx]));
  }
  return false;
}

function tokensPrefixMatch(shorter: string[], longer: string[]): boolean {
  return shorter.every((tok, idx) => longer[idx] === tok);
}

export function titlesAgree(original: string, candidate: string): boolean {
  if (hasScientificTitleConflict(original, candidate))
    return false;
  const a = normalizedTitle(original);
  const b = original === candidate ? a : normalizedTitle(candidate);
  if (!a || !b)
    return false;
  if (a === b)
    return true;

  const cleanA = sanitizeWebTitle(original);
  const cleanB = sanitizeWebTitle(candidate);
  const sa = cleanA === original ? a : normalizedTitle(cleanA);
  const sb = cleanB === candidate ? b : normalizedTitle(cleanB);
  if ((sa && sa === b) || (sb && a === sb) || (sa && sb && sa === sb))
    return true;

  // Glued PDF-extracted titles that differ only by missing spaces between words.
  const compactA = (sa || a).replace(/\s+/g, "");
  const compactB = (sb || b).replace(/\s+/g, "");
  if (compactA.length >= 15 && compactA === compactB)
    return true;

  // Subtitle agreement before colon/dash (e.g. "Main Title: Subtitle" vs "Main Title")
  const headA = extractMainTitle(cleanA || original);
  const headB = extractMainTitle(cleanB || candidate);
  const mainA = headA === cleanA ? sa : normalizedTitle(headA);
  const mainB = headB === cleanB ? sb : normalizedTitle(headB);
  if (mainA && mainB && mainA.length >= 10 && mainB.length >= 10) {
    if (mainA === b || mainB === a || (sa && mainB === sa) || (sb && mainA === sb))
      return true;
  }

  // Prefix matching for subtitle differences (e.g. "Main Title: Subtitle" vs "Main Title")
  const left = new Set(a.split(" "));
  const right = new Set(b.split(" "));
  if (Math.min(left.size, right.size) >= 4) {
    if ((a.startsWith(`${b} `) || b.startsWith(`${a} `)) && Math.min(a.length, b.length) / Math.max(a.length, b.length) >= 0.6)
      return true;
  }

  // CJK character sequence and subtitle prefix matching, guarded by non-CJK token consistency
  const cjkA = a.replace(/[^\u4E00-\u9FA5]/gu, "");
  const cjkB = b.replace(/[^\u4E00-\u9FA5]/gu, "");
  if (cjkA.length >= 6 && cjkB.length >= 6) {
    const nonCjkA = extractNonCjkTokens(a);
    const nonCjkB = extractNonCjkTokens(b);
    if (cjkA === cjkB)
      return nonCjkA.length === nonCjkB.length && tokensPrefixMatch(nonCjkA, nonCjkB);
    if ((cjkA.startsWith(cjkB) || cjkB.startsWith(cjkA)) && (Math.min(cjkA.length, cjkB.length) >= 10 || Math.min(cjkA.length, cjkB.length) / Math.max(cjkA.length, cjkB.length) >= 0.6)) {
      const [shorterTokens, longerTokens] = cjkA.startsWith(cjkB) ? [nonCjkB, nonCjkA] : [nonCjkA, nonCjkB];
      return tokensPrefixMatch(shorterTokens, longerTokens);
    }
  }

  const unchanged = (sa || a) === a && (sb || b) === b;
  if (Math.min(left.size, right.size) >= 5 && !hasWordTokenConflict(a, b)) {
    const common = [...left].filter(word => right.has(word)).length;
    if (common / Math.max(left.size, right.size) >= (unchanged ? 0.85 : 0.9))
      return true;
  }
  if (unchanged)
    return false;

  const sNormA = sa || a;
  const sNormB = sb || b;
  const sleft = new Set(sNormA.split(" "));
  const sright = new Set(sNormB.split(" "));
  if (Math.min(sleft.size, sright.size) >= 5 && !hasWordTokenConflict(sNormA, sNormB)) {
    const scommon = [...sleft].filter(word => sright.has(word)).length;
    if (scommon / Math.max(sleft.size, sright.size) >= 0.85)
      return true;
  }

  return false;
}
