import { detect } from "tinyld";
import { getPref } from "../services/preferences/prefs";
import { logger } from "./logger";

// prettier-ignore
export const functionWords = ["but", "or", "yet", "so", "for", "and", "nor", "a", "an", "the", "at", "by", "from", "in", "into", "of", "on", "to", "with", "up", "down", "as"];

/**
 * 统计给定字符串中大写字母的数量
 */
export function countUpperCaseLetter(text: string) {
  const regexpVowels = /[A-Z]/g;
  return text.match(regexpVowels)?.length ?? 0;
}

export function countLowerCaseLetter(text: string) {
  const regexpVowels = /[a-z]/g;
  return text.match(regexpVowels)?.length ?? 0;
}

export function isFullUpperCase(text: string) {
  return text === text.toUpperCase();
}

export function isFullLowerCase(text: string) {
  return text === text.toLowerCase();
}

/**
 * 判断给定字符串是否包含给定数组中的任意子串
 */
export function isStringMatchStringInArray(string: string, array: string[]): boolean {
  if (!string || !array.length)
    return false;
  return array.some(item => string.includes(item));
}

export function removeDot(text: string) {
  return text.replace(/\./g, "");
}

export function removeHtmlTag(str: string) {
  return str.replace(/<[^>]+>/g, "");
}

/**
 * 统一 Key
 * 用于期刊缩写数据中，期刊全称消岐
 * @param key
 * @returns key
 */
export function normalizeKey(key: string): string {
  return key
    .toLowerCase()
    .trim()
    .replace(/\b(?:the|and)\b/g, "")
    .replace(/[\s&\-:,()]/g, "");
}
export function capitalizeFirstLetter(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
}

/**
 * 将字符串转换为正则表达式
 * @param str 正则字符串或常规字符串
 * @returns RegExp
 */
export function convertToRegex(str: string) {
  // 匹配正则表达式和标志
  const regexPattern = str.match(/^\/(.*?)\/([gimy]*)$/);

  if (regexPattern) {
    const pattern = regexPattern[1];
    const flags = regexPattern[2];
    return new RegExp(pattern, flags);
  }
  else {
    return new RegExp(escapeRegex(str));
  }
}

/**
 * Escape string to make it safe for use in a regex
 *
 * @see https://github.com/adamreisnz/replace-in-file/blob/e90c51fdb2e5104ffcd3bd889cdbf820c7865ef5/lib/helpers/make-replacements.js#L15C1-L23C2
 */
export function escapeRegex(str: string) {
  if (typeof str === "string") {
    return str.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  }
  return str;
}

export function parseXMLDocument(xml: string): Document {
  let hostWindow: any;
  try {
    hostWindow = typeof Zotero !== "undefined" && typeof Zotero.getMainWindow === "function"
      ? Zotero.getMainWindow()
      : undefined;
  }
  catch {
    hostWindow = undefined;
  }
  const Parser = hostWindow?.DOMParser || DOMParser;
  return new Parser().parseFromString(xml, "text/xml");
}

export function parseXML(xml: string) {
  const doc = parseXMLDocument(xml);
  return doc.body || doc.documentElement;
}

const LANGUAGE_NAME_TO_ISO2: Record<string, string> = {
  english: "en",
  eng: "en",
  chinese: "zh",
  chi: "zh",
  zho: "zh",
  cmn: "zh",
  chs: "zh-CN",
  cht: "zh-TW",
  中文: "zh",
  汉语: "zh",
  简体中文: "zh-CN",
  繁体中文: "zh-TW",
  繁體中文: "zh-TW",
  german: "de",
  deutsch: "de",
  deu: "de",
  ger: "de",
  french: "fr",
  français: "fr",
  francais: "fr",
  fra: "fr",
  fre: "fr",
  spanish: "es",
  español: "es",
  espanol: "es",
  spa: "es",
  japanese: "ja",
  jpn: "ja",
  日本語: "ja",
  korean: "ko",
  kor: "ko",
  한국어: "ko",
  russian: "ru",
  rus: "ru",
  italian: "it",
  ita: "it",
  portuguese: "pt",
  por: "pt",
  dutch: "nl",
  nld: "nl",
  dut: "nl",
};

export function normalizeLanguageTag(rawLanguage: string): string | null {
  const cleaned = String(rawLanguage || "")
    .trim()
    .split(/[;,/]/)[0]
    .trim()
    .replace(/_/g, "-");
  if (!cleaned)
    return null;
  const alias = LANGUAGE_NAME_TO_ISO2[cleaned.toLowerCase()];
  const candidate = alias || cleaned;
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(candidate))
    return null;
  try {
    const canonical = Intl.getCanonicalLocales(candidate)[0];
    return canonical || null;
  }
  catch {
    return null;
  }
}

export function normalizeBcp47Locale(rawLanguage: string, fallback = "en-US"): string {
  return normalizeLanguageTag(rawLanguage) || fallback;
}

/**
 * Gets text language
 * @param text
 * @returns ISO 639-1 code
 */
export function getTextLanguage(text: string) {
  // 替换 title 中的 HTML 标签以降低语言识别错误
  text = removeHtmlTag(text);

  const options = {
    only: [] as string[],
  };

  // 限制常用语言
  if (getPref("rule.require-language.only")) {
    if (getPref("rule.require-language.only.cmn"))
      options.only.push("zh");
    if (getPref("rule.require-language.only.eng"))
      options.only.push("en");
    const otherLang = getPref("rule.require-language.only.other") as string;
    if (otherLang !== "" && otherLang !== undefined)
      options.only.push(...otherLang.replace(/ /g, "").split(","));
  }
  logger.debug("[getTextLanguage] Selected ISO 639-1 code is: ", options.only);

  const langGetByTinyLd = detect(text, options) || null;
  logger.debug(`[getTextLanguage] Returned from TinyLd: ${langGetByTinyLd}`);
  if (langGetByTinyLd) {
    return langGetByTinyLd;
  }
  else {
    return /[\u4E00-\u9FA5]/.test(text) ? "zh" : "en";
  }
}
