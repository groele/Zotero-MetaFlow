import { isCJKName } from "./primary-creators";

export type AuthorLookupProvider = "scholar" | "openalex" | "orcid" | "cnki";

export const AUTHOR_LOOKUP_PROVIDERS: readonly AuthorLookupProvider[] = [
  "scholar",
  "openalex",
  "orcid",
  "cnki",
] as const;

export function formatAuthorQuery(name: string): string {
  const cleaned = String(name || "").trim().replace(/\s+/g, " ");
  if (!cleaned)
    return "";
  return isCJKName(cleaned) ? cleaned.replace(/\s+/g, "") : cleaned;
}

/**
 * Normalizes an ORCID iD (bare or URL form) and validates its ISO 7064 MOD 11-2
 * check digit. Returns null when the value is not a valid ORCID iD.
 */
export function normalizeValidOrcid(raw?: string | null): string | null {
  const match = String(raw || "").trim().match(/^(?:https?:\/\/orcid\.org\/)?(\d{4})-?(\d{4})-?(\d{4})-?(\d{3}[\dX])\/?$/i);
  if (!match)
    return null;
  const digits = match.slice(1).join("").toUpperCase();
  let total = 0;
  for (const ch of digits.slice(0, 15))
    total = (total + Number(ch)) * 2;
  const result = (12 - (total % 11)) % 11;
  const check = result === 10 ? "X" : String(result);
  if (check !== digits[15])
    return null;
  return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 12)}-${digits.slice(12)}`;
}

export function buildAuthorLookupURL(
  provider: AuthorLookupProvider,
  name: string,
  orcid?: string,
): string | null {
  const cleanOrcid = provider === "orcid" ? normalizeValidOrcid(orcid) : null;
  if (cleanOrcid)
    return `https://orcid.org/${cleanOrcid}`;

  const query = formatAuthorQuery(name);
  if (!query)
    return null;

  const encoded = encodeURIComponent(query);
  if (provider === "openalex")
    return `https://openalex.org/authors?page=1&filter=default.search%3A${encoded}`;
  if (provider === "orcid")
    return `https://orcid.org/orcid-search/search?searchQuery=${encoded}`;
  if (provider === "cnki")
    return `https://kns.cnki.net/kns8s/defaultresult/index?kw=${encoded}&korder=AU`;
  if (isCJKName(query))
    return `https://scholar.google.com/scholar?q=author%3A${encoded}`;
  return `https://scholar.google.com/scholar?q=author%3A%22${encoded}%22`;
}
