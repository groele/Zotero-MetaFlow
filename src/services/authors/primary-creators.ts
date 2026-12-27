import { isPlaceholderCreator } from "../metadata/tool-update-metadata/policy";

export type AuthorColumnFormat = "full" | "last-name" | "cjk-compact";

export interface RawCreatorLike {
  firstName?: string;
  lastName?: string;
  name?: string;
  creatorType?: string;
  creatorTypeID?: number;
  fieldMode?: number;
}

/** Host getCreators() returns numeric roles, while exported JSON has names. */
export function creatorRole(creator: RawCreatorLike): string | undefined {
  if (creator.creatorTypeID === undefined)
    return creator.creatorType;
  try {
    const role = Zotero.CreatorTypes.getName(creator.creatorTypeID);
    if (role && (!creator.creatorType || role === creator.creatorType))
      return role;
  }
  catch {
    // Never promote an unrecognized numeric role to an author.
  }
  return "unknown";
}

export function readItemCreators(item: Zotero.Item): RawCreatorLike[] {
  try {
    const raw = item.getCreators?.() as RawCreatorLike[] | undefined;
    if (!Array.isArray(raw))
      return [];
    return raw.map(creator => creator?.creatorTypeID === undefined ? creator : { ...creator, creatorType: creatorRole(creator), creatorTypeID: undefined });
  }
  catch {
    return [];
  }
}

export interface PrimaryCreatorOptions {
  includeThesisAdvisor?: boolean;
}

export interface FirstLastAuthors {
  firstAuthor: string;
  lastAuthor: string;
  total: number;
}

// CJK unified ideographs (incl. Ext-A and compatibility), Japanese kana, and Korean Hangul.
const CJK_RE = /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/;

const PRIMARY_CREATOR_TYPES: Record<string, readonly string[]> = {
  patent: ["inventor"],
  film: ["director"],
  videoRecording: ["director"],
  audioRecording: ["performer", "composer", "contributor"],
  artwork: ["artist"],
  bill: ["sponsor"],
  case: ["author"],
  hearing: ["contributor"],
  interview: ["interviewee"],
  map: ["cartographer"],
  podcast: ["podcaster"],
  presentation: ["presenter"],
  radioBroadcast: ["director", "performer"],
  tvBroadcast: ["director", "performer"],
  computerProgram: ["programmer", "author"],
  book: ["author", "editor"],
  bookSection: ["author", "bookAuthor", "editor"],
};

export function resolvePrimaryCreatorTypes(itemType?: string, options?: PrimaryCreatorOptions): readonly string[] {
  const key = String(itemType || "").trim();
  if (key === "thesis" && options?.includeThesisAdvisor)
    return ["author", "contributor"];
  return PRIMARY_CREATOR_TYPES[key] ?? ["author"];
}

export function isCJKName(value: string): boolean {
  return CJK_RE.test(value);
}

export function formatCompactAuthorLabel(creator: RawCreatorLike, mode: AuthorColumnFormat = "full"): string {
  const single = String(creator.name || "").trim().replace(/\s+/g, " ");
  if (single)
    return mode === "cjk-compact" && isCJKName(single) ? single.replace(/\s+/g, "") : single;

  const first = String(creator.firstName || "").trim().replace(/\s+/g, " ");
  const last = String(creator.lastName || "").trim().replace(/\s+/g, " ");
  if (!first && !last)
    return "";
  if (mode === "last-name")
    return last || first;

  const combined = `${last} ${first}`;
  if (isCJKName(combined)) {
    if (mode === "cjk-compact")
      return `${last}${first}`.replace(/\s+/g, "");
    return [last, first].filter(Boolean).join("");
  }
  return [first, last].filter(Boolean).join(" ");
}

export function filterPrimaryCreators(
  creators: readonly RawCreatorLike[] | null | undefined,
  itemType?: string,
  options?: PrimaryCreatorOptions,
): RawCreatorLike[] {
  if (!Array.isArray(creators) || !creators.length)
    return [];
  const preferredTypes = resolvePrimaryCreatorTypes(itemType, options);
  const usable = creators.filter(c => c && !isPlaceholderCreator(c)).map(creator => ({ creator, role: creatorRole(creator) }));
  if (itemType === "thesis" && options?.includeThesisAdvisor) {
    return usable.filter(c => !c.role || preferredTypes.includes(c.role)).map(c => c.creator);
  }
  for (const type of preferredTypes) {
    const matched = usable.filter(c => !c.role || c.role === type).map(c => c.creator);
    if (matched.length)
      return matched;
  }
  return itemType ? [] : usable.map(c => c.creator);
}

export function extractFirstLastAuthors(
  creators: readonly RawCreatorLike[] | null | undefined,
  itemType?: string,
  mode: AuthorColumnFormat = "full",
  options?: PrimaryCreatorOptions,
): FirstLastAuthors {
  const matched = filterPrimaryCreators(creators, itemType, options);
  const formatted = matched.map(c => formatCompactAuthorLabel(c, mode)).filter(Boolean);
  if (!formatted.length)
    return { firstAuthor: "", lastAuthor: "", total: 0 };

  return {
    firstAuthor: formatted[0],
    lastAuthor: formatted.length > 1 ? formatted[formatted.length - 1] : "",
    total: formatted.length,
  };
}
