import { defineRule } from "../../../services/lint/rule-base";

const EXTENDED_DATE_PATTERNS: readonly RegExp[] = [
  // Quoted exact/literal strings (e.g. "Winter 2020", “2020”)
  /^["“].+["”]$/,
  // Approximate / uncertain prefixes (e.g. ca. 1995, c. 1995, approx. 1995, ~2002)
  /^(?:ca\.?|circa|c\.|approx\.?|about|around)\s+\d/i,
  /^~\s*\d{3,4}/,
  // EDTF trailing uncertainty/approximation markers (e.g. 2004-06~, 1995?, 1995%)
  /\d[?~%]$/,
  // Historical eras (e.g. 429 BCE, 500 BC, 100 CE, 100 AD, 公元前 429 年)
  /\b(?:BCE|BC|CE|AD)\b/i,
  /公元前\s*\d/,
  // Negative extended ISO years (e.g. -0428, -0050-03)
  /^-\d{4}(?:-\d{2}(?:-\d{2})?)?$/,
  // Year ranges and ISO slash ranges (e.g. 1995–1996, 1995-1996, 2021/2026, 2020-01/2020-06)
  /\b\d{4}\s*[-–—/]\s*\d{4}\b/,
  /\d{4}-\d{2}(?:-\d{2})?\s*\/\s*\d{4}(?:-\d{2}(?:-\d{2})?)?/,
];

/**
 * Detects Zotero 11 extended / EDTF date expressions that strToISO must not flatten.
 */
export function isZotero11ExtendedDate(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed)
    return false;
  return EXTENDED_DATE_PATTERNS.some(pattern => pattern.test(trimmed));
}

export function updateDateFormatToISO(item: Zotero.Item, field: _ZoteroTypes.Item.ItemField) {
  const oldDate = item.getField(field);
  if (!oldDate)
    return;
  if (isZotero11ExtendedDate(oldDate))
    return;

  const newDate = Zotero.Date.strToISO(oldDate);
  if (!newDate || newDate === oldDate)
    return;

  item.setField(field, newDate);
}

export const CorrectDateFormat = defineRule({
  id: "correct-date-format",
  scope: "field",
  targetItemField: "date",

  apply({ item }) {
    updateDateFormatToISO(item, "date");
  },

  fieldMenu: {
    l10nID: "rule-correct-date-format-menu-field",
  },
});

export const CorrectFilingDateFormat = defineRule({
  id: "correct-filing-date-format",
  scope: "field",
  targetItemField: "filingDate",
  targetItemTypes: ["patent"],

  apply({ item }) {
    updateDateFormatToISO(item, "filingDate");
  },
});

export const CorrectIssueDateFormat = defineRule({
  id: "correct-issue-date-format",
  scope: "field",
  targetItemField: "issueDate",
  targetItemTypes: ["patent"],

  apply({ item }) {
    updateDateFormatToISO(item, "issueDate");
  },
});

export const CorrectPriorityDateFormat = defineRule({
  id: "correct-priority-date-format",
  scope: "field",
  // @ts-expect-error This field was introduced in Zotero 8, and types have not been updated yet.
  targetItemField: "priorityDate",
  targetItemTypes: ["patent"],

  apply({ item }) {
    // @ts-expect-error This field was introduced in Zotero 8, and types have not been updated yet.
    updateDateFormatToISO(item, "priorityDate");
  },
});
