import { splitPinyin } from "../../utils/creator-pinyin";

export type CreatorFormatPreset
  = | "full-western"
    | "full-middle-initial"
    | "initials-dotted"
    | "initials-compact"
    | "cjk-pinyin-standard";

export const CREATOR_FORMAT_PRESETS: readonly CreatorFormatPreset[] = [
  "full-western",
  "full-middle-initial",
  "initials-dotted",
  "initials-compact",
  "cjk-pinyin-standard",
] as const;

export interface SimpleCreator {
  firstName?: string;
  lastName?: string;
  name?: string;
  creatorType?: string;
  fieldMode?: number;
}

const CJK_RE = /[\u3400-\u9FFF]/;
const LOWERCASE_PARTICLES = new Set(["de", "del", "della", "der", "di", "du", "la", "le", "van", "von", "zu", "al", "bin"]);

function capitalizeToken(token: string): string {
  if (!token)
    return "";
  if (token.includes("-"))
    return token.split("-").map(part => capitalizeToken(part)).join("-");
  const lower = token.toLowerCase();
  if (LOWERCASE_PARTICLES.has(lower))
    return lower;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function splitGivenTokens(firstName: string): string[] {
  const cleaned = firstName.replace(/,/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned)
    return [];
  const raw = cleaned.split(/\s+/);
  const out: string[] = [];
  for (const token of raw) {
    // Expand compact dotted initials like "J.K." into ["J.", "K."]
    if (/^(?:[A-Z]\.){2,}$/i.test(token)) {
      const letters = token.replace(/\./g, "").split("");
      out.push(...letters.map(l => `${l.toUpperCase()}.`));
    }
    // Expand compact bare uppercase initials like "JK" or "YML" into ["J", "K"]
    else if (/^[A-Z]{2,3}$/.test(token)) {
      out.push(...token.split(""));
    }
    else {
      out.push(token);
    }
  }
  return out;
}

export function isInitialToken(token: string): boolean {
  return /^[A-Z]\.?$/i.test(token.trim());
}

export function isInitialOnlyGivenName(firstName: string): boolean {
  const tokens = splitGivenTokens(firstName);
  return tokens.length > 0 && tokens.every(isInitialToken);
}

export function scoreCreatorCompleteness(creator: SimpleCreator): number {
  const first = (creator.firstName || "").trim();
  const last = (creator.lastName || "").trim();
  if (!last)
    return 0;
  if (!first)
    return 1;
  const tokens = splitGivenTokens(first);
  let score = 2;
  for (const token of tokens)
    score += isInitialToken(token) ? 1 : 4 + Math.min(token.length, 6) * 0.1;
  return score;
}

export function creatorInitialSignature(creator: SimpleCreator): string {
  const last = (creator.lastName || "").trim().toLowerCase().replace(/[^a-z\u3400-\u9FFF-]/g, "");
  if (!last)
    return "";
  const tokens = splitGivenTokens(creator.firstName || "");
  const firstInitial = tokens[0]?.replace(/\./g, "").charAt(0).toLowerCase() || "";
  return firstInitial ? `${last}|${firstInitial}` : "";
}

export function creatorsCompatibleForDisambiguation(local: SimpleCreator, candidate: SimpleCreator): boolean {
  const localLast = (local.lastName || "").trim().toLowerCase();
  const candLast = (candidate.lastName || "").trim().toLowerCase();
  if (!localLast || !candLast || localLast !== candLast)
    return false;
  const localTokens = splitGivenTokens(local.firstName || "");
  const candTokens = splitGivenTokens(candidate.firstName || "");
  if (!localTokens.length || !candTokens.length)
    return true;
  const l0 = localTokens[0].replace(/\./g, "").toLowerCase();
  const c0 = candTokens[0].replace(/\./g, "").toLowerCase();
  if (l0.charAt(0) !== c0.charAt(0))
    return false;
  if (!isInitialToken(localTokens[0]) && !isInitialToken(candTokens[0]) && l0 !== c0)
    return false;
  return true;
}

export function buildLocalVariantCanonicalMap(creatorLists: readonly (readonly SimpleCreator[])[]): Map<string, SimpleCreator> {
  const buckets = new Map<string, SimpleCreator[]>();
  for (const list of creatorLists) {
    for (const creator of list) {
      if (creator.fieldMode === 1 || creator.name || !creator.lastName)
        continue;
      if (CJK_RE.test(creator.lastName) || CJK_RE.test(creator.firstName || ""))
        continue;
      const sig = creatorInitialSignature(creator);
      if (!sig)
        continue;
      const arr = buckets.get(sig) ?? [];
      arr.push(creator);
      buckets.set(sig, arr);
    }
  }
  const canonical = new Map<string, SimpleCreator>();
  for (const [sig, group] of buckets.entries()) {
    const fullNames = group.filter(c => !isInitialOnlyGivenName(c.firstName || ""));
    if (!fullNames.length)
      continue;
    const distinctFirst = new Set(fullNames.map(c => splitGivenTokens(c.firstName || "")[0]?.toLowerCase() || ""));
    // Avoid merging genuinely different people who share last name + initial (e.g. John Smith vs James Smith).
    if (distinctFirst.size > 1)
      continue;
    fullNames.sort((a, b) => scoreCreatorCompleteness(b) - scoreCreatorCompleteness(a));
    canonical.set(sig, {
      firstName: fullNames[0].firstName,
      lastName: fullNames[0].lastName,
      creatorType: fullNames[0].creatorType,
    });
  }
  return canonical;
}

function formatPinyinGivenName(firstName: string): string {
  const cleaned = firstName.replace(/\s+/g, " ").trim();
  if (!cleaned || isInitialOnlyGivenName(cleaned))
    return cleaned;
  const collapsed = cleaned.replace(/[\s-]+/g, "").toLowerCase();
  const candidates = splitPinyin(collapsed);
  if (candidates.length > 0 && collapsed.length >= 2)
    return collapsed.charAt(0).toUpperCase() + collapsed.slice(1);
  return splitGivenTokens(cleaned).map(t => isInitialToken(t) ? `${t.replace(/\./g, "").toUpperCase()}.` : capitalizeToken(t)).join(" ");
}

export function formatCreatorByPreset(creator: SimpleCreator, preset: CreatorFormatPreset): SimpleCreator {
  if (creator.fieldMode === 1 || creator.name || !creator.lastName)
    return { ...creator };
  const lastRaw = creator.lastName.trim();
  const firstRaw = (creator.firstName || "").trim();
  // Preserve CJK ideograph names verbatim.
  if (CJK_RE.test(lastRaw) || CJK_RE.test(firstRaw))
    return { ...creator, firstName: firstRaw, lastName: lastRaw };

  const lastName = lastRaw.split(/\s+/).map(capitalizeToken).join(" ");
  const tokens = splitGivenTokens(firstRaw);
  if (!tokens.length)
    return { ...creator, firstName: "", lastName };

  let firstName = firstRaw;
  if (preset === "full-western") {
    firstName = tokens.map(t => isInitialToken(t) ? `${t.replace(/\./g, "").toUpperCase()}.` : capitalizeToken(t)).join(" ");
  }
  else if (preset === "full-middle-initial") {
    firstName = tokens.map((t, index) => {
      if (index === 0 && !isInitialToken(t))
        return capitalizeToken(t);
      return `${t.replace(/\./g, "").charAt(0).toUpperCase()}.`;
    }).join(" ");
  }
  else if (preset === "initials-dotted") {
    firstName = tokens.map(t => `${t.replace(/\./g, "").charAt(0).toUpperCase()}.`).join(" ");
  }
  else if (preset === "initials-compact") {
    firstName = tokens.map(t => t.replace(/\./g, "").charAt(0).toUpperCase()).join("");
  }
  else if (preset === "cjk-pinyin-standard") {
    firstName = formatPinyinGivenName(firstRaw);
  }

  return { ...creator, firstName, lastName };
}

export function isCreatorFormatPreset(value: unknown): value is CreatorFormatPreset {
  return typeof value === "string" && (CREATOR_FORMAT_PRESETS as readonly string[]).includes(value);
}
