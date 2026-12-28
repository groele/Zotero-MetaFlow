import type { Rule } from "../services/lint/rule-base";
import { getPref } from "../services/preferences/prefs";

const MAX_FINGERPRINTS = 20_000;
// Insertion order is the LRU. A single signature is the common case per item.
const cleanFingerprints = new Set<string>();
const byItem = new Map<string, string | Set<string>>();
const ruleFnIds = new WeakMap<(...args: any[]) => any, number>();
let nextRuleFnId = 1;
let cacheHits = 0;
let cacheMisses = 0;
let prefsRevision = 0;

function fnv1a64(input: string): string {
  let h1 = 0x811C9DC5;
  let h2 = 0xC9DC5118;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code ^ (i & 0xFF);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

function getRuleFnId(fn: (...args: any[]) => any): number {
  let id = ruleFnIds.get(fn);
  if (!id) {
    id = nextRuleFnId++;
    ruleFnIds.set(fn, id);
  }
  return id;
}

function safeSerialize(value: unknown): string {
  try {
    return JSON.stringify(value, (_key, item) => {
      if (item instanceof RegExp)
        return { __regex: item.source, flags: item.flags };
      if (item instanceof Map)
        return { __map: [...item.entries()] };
      if (item instanceof Set)
        return { __set: [...item.values()] };
      return item;
    }) ?? "";
  }
  catch {
    return String(value);
  }
}

function attachmentSnapshot(item: Zotero.Item): string {
  try {
    if (typeof item.getAttachments !== "function")
      return "";
    const ids = item.getAttachments();
    if (!Array.isArray(ids) || !ids.length)
      return "";
    if (typeof Zotero !== "undefined" && typeof Zotero.Items?.get === "function") {
      return ids.map((id) => {
        const att = Zotero.Items.get(id);
        return att && typeof att.getField === "function"
          ? `${id}:${att.version ?? 0}:${att.getField("title") || ""}:${(att as any).attachmentPath || ""}`
          : String(id);
      }).join("|");
    }
    return ids.join(",");
  }
  catch {
    return "";
  }
}

function relevantRulePrefsSnapshot(): string {
  const keys = [
    "rule.require-journal-abbr.usefull",
    "rule.require-journal-abbr.usefullZh",
    "rule.require-journal-abbr.withDots",
    "rule.require-journal-abbr.infer",
    "rule.require-journal-abbr.letterCase",
    "rule.require-journal-abbr.existingPolicy",
    "rule.require-journal-abbr.matchMode",
    "rule.require-journal-abbr.profile",
    "rule.require-journal-abbr.sourceMode",
    "rule.require-journal-abbr.tagSource",
    "rule.require-journal-abbr.customDataPath",
    "rule.correct-attachment-roles.renameFiles",
    "rule.correct-attachment-roles.renamePdf",
    "rule.correct-attachment-roles.renameTemplate",
    "rule.correct-attachment-roles.template",
    "rule.correct-attachment-roles.syncTitle",
    "rule.require-language.only",
    "rule.require-language.only.cmn",
    "rule.require-language.only.eng",
    "rule.require-language.only.other",
    "rule.require-language.verify-before",
    "rule.correct-title-sentence-case.custom-term-path",
    "rule.correct-title-sentence-case.disabled-languages",
    "rule.correct-title-chemical-formula.normalize-spaces",
    "rule.correct-title-punctuation.quotes",
    "duplicates.nonDuplicatePairs",
  ];
  return keys.map(key => `${key}=${String(getPref(key as any, ""))}`).join("&");
}

export function isEligibleForLintFingerprint(rules: Rule<any>[], optionsMap: Map<string, any>): boolean {
  const active = rules.filter(rule => optionsMap.has(rule.id) && optionsMap.get(rule.id) !== false);
  if (!active.length)
    return false;
  return active.every(rule => rule.category !== "tool");
}

export function computeBatchRuleSignature(rules: Rule<any>[], optionsMap: Map<string, any>): string {
  const parts: string[] = [`rev:${prefsRevision}`, relevantRulePrefsSnapshot()];
  for (const rule of rules) {
    if (!optionsMap.has(rule.id) || optionsMap.get(rule.id) === false)
      continue;
    parts.push(`${rule.id}#${getRuleFnId(rule.apply)}:${safeSerialize(optionsMap.get(rule.id))}`);
  }
  return fnv1a64(parts.join("|"));
}

export function computeItemLintSignature(
  item: Zotero.Item,
  rules: Rule<any>[],
  optionsMap: Map<string, any>,
  batchRuleSig?: string,
  precomputedJSON?: Record<string, unknown>,
): string {
  const ruleSig = batchRuleSig ?? computeBatchRuleSignature(rules, optionsMap);
  const itemID = item.id || 0;
  const version = item.version || 0;
  const dateModified = typeof item.getField === "function" ? String(item.getField("dateModified" as any) || "") : "";
  const jsonSource = precomputedJSON ?? (typeof item.toJSON === "function" ? item.toJSON() : {});
  const jsonText = safeSerialize(jsonSource);
  const attachments = attachmentSnapshot(item);
  const stateHash = fnv1a64(`${version}|${dateModified}|${jsonText}|${attachments}`);
  return `${itemID}:${ruleSig}:${stateHash}`;
}

export function hasCleanLintFingerprint(signature: string): boolean {
  if (!signature || signature.startsWith("0:")) {
    cacheMisses++;
    return false;
  }
  if (!cleanFingerprints.delete(signature)) {
    cacheMisses++;
    return false;
  }
  cleanFingerprints.add(signature);
  cacheHits++;
  return true;
}

export function recordCleanLintFingerprint(signature: string): void {
  if (!signature || signature.startsWith("0:"))
    return;
  if (cleanFingerprints.delete(signature)) {
    cleanFingerprints.add(signature);
    return;
  }
  if (cleanFingerprints.size >= MAX_FINGERPRINTS) {
    const oldest = cleanFingerprints.values().next().value!;
    cleanFingerprints.delete(oldest);
    const id = oldest.slice(0, oldest.indexOf(":"));
    const bucket = byItem.get(id);
    if (typeof bucket === "string") {
      byItem.delete(id);
    }
    else if (bucket) {
      bucket.delete(oldest);
      if (bucket.size === 1)
        byItem.set(id, bucket.values().next().value!);
    }
  }
  const id = signature.slice(0, signature.indexOf(":"));
  const bucket = byItem.get(id);
  if (bucket === undefined)
    byItem.set(id, signature);
  else if (typeof bucket === "string")
    byItem.set(id, new Set([bucket, signature]));
  else
    bucket.add(signature);
  cleanFingerprints.add(signature);
}

export function invalidateItemLintFingerprint(itemID?: number): void {
  if (itemID === undefined) {
    cleanFingerprints.clear();
    byItem.clear();
    return;
  }
  const id = String(itemID);
  const bucket = byItem.get(id);
  if (bucket === undefined)
    return;
  if (typeof bucket === "string") {
    cleanFingerprints.delete(bucket);
  }
  else {
    for (const signature of bucket)
      cleanFingerprints.delete(signature);
  }
  byItem.delete(id);
}

export function bumpLintPrefsRevision(): void {
  prefsRevision++;
  invalidateItemLintFingerprint();
}

export function clearLintFingerprintCache(): void {
  invalidateItemLintFingerprint();
  cacheHits = 0;
  cacheMisses = 0;
}

export function getLintFingerprintStats(): { size: number; hits: number; misses: number } {
  return {
    size: cleanFingerprints.size,
    hits: cacheHits,
    misses: cacheMisses,
  };
}
