import type { Identifiers } from "./identifiers";
import type { TransformedData } from "./services/base-service";
import { extractDOIFromUrl } from "./identifiers";
import { hasScientificTitleConflict } from "./scientific-title";
import { sanitizeWebTitle, titlesAgree } from "./title-match";

export { sanitizeWebTitle, titlesAgree };

export function normalizeDOI(value?: string): string {
  const raw = String(value || "").trim().replace(/^doi:\s*/i, "");
  if (!raw)
    return "";
  let doi = extractDOIFromUrl(raw) || raw.match(/^10\/\S+$/)?.[0] || "";
  doi = doi.replace(/[.,;:]+$/, "");
  while (doi.endsWith(")") && (doi.match(/\)/g)?.length || 0) > (doi.match(/\(/g)?.length || 0))
    doi = doi.slice(0, -1);
  return doi.toLowerCase();
}

export function metadataIdentity(
  original: { title?: string; date?: string },
  identifiers: Identifiers,
  candidate: TransformedData,
  lookup?: "identifier" | "url",
): "identifier" | "url" | "title" | false {
  const expected = normalizeDOI(identifiers.DOI);
  const returned = normalizeDOI(candidate.DOI);
  // A title match never overrides a contradictory DOI.
  if (expected && returned)
    return expected === returned ? "identifier" : false;
  if (lookup && hasScientificTitleConflict(original.title || "", candidate.title || ""))
    return false;
  if (lookup === "identifier" && [identifiers.DOI, identifiers.PMID, identifiers.PMCID, identifiers.SemanticScholarID, identifiers.arXiv].some(Boolean))
    return "identifier";
  if (lookup === "identifier" && identifiers.URL)
    return "url";
  if (lookup === "url" && identifiers.URL)
    return "url";
  if (!titlesAgree(original.title || "", candidate.title || ""))
    return false;
  const originalYear = original.date?.match(/\b\d{4}\b/)?.[0];
  const candidateYear = candidate.date?.match(/\b\d{4}\b/)?.[0];
  if (originalYear && candidateYear && Math.abs(Number(originalYear) - Number(candidateYear)) > 1)
    return false;
  return "title";
}

/** Earlier trusted services own conflicting fields; later services only fill gaps. */
export function isPlaceholderCreator(creator: any): boolean {
  if (!creator)
    return true;
  const last = String(("lastName" in creator ? creator.lastName : "") || "").trim();
  const first = String(("firstName" in creator ? creator.firstName : "") || "").trim();
  const full = String(("name" in creator ? creator.name : "") || "").trim();

  if (!last && !first && !full)
    return true;

  const placeholderRegex = /^(?:\([姓名]\)|[姓名无]|\(last\s*name\)|last\s*name|\(first\s*name\)|first\s*name|unknown|anonymous|\[anonymous\]|未知|匿名|null|undefined|nan|n\/a|n\.a\.|n\/d|n\.d\.|no\s*value|none|et\s*al\.?|\?+|-+)$/i;
  if (full && (placeholderRegex.test(full) || /^\(姓\)[,\s]*\(名\)$/.test(full)))
    return true;
  if (last && placeholderRegex.test(last) && (!first || placeholderRegex.test(first)))
    return true;
  if (!last && first && placeholderRegex.test(first))
    return true;

  return false;
}
/** A given name made only of single-letter tokens (e.g. "X.", "M. H.", "J.-P.", "M.H.") is an initials form. */
const INITIAL_GIVEN_TOKEN = /^(?:\p{Script=Latin}\.?|(?:\p{Script=Latin}\.)+\p{Script=Latin}?)$/u;

export function isInitialsCreator(creator: NonNullable<TransformedData["creators"]>[number] | undefined): boolean {
  if (!creator || isPlaceholderCreator(creator))
    return false;
  const first = typeof creator === "object" && "firstName" in creator ? String(creator.firstName || "").trim() : "";
  if (!first)
    return false;
  const tokens = first.split(/[\s-]+/).filter(Boolean);
  return tokens.length > 0 && tokens.every(token => INITIAL_GIVEN_TOKEN.test(token));
}

export function creatorHasAbbreviatedToken(creator: NonNullable<TransformedData["creators"]>[number] | undefined): boolean {
  if (!creator || isPlaceholderCreator(creator))
    return false;
  if ("fieldMode" in creator && creator.fieldMode === 1)
    return false;
  if (!("lastName" in creator) || !String(creator.lastName || "").trim())
    return false;
  const first = "firstName" in creator ? String(creator.firstName || "").trim() : "";
  if (!first)
    return true;
  const tokens = first.split(/[\s-]+/).filter(Boolean);
  return tokens.length === 0 || tokens.some(token => INITIAL_GIVEN_TOKEN.test(token));
}

export function creatorsUseInitials(creators: TransformedData["creators"]): boolean {
  return Boolean(creators?.some(creator => isInitialsCreator(creator)));
}

export function creatorsHaveAbbreviatedNames(creators: TransformedData["creators"]): boolean {
  return Boolean(creators?.some(creator => creatorHasAbbreviatedToken(creator)));
}

export function countFullNameCreators(creators: TransformedData["creators"]): number {
  if (!creators?.length)
    return 0;
  return creators.filter((creator) => {
    if (!creator || isPlaceholderCreator(creator))
      return false;
    const first = typeof creator === "object" && "firstName" in creator ? String(creator.firstName || "").trim() : "";
    return Boolean(first) && !isInitialsCreator(creator);
  }).length;
}

export function countUnabbreviatedCreators(creators: TransformedData["creators"]): number {
  if (!creators?.length)
    return 0;
  return creators.filter((creator) => {
    if (!creator || isPlaceholderCreator(creator))
      return false;
    const first = typeof creator === "object" && "firstName" in creator ? String(creator.firstName || "").trim() : "";
    return Boolean(first) && !creatorHasAbbreviatedToken(creator);
  }).length;
}

function spelledOutGivenLength(creators: TransformedData["creators"]): number {
  if (!creators?.length)
    return 0;
  return creators.reduce((sum, creator) => {
    if (!creator || isPlaceholderCreator(creator) || !("firstName" in creator))
      return sum;
    const tokens = String(creator.firstName || "").trim().split(/[\s-]+/).filter(Boolean);
    return sum + tokens.filter(token => !INITIAL_GIVEN_TOKEN.test(token)).join("").length;
  }, 0);
}

function sameLastNameSequence(a: NonNullable<TransformedData["creators"]>, b: NonNullable<TransformedData["creators"]>): boolean {
  if (a.length !== b.length)
    return false;
  return a.every((creator, index) => {
    const left = ("lastName" in creator ? creator.lastName : "name" in creator ? creator.name : "") || "";
    const other = b[index];
    const right = ("lastName" in other ? other.lastName : "name" in other ? other.name : "") || "";
    return left.trim().toLowerCase() === right.trim().toLowerCase();
  });
}

export function isFullerCreatorList(incoming: TransformedData["creators"], current: TransformedData["creators"]): boolean {
  const validIncoming = incoming?.filter(c => !isPlaceholderCreator(c)) || [];
  if (!validIncoming.length)
    return false;
  const validCurrent = current?.filter(c => !isPlaceholderCreator(c)) || [];
  if (!validCurrent.length)
    return true;
  if (validIncoming.length < validCurrent.length)
    return false;
  if (creatorsUseInitials(validCurrent) && !creatorsUseInitials(validIncoming))
    return true;
  if (!creatorsUseInitials(validCurrent) && creatorsUseInitials(validIncoming))
    return false;
  const incomingFull = countFullNameCreators(validIncoming);
  const currentFull = countFullNameCreators(validCurrent);
  if (incomingFull !== currentFull)
    return incomingFull > currentFull;
  const incomingUnabbr = countUnabbreviatedCreators(validIncoming);
  const currentUnabbr = countUnabbreviatedCreators(validCurrent);
  if (incomingUnabbr !== currentUnabbr)
    return incomingUnabbr > currentUnabbr;
  if (sameLastNameSequence(validIncoming, validCurrent))
    return spelledOutGivenLength(validIncoming) > spelledOutGivenLength(validCurrent);
  return validIncoming.length > validCurrent.length;
}

export function isCreatorDowngrade(original: TransformedData["creators"], incoming: TransformedData["creators"]): boolean {
  const validOriginal = original?.filter(c => !isPlaceholderCreator(c)) || [];
  if (!validOriginal.length)
    return false;
  const validIncoming = incoming?.filter(c => !isPlaceholderCreator(c)) || [];
  if (!validIncoming.length)
    return true;
  if (validIncoming.length < validOriginal.length)
    return true;
  if (!creatorsUseInitials(validOriginal) && creatorsUseInitials(validIncoming))
    return true;
  if (countFullNameCreators(validIncoming) < countFullNameCreators(validOriginal))
    return true;
  if (countUnabbreviatedCreators(validIncoming) < countUnabbreviatedCreators(validOriginal))
    return true;
  if (sameLastNameSequence(validIncoming, validOriginal)
    && spelledOutGivenLength(validIncoming) < spelledOutGivenLength(validOriginal)) {
    return true;
  }
  return false;
}

export function isDateRefinement(before?: unknown, after?: unknown): boolean {
  const b = String(before ?? "").trim();
  const a = String(after ?? "").trim();
  if (!b || !a || a.length <= b.length)
    return false;
  if (!/^\d{4}(?:-\d{2})?$/.test(b))
    return false;
  return a.startsWith(`${b}-`) && /^\d{4}-\d{2}(?:-\d{2})?$/.test(a);
}

/** Preserves complete author names without abbreviating or rewriting given names. */
export function applyCreatorNameStyle(
  creators: TransformedData["creators"],
  _style: "full" | "initials" = "full",
): TransformedData["creators"] {
  return creators;
}

export function mergeMetadata(current: TransformedData, incoming: TransformedData, preferFullCreators = false): TransformedData {
  const result = { ...current };
  const placeholderAbstract = /^(?:abstract|no\s+abstract(?:\s+available)?|none|\[none\]|n\/a|摘要)$/i;
  for (const [field, value] of Object.entries(incoming)) {
    if (field === "creators") {
      const shouldReplace = preferFullCreators
        ? isFullerCreatorList(incoming.creators, result.creators)
        : (!result.creators?.length || result.creators.every(isPlaceholderCreator)) && incoming.creators?.some(c => !isPlaceholderCreator(c));
      if (shouldReplace)
        result.creators = incoming.creators;
    }
    else if (field === "abstractNote") {
      const existing = String(result.abstractNote || "").trim();
      const next = String(value || "").trim();
      if (!existing && next) {
        result.abstractNote = next;
      }
      else if (existing && placeholderAbstract.test(existing) && next && next.length > 20) {
        result.abstractNote = next;
      }
    }
    else if (field === "date" && isDateRefinement(result.date, value)) {
      result.date = String(value).trim();
    }
    else {
      const existing = (result as Record<string, unknown>)[field];
      const isBlank = existing === undefined || existing === null || (typeof existing === "string" && !existing.trim());
      if (isBlank && value !== undefined && value !== null && (typeof value !== "string" || value.trim())) {
        (result as Record<string, unknown>)[field] = typeof value === "string" ? value.trim() : value;
      }
    }
  }
  return result;
}

/** Record the service that supplied each winning value, including later date and author upgrades. */
export function mergeSourcedMetadata(
  current: TransformedData | undefined,
  incoming: TransformedData,
  provider: string,
  sources: Map<string, string>,
  preferFullCreators = true,
): TransformedData {
  const merged = current ? mergeMetadata(current, incoming, preferFullCreators) : { ...incoming };
  for (const field of Object.keys(incoming) as (keyof TransformedData)[]) {
    if (merged[field] !== current?.[field] && merged[field] != null)
      sources.set(field, provider);
  }
  return merged;
}

export function hasMissingJournalBiblio(data: TransformedData, original: TransformedData, mode: "blank" | "all", itemType: string): boolean {
  if (itemType !== "journalArticle")
    return false;
  const effective = mode === "blank" ? mergeMetadata(original, data) : mergeMetadata(data, original);
  return (["volume", "issue", "pages", "date", "publicationTitle", "ISSN"] as const).some(field => !String(effective[field] || "").trim());
}

export function metadataMissing(data: TransformedData, original: TransformedData, mode: "blank" | "all", itemType: string): string[] {
  const effective = mode === "blank" ? mergeMetadata(original, data) : mergeMetadata(data, original);
  const required = ["title", "date", "creators"];
  if (itemType === "journalArticle")
    required.push("publicationTitle");
  if (itemType === "conferencePaper")
    required.push("proceedingsTitle");
  return required.filter(field => field === "creators" ? !effective.creators?.length : !effective[field as keyof TransformedData]);
}

export function metadataValuesEqual(field: string, before: unknown, current: unknown): boolean {
  if (JSON.stringify(before ?? "") === JSON.stringify(current ?? ""))
    return true;
  if (field !== "accessDate" || typeof before !== "string" || typeof current !== "string")
    return false;
  const time = (value: string) => Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(" ", "T")}Z` : value);
  const previous = time(before);
  return Number.isFinite(previous) && previous === time(current);
}
