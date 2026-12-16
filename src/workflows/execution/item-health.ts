import type { ItemDefect } from "./item-diagnostics";
import { normalizeAndValidateISBN, normalizeAndValidateISSN } from "../../domains/metadata-normalization/rules/correct-identifier-format";
import { cleanTrackingUrl } from "../../domains/metadata-normalization/rules/correct-url-clean";
import { getString } from "../../utils/locale";

export interface ItemHealthSummary {
  status: "retracted" | "error" | "warning" | "suggestion" | "healthy";
  errorCount: number;
  warningCount: number;
  suggestionCount: number;
  total: number;
  sortKey: string;
}

const KNOWN_CAMEL_TERMS = new Set([
  "arxiv",
  "biorxiv",
  "medrxiv",
  "chemrxiv",
  "github",
  "gitlab",
  "javascript",
  "typescript",
  "pytorch",
  "tensorflow",
  "deepmind",
  "openai",
  "chatgpt",
  "macos",
  "iphone",
  "ipad",
  "latex",
  "bibtex",
  "scihub",
  "pubmed",
  "openalex",
  "crossref",
  "easyscholar",
  "zoteropane",
  "onenote",
  "powerpoint",
  "youtube",
  "linkedin",
  "wordpress",
  "postgresql",
  "mongodb",
  "graphql",
  "webgl",
  "webgpu",
  "autodock",
  "alphafold",
  "alphagenome",
  "foldseek",
  "chemdraw",
  "mathml",
  "mcgraw",
  "macarthur",
  "debroglie",
]);

export function hasGluedTitleWords(title: string): boolean {
  if (!title || title.length < 12)
    return false;
  const plain = title.replace(/<[^>]+>/g, " ").replace(/https?:\/\/\S+/gi, " ");
  const tokens = plain.split(/[\s/,:;()[\]{}"'“”‘’—–-]+/).filter(Boolean);
  for (const token of tokens) {
    if (!/[a-z]{2,}[A-Z][a-z]{2,}/.test(token))
      continue;
    if (KNOWN_CAMEL_TERMS.has(token.toLowerCase()))
      continue;
    if (/^(?:Mc|Mac|De|La|Van|Von)[A-Z][a-z]+$/.test(token))
      continue;
    return true;
  }
  return false;
}

export function isIncompleteTwoFieldCreator(creator: any): boolean {
  if (!creator || typeof creator !== "object")
    return false;
  if ("fieldMode" in creator && creator.fieldMode === 1)
    return false;
  if ("name" in creator && String(creator.name || "").trim() && !("lastName" in creator && String(creator.lastName || "").trim()))
    return false;
  const last = String(creator.lastName || "").trim();
  const first = String(creator.firstName || "").trim();
  return Boolean(last) && !first;
}

export function isAllCapsEnglishTitle(title: string): boolean {
  if (title.length < 16)
    return false;
  if (/[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/.test(title))
    return false;
  const plain = title.replace(/<[^>]+>/g, " ");
  const letters = plain.match(/[A-Z]/gi);
  if (!letters || letters.length < 12 || /[a-z]/.test(plain))
    return false;
  return plain.split(/\s+/).filter(w => /[A-Z]{2,}/.test(w)).length >= 3;
}

export function inspectFormatAndIdentifierDefects(rawISSN: string, rawISBN: string, url: string): ItemDefect[] {
  const defects: ItemDefect[] = [];
  if (rawISSN) {
    const checked = rawISSN.split(/\s*[,;/]\s*/).filter(Boolean).map(normalizeAndValidateISSN);
    if (checked.some(r => !r.valid)) {
      defects.push({
        code: "invalid-issn",
        level: "warning",
        field: "ISSN",
        message: getString("diag-invalid-issn", { args: { value: rawISSN } }),
        fixable: false,
      });
    }
    else if (checked.map(r => r.normalized).join(", ") !== rawISSN) {
      defects.push({
        code: "non-standard-issn",
        level: "suggestion",
        field: "ISSN",
        message: getString("diag-non-standard-issn"),
        fixable: true,
        fixAction: "format",
      });
    }
  }
  if (rawISBN) {
    const { valid, normalized } = normalizeAndValidateISBN(rawISBN);
    if (!valid) {
      defects.push({
        code: "invalid-isbn",
        level: "warning",
        field: "ISBN",
        message: getString("diag-invalid-isbn", { args: { value: rawISBN } }),
        fixable: false,
      });
    }
    else if (normalized !== rawISBN) {
      defects.push({
        code: "non-standard-isbn",
        level: "suggestion",
        field: "ISBN",
        message: getString("diag-non-standard-isbn"),
        fixable: true,
        fixAction: "format",
      });
    }
  }
  if (url && cleanTrackingUrl(url) !== url) {
    defects.push({
      code: "tracking-url",
      level: "suggestion",
      field: "url",
      message: getString("diag-tracking-url"),
      fixable: true,
      fixAction: "format",
    });
  }
  return defects;
}

export function buildItemHealthSummary(defects: readonly ItemDefect[]): ItemHealthSummary {
  let errorCount = 0;
  let warningCount = 0;
  let suggestionCount = 0;
  let retracted = false;
  for (const defect of defects) {
    if (defect.code === "editorial-retracted")
      retracted = true;
    if (defect.level === "error")
      errorCount++;
    else if (defect.level === "warning")
      warningCount++;
    else
      suggestionCount++;
  }
  const total = defects.length;
  const pad = (n: number) => String(Math.max(0, 999 - Math.min(999, n))).padStart(3, "0");
  if (retracted)
    return { status: "retracted", errorCount, warningCount, suggestionCount, total, sortKey: `0|${pad(errorCount)}|${pad(total)}` };
  if (errorCount > 0)
    return { status: "error", errorCount, warningCount, suggestionCount, total, sortKey: `1|${pad(errorCount)}|${pad(total)}` };
  if (warningCount > 0)
    return { status: "warning", errorCount, warningCount, suggestionCount, total, sortKey: `2|${pad(warningCount)}|${pad(total)}` };
  if (suggestionCount > 0)
    return { status: "suggestion", errorCount, warningCount, suggestionCount, total, sortKey: `3|${pad(suggestionCount)}|${pad(total)}` };
  return { status: "healthy", errorCount: 0, warningCount: 0, suggestionCount: 0, total: 0, sortKey: "9|999|999" };
}
