export type DateParseIssue = "ambiguous-date" | "partial-date" | "invalid-date";

export interface ParsedCalendarDate {
  iso?: string;
  raw: string;
  issue?: DateParseIssue;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function isValidYMD(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 1900 || year > 2100)
    return false;
  if (!Number.isInteger(month) || month < 1 || month > 12)
    return false;
  if (!Number.isInteger(day) || day < 1 || day > 31)
    return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function toISO(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function finalizeDate(raw: string, year: number, month: number, day: number): ParsedCalendarDate {
  if (!isValidYMD(year, month, day))
    return { raw, issue: "invalid-date" };
  return { raw, iso: toISO(year, month, day) };
}

export function parseTimelineDate(rawInput: string): ParsedCalendarDate | null {
  const raw = rawInput.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim().replace(/[.,;:\s]+$/, "");
  if (!raw)
    return null;

  // 1. ISO YYYY-MM-DD / YYYY.MM.DD / YYYY/MM/DD
  const isoMatch = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch)
    return finalizeDate(raw, Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));

  // 2. Chinese YYYY 年 M 月 D 日
  const zhFull = raw.match(/^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?$/);
  if (zhFull)
    return finalizeDate(raw, Number(zhFull[1]), Number(zhFull[2]), Number(zhFull[3]));

  // 3. Chinese partial YYYY 年 M 月
  if (/^\d{4}\s*年\s*\d{1,2}\s*月$/.test(raw))
    return { raw, issue: "partial-date" };

  // 4. Day Month Year (e.g., 17 April 2023, 6 Feb. 2014, 17-Apr-2023)
  const dmy = raw.match(/^(\d{1,2})(?:st|nd|rd|th)?(?:\s+|-|\/)([A-Za-z]{3,9})\.?,?(?:\s+|-|\/)(\d{4})$/);
  if (dmy) {
    const month = MONTH_MAP[dmy[2].toLowerCase()];
    if (month)
      return finalizeDate(raw, Number(dmy[3]), month, Number(dmy[1]));
  }

  // 5. Month Day, Year (e.g., April 17, 2023, Jul 11 2023, Apr-17-2023)
  const mdy = raw.match(/^([A-Za-z]{3,9})\.?(?:\s+|-)(\d{1,2})(?:st|nd|rd|th)?,?(?:\s+|-)(\d{4})$/);
  if (mdy) {
    const month = MONTH_MAP[mdy[1].toLowerCase()];
    if (month)
      return finalizeDate(raw, Number(mdy[3]), month, Number(mdy[2]));
  }

  // 6. Year Month Day (e.g., 2023 April 17, 2023-Apr-17)
  const ymdWord = raw.match(/^(\d{4})(?:\s+|-)([A-Za-z]{3,9})\.?(?:\s+|-)(\d{1,2})(?:st|nd|rd|th)?$/);
  if (ymdWord) {
    const month = MONTH_MAP[ymdWord[2].toLowerCase()];
    if (month)
      return finalizeDate(raw, Number(ymdWord[1]), month, Number(ymdWord[3]));
  }

  // 7. Numeric slash/dash/dot dates like 03/04/2025, 04-03-2025, or 17.04.2023
  const slashNumeric = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (slashNumeric) {
    const a = Number(slashNumeric[1]);
    const b = Number(slashNumeric[2]);
    const y = Number(slashNumeric[3]);
    if (a <= 12 && b <= 12 && a !== b)
      return { raw, issue: "ambiguous-date" };
    if (a > 12 && b <= 12)
      return finalizeDate(raw, y, b, a);
    if (b > 12 && a <= 12)
      return finalizeDate(raw, y, a, b);
    if (a === b && a <= 12)
      return finalizeDate(raw, y, a, b);
    return { raw, issue: "invalid-date" };
  }

  // 8. Partial Month Year or YYYY-MM (never invent day!)
  if (/^(?:[A-Z]{3,9}\.?\s+\d{4}|\d{4}[-/]\d{1,2})$/i.test(raw))
    return { raw, issue: "partial-date" };

  return null;
}

// Store only calendar dates, never item or library identifiers. A dashboard
// compares the same endpoints across many panels and filters.
const isoDays = new Map<string, number>();
export function calendarDay(iso?: string | null): number | null {
  if (!iso)
    return null;
  const cached = isoDays.get(iso);
  if (cached !== undefined)
    return cached;
  if (iso.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(iso))
    return null;
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8));
  if (!isValidYMD(year, month, day))
    return null;
  const ordinal = Date.UTC(year, month - 1, day) / 86_400_000;
  if (isoDays.size >= 16384)
    isoDays.clear();
  isoDays.set(iso, ordinal);
  return ordinal;
}

/** Pure Gregorian calendar day difference (end - start), immune to timezone / DST. */
export function diffCalendarDays(startISO?: string | null, endISO?: string | null): number | null {
  if (!startISO || !endISO)
    return null;
  const start = calendarDay(startISO);
  const end = calendarDay(endISO);
  return start === null || end === null ? null : end - start;
}
