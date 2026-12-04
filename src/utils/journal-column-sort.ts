const SEPARATOR = "\u001F";
const sortKeyCache = new Map<string, string>();

/** Zotero sorts custom columns as strings; keep numeric order separate from cell text. */
export function journalNumericSortValue(value: string): string {
  const cached = sortKeyCache.get(value);
  if (cached !== undefined)
    return cached;
  const match = value.trim().match(/^(\d{1,20})(?:\.(\d+))?$/);
  const formatted = !match
    ? value
    : `${match[1].padStart(20, "0")}.${(match[2] || "").padEnd(20, "0")}${SEPARATOR}${value}`;
  if (sortKeyCache.size > 1024)
    sortKeyCache.delete(sortKeyCache.keys().next().value!);
  sortKeyCache.set(value, formatted);
  return formatted;
}

export function journalNumericDisplayValue(value: string): string {
  const separator = value.indexOf(SEPARATOR);
  return separator < 0 ? value : value.slice(separator + 1);
}
