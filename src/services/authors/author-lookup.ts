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

export function buildAuthorLookupURL(
  provider: AuthorLookupProvider,
  name: string,
  orcid?: string,
): string | null {
  const cleanOrcid = String(orcid || "").trim();
  if (provider === "orcid" && /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i.test(cleanOrcid))
    return `https://orcid.org/${encodeURIComponent(cleanOrcid.toUpperCase())}`;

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
