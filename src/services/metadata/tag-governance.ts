export type TagCaseMode = "preserve" | "title-case" | "lowercase";

export const TAG_CASE_MODES: readonly TagCaseMode[] = ["preserve", "title-case", "lowercase"] as const;

export interface RawItemTag {
  tag: string;
  type?: number;
}

export interface TagGovernanceOptions {
  caseMode: TagCaseMode;
  removeAutoNoise: boolean;
  useBuiltinSynonyms: boolean;
  customSynonymsText: string;
}

export interface TagGovernanceResult {
  tags: RawItemTag[];
  removedCount: number;
  mergedCount: number;
  normalizedCount: number;
  changed: boolean;
}

const BUILTIN_SYNONYMS: Record<string, string> = {
  "ai": "Artificial Intelligence",
  "ml": "Machine Learning",
  "dl": "Deep Learning",
  "nlp": "Natural Language Processing",
  "cv": "Computer Vision",
  "llm": "Large Language Models",
  "llms": "Large Language Models",
  "large language model": "Large Language Models",
  "rag": "Retrieval-Augmented Generation",
  "rlhf": "Reinforcement Learning from Human Feedback",
  "gnn": "Graph Neural Networks",
  "gnns": "Graph Neural Networks",
  "cnn": "Convolutional Neural Networks",
  "cnns": "Convolutional Neural Networks",
  "rnn": "Recurrent Neural Networks",
};

const LOWERCASE_WORDS = new Set(["a", "an", "and", "as", "at", "by", "for", "from", "in", "of", "on", "or", "the", "to", "via", "with"]);
const CJK_RE = /[\u3400-\u9FFF]/;

export function parseCustomTagSynonyms(text: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!text || !text.trim())
    return map;
  const entries = text.split(/[;\r\n]+/).map(s => s.trim()).filter(Boolean);
  for (const entry of entries) {
    const eqIndex = entry.indexOf("=");
    if (eqIndex <= 0)
      continue;
    const rawKey = entry.slice(0, eqIndex).trim().toLowerCase();
    const rawValue = entry.slice(eqIndex + 1).trim();
    if (rawKey && rawValue)
      map.set(rawKey, rawValue);
  }
  return map;
}

function isNoiseTag(tag: string, type: number | undefined, removeAutoNoise: boolean): boolean {
  if (!tag)
    return true;
  if (/^[\s\p{P}\p{S}]+$/u.test(tag))
    return true;
  if (!removeAutoNoise)
    return false;
  if (type === 1 && (tag.length > 60 || /[\r\n]/.test(tag) || /\.\s+[A-Z]/.test(tag)))
    return true;
  return false;
}

function formatTagCase(tag: string, mode: TagCaseMode): string {
  if (mode === "preserve" || CJK_RE.test(tag))
    return tag;
  if (mode === "lowercase")
    return tag.toLowerCase();
  const words = tag.split(/\s+/);
  return words.map((word, index) => {
    if (/^[A-Z0-9-]{2,6}$/.test(word))
      return word;
    const lower = word.toLowerCase();
    if (index > 0 && LOWERCASE_WORDS.has(lower))
      return lower;
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(" ");
}

export function normalizeItemTags(
  inputTags: readonly RawItemTag[],
  options: TagGovernanceOptions,
): TagGovernanceResult {
  const synonyms = new Map<string, string>();
  if (options.useBuiltinSynonyms) {
    for (const [k, v] of Object.entries(BUILTIN_SYNONYMS))
      synonyms.set(k, v);
  }
  for (const [k, v] of parseCustomTagSynonyms(options.customSynonymsText))
    synonyms.set(k, v);

  const dedup = new Map<string, RawItemTag>();
  let removedCount = 0;
  let mergedCount = 0;
  let normalizedCount = 0;

  for (const entry of inputTags) {
    const original = String(entry?.tag || "");
    let cleaned = original.replace(/\s+/g, " ").trim();
    if (isNoiseTag(cleaned, entry?.type, options.removeAutoNoise)) {
      removedCount++;
      continue;
    }

    const mapped = synonyms.get(cleaned.toLowerCase());
    if (mapped)
      cleaned = mapped;
    else
      cleaned = formatTagCase(cleaned, options.caseMode);

    if (cleaned !== original)
      normalizedCount++;

    const key = cleaned.toLowerCase();
    const existing = dedup.get(key);
    if (existing) {
      mergedCount++;
      // Prefer manual tag (type 0) over automatic tag (type 1)
      if ((entry?.type ?? 0) === 0 && existing.type === 1)
        dedup.set(key, { tag: cleaned, type: 0 });
    }
    else {
      dedup.set(key, { tag: cleaned, type: entry?.type ?? 0 });
    }
  }

  const tags = [...dedup.values()];
  const changed = tags.length !== inputTags.length
    || tags.some((t, idx) => t.tag !== inputTags[idx]?.tag || (t.type ?? 0) !== (inputTags[idx]?.type ?? 0));

  return {
    tags,
    removedCount,
    mergedCount,
    normalizedCount,
    changed,
  };
}

export function isTagCaseMode(value: unknown): value is TagCaseMode {
  return typeof value === "string" && (TAG_CASE_MODES as readonly string[]).includes(value);
}
