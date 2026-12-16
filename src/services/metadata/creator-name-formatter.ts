import { isChinesePinyinSurname, splitPinyin } from "../../utils/creator-pinyin";

export type WesternCreatorFormat = "full" | "full-middle-initial" | "initials-dotted" | "initials-compact" | "preserve";
export type PinyinCreatorFormat = "joined" | "hyphenated" | "spaced" | "initials-dotted" | "initials-compact" | "preserve";
export type CjkCreatorFormat = "split" | "single" | "preserve";

export const WESTERN_CREATOR_FORMATS: readonly WesternCreatorFormat[] = [
  "full",
  "full-middle-initial",
  "initials-dotted",
  "initials-compact",
  "preserve",
] as const;

export const PINYIN_CREATOR_FORMATS: readonly PinyinCreatorFormat[] = [
  "joined",
  "hyphenated",
  "spaced",
  "initials-dotted",
  "initials-compact",
  "preserve",
] as const;

export const CJK_CREATOR_FORMATS: readonly CjkCreatorFormat[] = [
  "split",
  "single",
  "preserve",
] as const;

export interface CreatorStorageFormatOptions {
  western: WesternCreatorFormat;
  pinyin: PinyinCreatorFormat;
  cjk: CjkCreatorFormat;
}

export interface StorableCreator {
  firstName?: string;
  lastName?: string;
  name?: string;
  fieldMode?: number;
  creatorType?: string;
  creatorTypeID?: number;
}

const CJK_CHAR_RE = /[\u3400-\u9FFF]/;
const PURE_CJK_RE = /^[\u3400-\u9FFF·•\s]+$/;
const LOWERCASE_PARTICLES = new Set(["de", "del", "della", "der", "di", "du", "la", "le", "van", "von", "zu", "al", "bin"]);
const COMPOUND_CJK_SURNAMES = new Set([
  "欧阳",
  "司马",
  "上官",
  "诸葛",
  "司徒",
  "司空",
  "皇甫",
  "慕容",
  "宇文",
  "长孙",
  "夏侯",
  "尉迟",
  "东方",
  "南宫",
  "西门",
  "公孙",
  "令狐",
  "端木",
  "百里",
  "呼延",
  "独孤",
  "轩辕",
  "钟离",
  "仲孙",
  "太史",
  "公冶",
  "申屠",
  "濮阳",
  "公羊",
  "澹台",
]);
const WESTERN_GIVEN_WHITELIST = new Set([
  "alice",
  "anne",
  "alan",
  "bale",
  "celine",
  "dale",
  "dana",
  "dane",
  "dean",
  "diane",
  "faye",
  "gale",
  "gene",
  "grace",
  "helen",
  "james",
  "jane",
  "john",
  "jude",
  "june",
  "kate",
  "kevin",
  "luke",
  "marine",
  "mary",
  "maya",
  "megan",
  "michael",
  "mike",
  "owen",
  "peter",
  "pete",
  "rose",
  "sean",
  "shane",
  "susan",
  "tina",
  "tom",
  "william",
]);

function capWord(word: string): string {
  if (!word)
    return "";
  if (word.includes("-"))
    return word.split("-").map(capWord).join("-");
  const lower = word.toLowerCase();
  if (LOWERCASE_PARTICLES.has(lower))
    return lower;
  if (/^mc[a-z]/i.test(lower) && lower.length > 3)
    return `Mc${lower.charAt(2).toUpperCase()}${lower.slice(3)}`;
  if (/^o'[a-z]/i.test(lower) && lower.length > 3)
    return `O'${lower.charAt(2).toUpperCase()}${lower.slice(3)}`;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function tokenizeGiven(firstName: string): string[] {
  const cleaned = firstName.replace(/,/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned)
    return [];
  const out: string[] = [];
  for (const part of cleaned.split(/\s+/)) {
    if (/^(?:[A-Z]\.){2,}$/i.test(part))
      out.push(...part.replace(/\./g, "").split("").map(c => `${c.toUpperCase()}.`));
    else if (/^[A-Z]{2,3}$/.test(part))
      out.push(...part.split(""));
    else
      out.push(part);
  }
  return out;
}

function isInitial(token: string): boolean {
  return /^[A-Z]\.?$/i.test(token.trim());
}

function detectCategory(creator: StorableCreator): "cjk" | "pinyin" | "western" | "organization" {
  const full = `${creator.lastName || ""}${creator.firstName || ""}${creator.name || ""}`.trim();
  if (!full)
    return "organization";
  if (CJK_CHAR_RE.test(full)) {
    const compact = full.replace(/\s+/g, "");
    if (PURE_CJK_RE.test(compact) && compact.length >= 2 && compact.length <= 4)
      return "cjk";
    return "organization";
  }
  if (creator.fieldMode === 1 || creator.name || !creator.lastName)
    return "organization";
  const last = creator.lastName.trim();
  const first = (creator.firstName || "").trim();
  if (isChinesePinyinSurname(last) && first && !WESTERN_GIVEN_WHITELIST.has(first.toLowerCase().split(/\s+/)[0] || "")) {
    const collapsed = first.replace(/[\s.-]+/g, "").toLowerCase();
    if (/^[a-z]+$/.test(collapsed) && (splitPinyin(collapsed).length > 0 || tokenizeGiven(first).every(isInitial)))
      return "pinyin";
  }
  return "western";
}

function formatCjkCreator(creator: StorableCreator, mode: CjkCreatorFormat): StorableCreator {
  if (mode === "preserve")
    return { ...creator };
  const combined = (creator.fieldMode === 1 || creator.name)
    ? String(creator.name || creator.lastName || "").replace(/\s+/g, "")
    : `${(creator.lastName || "").trim()}${(creator.firstName || "").trim()}`.replace(/\s+/g, "");
  if (!combined)
    return { ...creator };

  if (mode === "single") {
    const next: StorableCreator = { ...creator, lastName: combined, firstName: "", fieldMode: 1 };
    delete next.name;
    return next;
  }
  // mode === "split"
  const surnameLen = combined.length >= 3 && COMPOUND_CJK_SURNAMES.has(combined.slice(0, 2)) ? 2 : 1;
  const lastName = combined.slice(0, surnameLen);
  const firstName = combined.slice(surnameLen);
  const next: StorableCreator = { ...creator, lastName, firstName, fieldMode: 0 };
  delete next.name;
  return next;
}

function extractPinyinSyllables(firstName: string): string[] {
  const cleaned = firstName.replace(/\s+/g, " ").trim();
  const tokens = tokenizeGiven(cleaned);
  if (tokens.every(isInitial))
    return tokens.map(t => t.replace(/\./g, "").toLowerCase());
  const collapsed = cleaned.replace(/[\s-]+/g, "").toLowerCase();
  const splits = splitPinyin(collapsed);
  if (splits.length > 0)
    return splits[0].split(/\s+/).filter(Boolean).map(s => s.toLowerCase());
  return cleaned.split(/[\s-]+/).filter(Boolean).map(s => s.toLowerCase());
}

function formatPinyinCreator(creator: StorableCreator, mode: PinyinCreatorFormat): StorableCreator {
  if (mode === "preserve")
    return { ...creator };
  const lastName = capWord((creator.lastName || "").trim());
  const firstRaw = (creator.firstName || "").trim();
  if (!firstRaw)
    return { ...creator, lastName, firstName: "" };

  const syllables = extractPinyinSyllables(firstRaw);
  const allInitials = syllables.every(s => s.length === 1);
  let firstName = firstRaw;
  if (mode === "initials-dotted") {
    firstName = syllables.map(s => `${s.charAt(0).toUpperCase()}.`).join(" ");
  }
  else if (mode === "initials-compact") {
    firstName = syllables.map(s => s.charAt(0).toUpperCase()).join("");
  }
  else if (allInitials) {
    firstName = syllables.map(s => `${s.toUpperCase()}.`).join(" ");
  }
  else if (mode === "joined") {
    const joined = syllables.join("");
    firstName = joined.charAt(0).toUpperCase() + joined.slice(1);
  }
  else if (mode === "hyphenated") {
    firstName = syllables.map(s => s.charAt(0).toUpperCase() + s.slice(1)).join("-");
  }
  else if (mode === "spaced") {
    firstName = syllables.map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(" ");
  }

  return { ...creator, lastName, firstName };
}

function formatWesternCreator(creator: StorableCreator, mode: WesternCreatorFormat): StorableCreator {
  if (mode === "preserve")
    return { ...creator };
  const lastName = (creator.lastName || "").trim().split(/\s+/).map(capWord).join(" ");
  const tokens = tokenizeGiven(creator.firstName || "");
  if (!tokens.length)
    return { ...creator, lastName, firstName: "" };

  let firstName = creator.firstName || "";
  if (mode === "full") {
    firstName = tokens.map(t => isInitial(t) ? `${t.replace(/\./g, "").toUpperCase()}.` : capWord(t)).join(" ");
  }
  else if (mode === "full-middle-initial") {
    firstName = tokens.map((t, i) => (i === 0 && !isInitial(t) ? capWord(t) : `${t.replace(/\./g, "").charAt(0).toUpperCase()}.`)).join(" ");
  }
  else if (mode === "initials-dotted") {
    firstName = tokens.map(t => `${t.replace(/\./g, "").charAt(0).toUpperCase()}.`).join(" ");
  }
  else if (mode === "initials-compact") {
    firstName = tokens.map(t => t.replace(/\./g, "").charAt(0).toUpperCase()).join("");
  }
  return { ...creator, lastName, firstName };
}

export function formatCreatorStorage(
  creator: StorableCreator,
  options: CreatorStorageFormatOptions,
): StorableCreator {
  const category = detectCategory(creator);
  if (category === "organization")
    return { ...creator };
  if (category === "cjk")
    return formatCjkCreator(creator, options.cjk);
  if (category === "pinyin")
    return formatPinyinCreator(creator, options.pinyin);
  return formatWesternCreator(creator, options.western);
}

export interface CreatorFormatPreviewLines {
  western: string;
  pinyin: string;
  cjk: string;
}

function renderSlot(c: StorableCreator): string {
  if (c.fieldMode === 1 || !c.firstName)
    return `${c.lastName || c.name || ""}`;
  return `${c.lastName} | ${c.firstName}`;
}

export function buildCreatorFormatPreview(options: CreatorStorageFormatOptions): CreatorFormatPreviewLines {
  const w1 = formatCreatorStorage({ lastName: "Hinton", firstName: "Geoffrey Everest", fieldMode: 0 }, options);
  const w2 = formatCreatorStorage({ lastName: "van der Waals", firstName: "Johannes Diderik", fieldMode: 0 }, options);
  const p1 = formatCreatorStorage({ lastName: "Zhang", firstName: "Sanfeng", fieldMode: 0 }, options);
  const p2 = formatCreatorStorage({ lastName: "Ouyang", firstName: "Xiu", fieldMode: 0 }, options);
  const c1 = formatCreatorStorage({ lastName: "张", firstName: "三丰", fieldMode: 0 }, options);
  const c2 = formatCreatorStorage({ lastName: "欧阳", firstName: "修", fieldMode: 0 }, options);
  return {
    western: `${renderSlot(w1)}  ·  ${renderSlot(w2)}`,
    pinyin: `${renderSlot(p1)}  ·  ${renderSlot(p2)}`,
    cjk: `${renderSlot(c1)}  ·  ${renderSlot(c2)}`,
  };
}

export function isWesternCreatorFormat(v: unknown): v is WesternCreatorFormat {
  return typeof v === "string" && (WESTERN_CREATOR_FORMATS as readonly string[]).includes(v);
}

export function isPinyinCreatorFormat(v: unknown): v is PinyinCreatorFormat {
  return typeof v === "string" && (PINYIN_CREATOR_FORMATS as readonly string[]).includes(v);
}

export function isCjkCreatorFormat(v: unknown): v is CjkCreatorFormat {
  return typeof v === "string" && (CJK_CREATOR_FORMATS as readonly string[]).includes(v);
}
