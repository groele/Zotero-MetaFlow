import {
  normalizeCreatorLastName,
  normalizeCreatorSpacingAndInitials,
  normalizePlaceName,
  normalizePublisherName,
  normalizeWhitespace,
  stripDiacritics,
} from "./entity-normalizer";

export const EXCLUDED_NORMALIZE_FIELDS = new Set([
  "DOI",
  "ISBN",
  "ISSN",
  "PMID",
  "PMCID",
  "url",
  "callNumber",
  "date",
  "accessDate",
  "filingDate",
  "issueDate",
  "priorityDate",
  "pages",
  "volume",
  "issue",
  "numberOfPages",
  "numPages",
  "title",
  "shortTitle",
  "abstractNote",
  "extra",
]);

export const NORMALIZE_FIELD_OPTIONS = [
  "creators",
  "publicationTitle",
  "publisher",
  "place",
  "university",
  "institution",
  "series",
  "seriesTitle",
  "bookTitle",
  "proceedingsTitle",
  "conferenceName",
  "rights",
  "edition",
  "archive",
  "libraryCatalog",
  "language",
] as const;

export type NormalizeFieldName = (typeof NORMALIZE_FIELD_OPTIONS)[number];

export interface VariantEntry {
  value: string;
  count: number;
}

export interface VariantCluster {
  id: string;
  canonical: string;
  variants: VariantEntry[];
  totalCount: number;
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b)
    return 0;
  if (!a.length)
    return b.length;
  if (!b.length)
    return a.length;
  if (a.length < b.length)
    [a, b] = [b, a];

  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let curr = Array.from<number>({ length: b.length + 1 }).fill(0);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length];
}

export function stringSimilarity(a: string, b: string): number {
  if (a === b)
    return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0)
    return 1;
  return 1 - levenshteinDistance(a, b) / maxLen;
}

export function applyFieldNormalizer(field: string, value: string): string {
  if (field === "publisher")
    return normalizePublisherName(value);
  if (field === "place")
    return normalizePlaceName(value);
  return normalizeWhitespace(value);
}

function fieldComparisonKey(field: string, value: string, groupDiacritics: boolean): string {
  let key = applyFieldNormalizer(field, value);
  if (groupDiacritics)
    key = stripDiacritics(key);
  return key
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasDiacritics(value: string): boolean {
  return stripDiacritics(value) !== value;
}

function pickCanonicalFieldValue(field: string, variants: VariantEntry[]): string {
  const normalizedFreq = new Map<string, number>();
  for (const v of variants) {
    const norm = applyFieldNormalizer(field, v.value);
    normalizedFreq.set(norm, (normalizedFreq.get(norm) || 0) + v.count);
  }
  const sorted = [...normalizedFreq.entries()].sort((a, b) => {
    if (b[1] !== a[1])
      return b[1] - a[1];
    const diacriticDiff = Number(hasDiacritics(b[0])) - Number(hasDiacritics(a[0]));
    if (diacriticDiff !== 0)
      return diacriticDiff;
    return b[0].length - a[0].length;
  });
  return sorted[0]?.[0] || variants[0].value;
}

export function clusterFieldVariants(
  entries: VariantEntry[],
  options: { field: string; threshold?: number; groupDiacritics?: boolean },
): VariantCluster[] {
  const threshold = options.threshold ?? 0.85;
  const groupDiacritics = options.groupDiacritics ?? true;
  const nonEmpty = entries.filter(e => e.value.trim().length > 0);

  const groups: { key: string; variants: VariantEntry[] }[] = [];
  for (const entry of nonEmpty) {
    const key = fieldComparisonKey(options.field, entry.value, groupDiacritics);
    let matched = groups.find(g => g.key === key);
    if (!matched && threshold < 1) {
      matched = groups.find(g => stringSimilarity(g.key, key) >= threshold);
    }
    if (matched)
      matched.variants.push(entry);
    else
      groups.push({ key, variants: [entry] });
  }

  return groups
    .map((g, idx) => {
      const variants = [...g.variants].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
      const canonical = pickCanonicalFieldValue(options.field, variants);
      const totalCount = variants.reduce((sum, v) => sum + v.count, 0);
      return { id: `cluster-${idx}`, canonical, variants, totalCount };
    })
    .filter(c => c.variants.length > 1 || c.variants[0]?.value !== c.canonical)
    .sort((a, b) => b.totalCount - a.totalCount);
}

export function formatCreatorDisplay(creator: { firstName?: string; lastName?: string; fieldMode?: number }): string {
  const last = normalizeCreatorLastName(creator.lastName || "");
  const first = creator.fieldMode === 1 ? "" : normalizeWhitespace(creator.firstName || "");
  return first ? `${last}, ${first}` : last;
}

export function parseCreatorDisplay(display: string): { firstName: string; lastName: string; fieldMode: 0 | 1 } {
  const idx = display.indexOf(",");
  if (idx === -1)
    return { firstName: "", lastName: normalizeCreatorLastName(display), fieldMode: 1 };
  const lastName = normalizeCreatorLastName(display.slice(0, idx));
  const firstName = normalizeCreatorSpacingAndInitials(display.slice(idx + 1));
  return { firstName, lastName, fieldMode: 0 };
}

function givenTokens(firstName: string, groupDiacritics: boolean): string[] {
  const clean = (groupDiacritics ? stripDiacritics(firstName) : firstName).toLowerCase();
  return clean.replace(/\./g, " ").split(/[\s-]+/).filter(Boolean);
}

function givenNamesCompatible(firstA: string, firstB: string, groupDiacritics: boolean, groupInitials: boolean): boolean {
  const a = givenTokens(firstA, groupDiacritics);
  const b = givenTokens(firstB, groupDiacritics);
  if (!a.length && !b.length)
    return true;
  if (!a.length || !b.length)
    return false;
  if (a.join(" ") === b.join(" "))
    return true;
  if (!groupInitials)
    return false;

  const minLen = Math.min(a.length, b.length);
  for (let i = 0; i < minLen; i++) {
    const ta = a[i];
    const tb = b[i];
    if (ta === tb)
      continue;
    if ((ta.length === 1 || tb.length === 1) && ta[0] === tb[0])
      continue;
    return false;
  }
  return true;
}

export function areCreatorsVariantMatch(
  a: string,
  b: string,
  options: { threshold?: number; groupDiacritics?: boolean; groupInitials?: boolean } = {},
): boolean {
  const threshold = options.threshold ?? 0.85;
  const groupDiacritics = options.groupDiacritics ?? true;
  const groupInitials = options.groupInitials ?? true;

  const pa = parseCreatorDisplay(a);
  const pb = parseCreatorDisplay(b);
  const lastA = (groupDiacritics ? stripDiacritics(pa.lastName) : pa.lastName).toLowerCase();
  const lastB = (groupDiacritics ? stripDiacritics(pb.lastName) : pb.lastName).toLowerCase();
  if (lastA !== lastB && stringSimilarity(lastA, lastB) < threshold)
    return false;

  return givenNamesCompatible(pa.firstName, pb.firstName, groupDiacritics, groupInitials);
}

function isInitialsOnly(firstName: string): boolean {
  if (!firstName.trim())
    return true;
  return firstName.replace(/\./g, " ").split(/[\s-]+/).filter(Boolean).every(t => t.length === 1);
}

function pickCanonicalCreator(variants: VariantEntry[]): string {
  const normalized = variants.map((v) => {
    const parsed = parseCreatorDisplay(v.value);
    const display = parsed.fieldMode === 1 || !parsed.firstName
      ? parsed.lastName
      : `${parsed.lastName}, ${parsed.firstName}`;
    return { display, count: v.count, parsed };
  });
  normalized.sort((a, b) => {
    const fullDiff = Number(!isInitialsOnly(b.parsed.firstName)) - Number(!isInitialsOnly(a.parsed.firstName));
    if (fullDiff !== 0)
      return fullDiff;
    const diacriticDiff = Number(hasDiacritics(b.display)) - Number(hasDiacritics(a.display));
    if (diacriticDiff !== 0)
      return diacriticDiff;
    if (b.count !== a.count)
      return b.count - a.count;
    return b.display.length - a.display.length;
  });
  return normalized[0]?.display || variants[0].value;
}

export function clusterCreatorVariants(
  entries: VariantEntry[],
  options: { threshold?: number; groupDiacritics?: boolean; groupInitials?: boolean } = {},
): VariantCluster[] {
  const nonEmpty = entries.filter(e => e.value.trim().length > 0);
  const groups: VariantEntry[][] = [];
  for (const entry of nonEmpty) {
    const matched = groups.find(g => g.some(member => areCreatorsVariantMatch(member.value, entry.value, options)));
    if (matched)
      matched.push(entry);
    else
      groups.push([entry]);
  }

  return groups
    .map((group, idx) => {
      const variants = [...group].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
      const canonical = pickCanonicalCreator(variants);
      const totalCount = variants.reduce((sum, v) => sum + v.count, 0);
      return { id: `creator-cluster-${idx}`, canonical, variants, totalCount };
    })
    .filter(c => c.variants.length > 1 || c.variants[0]?.value !== c.canonical)
    .sort((a, b) => b.totalCount - a.totalCount);
}
