import type { RawCreatorLike } from "./primary-creators";
import { isChinesePinyinSurname, splitPinyin } from "../../utils/creator-pinyin";
import { isPlaceholderCreator } from "../metadata/tool-update-metadata/policy";
import { creatorRole, formatCompactAuthorLabel, isCJKName } from "./primary-creators";

export type AuthorMatchMethod = "full" | "reversed" | "orthography" | "pinyin" | "middle";
export interface AuthorMatchIssue {
  creatorIndex: number;
  reason: "weak" | "ambiguous" | "conflict";
}

const GROUP = /\b(?:consortium|group|team|collaboration|study|committee|university|institute|hospital|department|society|association|network|foundation|laborator(?:y|ies)|researchers|council|organization|organisation|agency|investigators|academy|initiative|project|commission|partners|center|centre|working party|et al)\b|大学|研究所|委员会|协作组|研究组|工作组|团队|课题组|研究院|学会|协会|医院|中心|[;&]/iu;
const CJK_PERSON = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]{2,8}$/u;

/** Preserve family-name boundaries, including multi-word surnames. */
export function signatureText(input: string) {
  const text = input.normalize("NFKC").replace(/\p{Script=Latin}/gu, ch => ch.normalize("NFD").replace(/\p{Diacritic}/gu, "")).toLowerCase().replace(/['’ʼ‘\x60]/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return isCJKName(text) ? text.replace(/\s+/g, "") : text;
}

export function isGroupSignature(name: string) {
  return GROUP.test(name);
}

interface NameParts {
  given: string;
  family: string;
  initialOnly: boolean;
}

function parseParts(label: string, creator?: RawCreatorLike): NameParts {
  let given = creator?.firstName?.trim() || "";
  let family = creator?.lastName?.trim() || "";
  if (!given && (!family || creator?.fieldMode === 1)) {
    const parts = label.normalize("NFKC").trim().split(/\s*,\s*/);
    if (parts.length > 1) {
      family = parts[0];
      given = parts.slice(1).join(" ");
    }
    else {
      const tokens = parts[0].split(/\s+/);
      family = tokens.pop() || "";
      given = tokens.join(" ");
    }
  }
  const cleanGiven = signatureText(given);
  const first = cleanGiven.split(" ")[0];
  const initialOnly = first.length < 2 || (/^[A-Z]{2,3}\.?$/.test(given) && !isChinesePinyinSurname(given));
  return { given: cleanGiven, family: signatureText(family), initialOnly };
}

/** Pinyin variants require recognized surname and syllable boundaries. */
function pinyinForms(part: string): string[] {
  const joined = part.replace(/ /g, "");
  if (!/^[a-z]{2,12}$/.test(joined))
    return [];
  const forms = splitPinyin(joined).map(split => split.toLowerCase());
  if (!forms.length || (part.includes(" ") && !forms.includes(part)))
    return [];
  return [...new Set([joined, ...forms])];
}

export interface LocalSignature {
  index: number;
  label: string;
  strong: Map<string, AuthorMatchMethod>;
  weak: Set<string>;
  parts: NameParts;
}

export function localSignature(creator: RawCreatorLike, index: number): LocalSignature | null {
  if (!creator || isPlaceholderCreator(creator))
    return null;
  const role = creatorRole(creator);
  if (role && role !== "author")
    return null;
  const label = formatCompactAuthorLabel(creator);
  if (!label || isGroupSignature(label))
    return null;
  const parts = parseParts(label, creator);
  const { given, family, initialOnly } = parts;
  const strong = new Map<string, AuthorMatchMethod>();
  const weak = new Set<string>();
  const local = { index, label, strong, weak, parts };
  const normalized = signatureText(label);
  if (isCJKName(label)) {
    if (CJK_PERSON.test(normalized) && ((given && family) || creator.name || creator.fieldMode === 1))
      strong.set(normalized, "full");
    else
      weak.add(normalized);
    return local;
  }
  if (!family)
    return null;
  weak.add(family);
  if (given) {
    weak.add(`${given[0]} ${family}`);
    weak.add(`${family} ${given[0]}`);
  }
  if (initialOnly || family.length < 2 || /\d/.test(label)) {
    weak.add(normalized);
    return local;
  }
  strong.set(`${given} ${family}`, "full");
  strong.set(`${family} ${given}`, "reversed");
  if (isChinesePinyinSurname(family)) {
    const names = pinyinForms(given);
    const surnames = pinyinForms(family);
    for (const first of names) {
      for (const last of surnames) {
        for (const key of [`${first} ${last}`, `${last} ${first}`]) {
          if (!strong.has(key))
            strong.set(key, "pinyin");
        }
      }
    }
  }
  return local;
}

/** A complete given name and family name must agree before comparing middle initials. */
export function middleKey(given: string, family: string) {
  const [first, ...middle] = given.split(" ");
  if (first.length < 2 || !middle.length || family.length < 2)
    return "";
  return `${first}|${middle.map(t => t[0]).join("")}|${family}`;
}

export function compatibleMiddle(left: string, right: string) {
  const a = left.split(" ");
  const b = right.split(" ");
  return a.length === b.length && a.every((part, i) => part === b[i] || (part[0] === b[i][0] && (part.length === 1 || b[i].length === 1)));
}

export function remoteParts(name: string) {
  const { family, given, initialOnly } = parseParts(name);
  return { family, given, initialOnly, key: signatureText(name) };
}
