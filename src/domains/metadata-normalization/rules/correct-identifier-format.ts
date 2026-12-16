import { defineRule } from "../../../services/lint/rule-base";
import { getString } from "../../../utils/locale";
import { isFieldValidForItemType } from "../../../utils/zotero";

function normalizeAsciiPunctuation(raw: string): string {
  return raw
    .replace(/[\uFF10-\uFF19]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\uFF38/gi, "X")
    .replace(/[\u2010-\u2015\u2212\uFF0D]/g, "-")
    .replace(/x$/i, "X")
    .trim();
}

export function normalizeAndValidateISSN(raw: string): { normalized: string; valid: boolean } {
  const cleaned = normalizeAsciiPunctuation(raw)
    .replace(/^issn(?:-?l)?[:\s]*/i, "")
    .replace(/\s+/g, "");
  const compact = cleaned.replace(/-/g, "");
  if (!/^\d{7}[\dX]$/.test(compact))
    return { normalized: raw, valid: false };

  let sum = 0;
  for (let i = 0; i < 7; i++)
    sum += Number(compact[i]) * (8 - i);
  const check = compact[7] === "X" ? 10 : Number(compact[7]);
  const valid = (sum + check) % 11 === 0;
  return {
    normalized: valid ? `${compact.slice(0, 4)}-${compact.slice(4)}` : raw,
    valid,
  };
}

export function normalizeAndValidateISBN(raw: string): { normalized: string; valid: boolean } {
  const withoutPrefix = normalizeAsciiPunctuation(raw)
    .replace(/^isbn(?:-\d{2})?[:\s]*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const compact = withoutPrefix.replace(/[-\s]/g, "");

  if (/^\d{9}[\dX]$/.test(compact)) {
    let sum = 0;
    for (let i = 0; i < 9; i++)
      sum += Number(compact[i]) * (10 - i);
    const check = compact[9] === "X" ? 10 : Number(compact[9]);
    const valid = (sum + check) % 11 === 0;
    const formatted = withoutPrefix.includes(" ") ? compact : withoutPrefix;
    return { normalized: valid ? formatted : raw, valid };
  }

  if (/^(?:978|979)\d{10}$/.test(compact)) {
    let sum = 0;
    for (let i = 0; i < 12; i++)
      sum += Number(compact[i]) * (i % 2 === 0 ? 1 : 3);
    const check = (10 - (sum % 10)) % 10;
    const valid = check === Number(compact[12]);
    const formatted = withoutPrefix.includes(" ") ? compact : withoutPrefix;
    return { normalized: valid ? formatted : raw, valid };
  }

  return { normalized: raw, valid: false };
}

export const CorrectIdentifierFormat = defineRule({
  id: "correct-identifier-format",
  scope: "item",

  apply({ item, report }) {
    const canReadField = (field: "ISSN" | "ISBN") =>
      typeof Zotero === "undefined" || !Zotero?.ItemFields || isFieldValidForItemType(field, item.itemType);

    if (canReadField("ISSN")) {
      const rawISSN = String(item.getField("ISSN") || "").trim();
      if (rawISSN) {
        const parts = rawISSN.split(/\s*[,;/]\s*/).filter(Boolean);
        const results = parts.map(normalizeAndValidateISSN);
        if (results.every(r => r.valid)) {
          const joined = results.map(r => r.normalized).join(", ");
          if (joined !== rawISSN)
            item.setField("ISSN", joined);
        }
        else {
          report({
            level: "warning",
            field: "ISSN",
            message: getString("rule-correct-identifier-format-invalid-issn", { args: { value: rawISSN } }),
          });
        }
      }
    }

    if (canReadField("ISBN")) {
      const rawISBN = String(item.getField("ISBN") || "").trim();
      if (rawISBN) {
        const { normalized, valid } = normalizeAndValidateISBN(rawISBN);
        if (!valid) {
          report({
            level: "warning",
            field: "ISBN",
            message: getString("rule-correct-identifier-format-invalid-isbn", { args: { value: rawISBN } }),
          });
        }
        else if (normalized !== rawISBN) {
          item.setField("ISBN", normalized);
        }
      }
    }
  },
});
