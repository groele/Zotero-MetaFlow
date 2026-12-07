const SPECIAL_LATIN_FOLD: Record<string, string> = {
  ł: "l",
  Ł: "L",
  ø: "o",
  Ø: "O",
  æ: "ae",
  Æ: "AE",
  œ: "oe",
  Œ: "OE",
  ß: "ss",
  đ: "d",
  Đ: "D",
  ð: "d",
  Ð: "D",
  þ: "th",
  Þ: "TH",
};

const SPECIAL_LATIN_RE = /[łøæœßđðþ]/gi;
const COMBINING_DIACRITICS_RE = /\p{Diacritic}/gu;
const CJK_RE = /[\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/;

/* eslint-disable antfu/consistent-list-newline */
const US_STATE_TO_CODE: Record<string, string> = {
  "al": "AL", "ala": "AL", "alabama": "AL",
  "ak": "AK", "alaska": "AK",
  "az": "AZ", "ariz": "AZ", "arizona": "AZ",
  "ar": "AR", "ark": "AR", "arkansas": "AR",
  "ca": "CA", "cal": "CA", "calif": "CA", "california": "CA",
  "co": "CO", "colo": "CO", "colorado": "CO",
  "ct": "CT", "conn": "CT", "connecticut": "CT",
  "de": "DE", "del": "DE", "delaware": "DE",
  "dc": "DC", "d.c": "DC", "district of columbia": "DC",
  "fl": "FL", "fla": "FL", "florida": "FL",
  "ga": "GA", "georgia": "GA",
  "hi": "HI", "hawaii": "HI",
  "id": "ID", "idaho": "ID",
  "il": "IL", "ill": "IL", "illinois": "IL",
  "in": "IN", "ind": "IN", "indiana": "IN",
  "ia": "IA", "iowa": "IA",
  "ks": "KS", "kan": "KS", "kans": "KS", "kansas": "KS",
  "ky": "KY", "kentucky": "KY",
  "la": "LA", "louisiana": "LA",
  "me": "ME", "maine": "ME",
  "md": "MD", "maryland": "MD",
  "ma": "MA", "mass": "MA", "massachusetts": "MA",
  "mi": "MI", "mich": "MI", "michigan": "MI",
  "mn": "MN", "minn": "MN", "minnesota": "MN",
  "ms": "MS", "miss": "MS", "mississippi": "MS",
  "mo": "MO", "missouri": "MO",
  "mt": "MT", "mont": "MT", "montana": "MT",
  "ne": "NE", "neb": "NE", "nebr": "NE", "nebraska": "NE",
  "nv": "NV", "nev": "NV", "nevada": "NV",
  "nh": "NH", "n.h": "NH", "new hampshire": "NH",
  "nj": "NJ", "n.j": "NJ", "new jersey": "NJ",
  "nm": "NM", "n.m": "NM", "new mexico": "NM",
  "ny": "NY", "n.y": "NY", "new york": "NY",
  "nc": "NC", "n.c": "NC", "north carolina": "NC",
  "nd": "ND", "n.d": "ND", "north dakota": "ND",
  "oh": "OH", "ohio": "OH",
  "ok": "OK", "okla": "OK", "oklahoma": "OK",
  "or": "OR", "ore": "OR", "oreg": "OR", "oregon": "OR",
  "pa": "PA", "penn": "PA", "penna": "PA", "pennsylvania": "PA",
  "ri": "RI", "r.i": "RI", "rhode island": "RI",
  "sc": "SC", "s.c": "SC", "south carolina": "SC",
  "sd": "SD", "s.d": "SD", "south dakota": "SD",
  "tn": "TN", "tenn": "TN", "tennessee": "TN",
  "tx": "TX", "tex": "TX", "texas": "TX",
  "ut": "UT", "utah": "UT",
  "vt": "VT", "vermont": "VT",
  "va": "VA", "virginia": "VA",
  "wa": "WA", "wash": "WA", "washington": "WA",
  "wv": "WV", "w.va": "WV", "west virginia": "WV",
  "wi": "WI", "wis": "WI", "wisc": "WI", "wisconsin": "WI",
  "wy": "WY", "wyo": "WY", "wyoming": "WY",
};
/* eslint-enable antfu/consistent-list-newline */

const PUBLISHER_ALIASES: [RegExp, string][] = [
  [/^springer[\s-]*(?:verlag|science\s*[+&]\s*business\s+media)$/i, "Springer"],
  [/^elsevier(?:\s+science)?$/i, "Elsevier"],
  [/^taylor\s*[&+]\s*francis(?:\s+group)?$/i, "Taylor & Francis"],
  [/^oxford\s+univ(?:ersity)?\.?\s+press$/i, "Oxford University Press"],
  [/^cambridge\s+univ(?:ersity)?\.?\s+press$/i, "Cambridge University Press"],
  [/^ieee\s+computer\s+society(?:\s+press)?$/i, "IEEE"],
  [/^acm\s+press$/i, "ACM"],
];

export function stripDiacritics(text: string): string {
  return text
    .replace(SPECIAL_LATIN_RE, ch => SPECIAL_LATIN_FOLD[ch] ?? ch)
    .normalize("NFD")
    .replace(COMBINING_DIACRITICS_RE, "")
    .normalize("NFC");
}

export function normalizeWhitespace(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}

export function splitMultiValueField(value: string): string[] {
  return value
    .split(/\s*;\s*|\s+\/\s+/)
    .map(part => normalizeWhitespace(part))
    .filter(Boolean);
}

function deduplicateCaseInsensitive(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const val of values) {
    const key = val.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(val);
    }
  }
  return result;
}

/** Normalizes spacing around Latin single-letter initials (e.g. "J.K." -> "J. K.") without altering full names or CJK. */
export function normalizeCreatorSpacingAndInitials(firstName: string): string {
  const clean = normalizeWhitespace(firstName).replace(/^,+|,+$/g, "").trim();
  if (!clean || CJK_RE.test(clean))
    return clean;

  // Separate adjacent dotted initials like "J.K." or "J.K" -> "J. K." (preserving hyphenated "J.-P.")
  const spaced = clean
    .replace(/\b(\p{Script=Latin})\.(?=\p{Script=Latin})/gu, "$1. ")
    .replace(/\s+/g, " ")
    .trim();

  // Ensure a trailing dot on single-letter initials when every token is a 1-letter initial (e.g. "J K" -> "J. K.")
  const tokens = spaced.split(" ");
  const allSingleInitials = tokens.length > 0 && tokens.every(t => /^\p{Script=Latin}\.?$/u.test(t));
  if (allSingleInitials)
    return tokens.map(t => (t.endsWith(".") ? t : `${t}.`)).join(" ");

  return spaced;
}

export function normalizeCreatorLastName(lastName: string): string {
  return normalizeWhitespace(lastName).replace(/^,+|,+$/g, "").trim();
}

function normalizeSinglePublisher(raw: string): string {
  let clean = normalizeWhitespace(raw)
    .replace(/&amp;/gi, "&")
    .replace(/[,;]+$/, "")
    .trim();
  if (!clean)
    return "";

  clean = clean
    .replace(/\bUniv\.\s*Pr\./gi, "University Press")
    .replace(/\bUniv\.\s*Press\b/gi, "University Press")
    .replace(/\bUniv\.\b/gi, "University");

  const strippedLegal = clean.replace(/,?\s+(?:Inc\.?|Ltd\.?|LLC|L\.L\.C\.|GmbH|B\.V\.|S\.A\.|Corp\.?|Co\.?)\s*$/i, "").trim();
  if (strippedLegal)
    clean = strippedLegal;

  for (const [pattern, canonical] of PUBLISHER_ALIASES) {
    if (pattern.test(clean))
      return canonical;
  }
  return clean;
}

export function normalizePublisherName(publisher: string): string {
  const parts = splitMultiValueField(publisher).map(normalizeSinglePublisher).filter(Boolean);
  return deduplicateCaseInsensitive(parts).join("; ");
}

function resolveUSStateCode(rawState: string): string | undefined {
  const key = rawState.trim().toLowerCase().replace(/\.+$/, "").replace(/\s+/g, " ");
  return US_STATE_TO_CODE[key];
}

function normalizeSinglePlace(raw: string): string {
  const clean = normalizeWhitespace(raw).replace(/[,;]+$/, "").trim();
  if (!clean)
    return "";

  // Normalize "Washington D.C." or "Washington, D.C." -> "Washington, DC"
  const dcMatch = clean.match(/^Washington,?\s+D\.?C\.?(?:,\s*(?:USA|U\.S\.A\.|United States|US))?$/i);
  if (dcMatch)
    return "Washington, DC";

  // Match "City, State[, Country]"
  const parts = clean.split(",").map(p => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const stateCode = resolveUSStateCode(parts[1]);
    if (stateCode) {
      const trailingCountry = parts[2]?.toLowerCase().replace(/\./g, "");
      if (parts.length === 2 || (parts.length === 3 && ["usa", "us", "united states", "united states of america"].includes(trailingCountry)))
        return `${parts[0]}, ${stateCode}`;
    }
    const lastIdx = parts.length - 1;
    const lastNorm = parts[lastIdx].toLowerCase().replace(/\./g, "");
    if (lastNorm === "uk" || lastNorm === "united kingdom")
      parts[lastIdx] = "UK";
    else if (lastNorm === "usa" || lastNorm === "united states" || lastNorm === "united states of america")
      parts[lastIdx] = "USA";
    return parts.join(", ");
  }

  return clean;
}

export function normalizePlaceName(place: string): string {
  const parts = splitMultiValueField(place).map(normalizeSinglePlace).filter(Boolean);
  return deduplicateCaseInsensitive(parts).join("; ");
}
