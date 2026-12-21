import type { CrossrefWork } from "./tool-update-metadata/services/crossref-service";
import type { OpenAlexWork } from "./tool-update-metadata/services/openalex-service";
import { journalTitleKey } from "../journals/journal-abbreviation";
import { normalizeJournalTitle } from "../journals/journal-identity";
import { normalizeDOI } from "./tool-update-metadata/policy";

export interface JournalISSNSet {
  issnL?: string;
  printISSN?: string;
  electronicISSN?: string;
  variantISSNs: string[];
  allISSNs: string[];
  rejectedISSNs: string[];
}

export interface JournalEntity {
  source: "OpenAlex" | "Crossref";
  sourceID?: string;
  canonicalTitle?: string;
  publisher?: string;
  issns: JournalISSNSet;
  preferredISSN?: string;
  doi?: string;
}

export interface ParsedItemISSNs {
  valid: string[];
  invalid: string[];
  issnL?: string;
  printISSN?: string;
  electronicISSN?: string;
}

export type JournalEntityStatus = "match" | "enrichable" | "mismatch" | "invalid-existing" | "unavailable";

export interface JournalEntityAssessment {
  status: JournalEntityStatus;
  reason?: "issn-mismatch" | "title-mismatch" | "invalid-existing-issn" | "doi-unverified";
  entity: JournalEntity | null;
  existingISSNs: string[];
  invalidExistingISSNs: string[];
  recommendedISSN?: string;
  recommendedTitle?: string;
  allowISSNWrite: boolean;
  allowTitleWrite: boolean;
}

const NON_JOURNAL_SOURCE_TYPES = new Set(["repository", "ebook platform", "metadata"]);

/**
 * Normalizes a raw ISSN string into standard XXXX-XXXX format after validating
 * its ISO 3297 mod-11 check digit. Returns undefined for malformed or invalid checksums.
 */
export function normalizeISSN(raw?: unknown): string | undefined {
  if (!raw || typeof raw !== "string")
    return undefined;
  const cleaned = raw.trim().toUpperCase().replace(/-/g, "");
  if (!/^\d{7}[\dX]$/.test(cleaned) || [...cleaned].reduce((sum, char, index) => sum + (char === "X" ? 10 : Number(char)) * (8 - index), 0) % 11 !== 0)
    return undefined;
  return `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
}

function dedupeStrings(values: ReadonlyArray<string | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

export function extractItemISSNs(rawISSN?: unknown): ParsedItemISSNs {
  if (typeof rawISSN !== "string" || !rawISSN.trim())
    return { valid: [], invalid: [] };

  const valid: string[] = [];
  const invalid: string[] = [];
  let issnL: string | undefined;
  let printISSN: string | undefined;
  let electronicISSN: string | undefined;

  const parts = rawISSN.split(/\s*[,;/\n]+\s*/).map(part => part.trim()).filter(Boolean);
  for (const part of parts) {
    const labelMatch = part.match(/^(issn-?l|p-?issn|print(?:\s+issn)?|e-?issn|electronic(?:\s+issn)?|online(?:\s+issn)?|issn)(?:\s*[:=]\s*|\s+)(\S.*)$/i);
    const label = labelMatch?.[1]?.toLowerCase() || "";
    const candidate = (labelMatch?.[2] || part).trim();
    const normalized = normalizeISSN(candidate);
    if (!normalized) {
      invalid.push(part);
      continue;
    }
    if (!valid.includes(normalized))
      valid.push(normalized);
    if (/^issn-?l$/.test(label) && !issnL)
      issnL = normalized;
    else if (/^(?:p-?issn|print)/.test(label) && !printISSN)
      printISSN = normalized;
    else if (/^(?:e-?issn|electronic|online)/.test(label) && !electronicISSN)
      electronicISSN = normalized;
  }

  return { valid, invalid, issnL, printISSN, electronicISSN };
}

export function extractJournalEntityFromOpenAlex(
  work: OpenAlexWork | null | undefined,
  expectedDOI?: string,
): JournalEntity | null {
  if (!work || typeof work !== "object")
    return null;

  const workDOI = normalizeDOI(work.doi);
  if (expectedDOI !== undefined) {
    const cleanExpected = normalizeDOI(expectedDOI);
    if (!cleanExpected || !workDOI || workDOI !== cleanExpected)
      return null;
  }

  const source = work.primary_location?.source;
  if (!source || typeof source !== "object")
    return null;

  const sourceType = String(source.type || "").trim().toLowerCase();
  if (sourceType && NON_JOURNAL_SOURCE_TYPES.has(sourceType))
    return null;

  const rejectedISSNs: string[] = [];
  let issnL: string | undefined;
  if (typeof source.issn_l === "string" && source.issn_l.trim()) {
    const validated = normalizeISSN(source.issn_l);
    if (validated)
      issnL = validated;
    else
      rejectedISSNs.push(source.issn_l.trim());
  }

  const variantISSNs: string[] = [];
  if (Array.isArray(source.issn)) {
    for (const raw of source.issn) {
      if (typeof raw !== "string" || !raw.trim())
        continue;
      const validated = normalizeISSN(raw);
      if (validated) {
        if (!variantISSNs.includes(validated))
          variantISSNs.push(validated);
      }
      else if (!rejectedISSNs.includes(raw.trim())) {
        rejectedISSNs.push(raw.trim());
      }
    }
  }

  const allISSNs = dedupeStrings([issnL, ...variantISSNs]);
  const canonicalTitle = String(source.display_name || "").trim() || undefined;
  if (!canonicalTitle && !allISSNs.length)
    return null;

  const preferredISSN = issnL || variantISSNs[0];
  return {
    source: "OpenAlex",
    sourceID: String(source.id || "").trim() || undefined,
    canonicalTitle,
    publisher: String(source.host_organization_name || "").trim() || undefined,
    issns: {
      issnL,
      variantISSNs,
      allISSNs,
      rejectedISSNs,
    },
    preferredISSN,
    doi: workDOI || undefined,
  };
}

export function extractJournalEntityFromCrossref(
  work: CrossrefWork | null | undefined,
  expectedDOI?: string,
): JournalEntity | null {
  if (!work || typeof work !== "object")
    return null;

  const workDOI = normalizeDOI(work.DOI);
  if (expectedDOI !== undefined) {
    const cleanExpected = normalizeDOI(expectedDOI);
    if (!cleanExpected || !workDOI || workDOI !== cleanExpected)
      return null;
  }

  const rejectedISSNs: string[] = [];
  const variantISSNs: string[] = [];
  let printISSN: string | undefined;
  let electronicISSN: string | undefined;

  const recordVariant = (raw: unknown, kind?: string) => {
    if (typeof raw !== "string" || !raw.trim())
      return;
    const validated = normalizeISSN(raw);
    if (!validated) {
      if (!rejectedISSNs.includes(raw.trim()))
        rejectedISSNs.push(raw.trim());
      return;
    }
    if (!variantISSNs.includes(validated))
      variantISSNs.push(validated);
    if (kind === "print" && !printISSN)
      printISSN = validated;
    else if (kind === "electronic" && !electronicISSN)
      electronicISSN = validated;
  };

  if (Array.isArray(work["issn-type"])) {
    for (const entry of work["issn-type"])
      recordVariant(entry?.value, String(entry?.type || "").trim().toLowerCase());
  }
  if (Array.isArray(work.ISSN)) {
    for (const raw of work.ISSN)
      recordVariant(raw);
  }

  const allISSNs = dedupeStrings([printISSN, electronicISSN, ...variantISSNs]);
  const rawTitle = Array.isArray(work["container-title"]) ? work["container-title"][0] : undefined;
  const canonicalTitle = typeof rawTitle === "string" && rawTitle.trim() ? rawTitle.trim() : undefined;
  if (!canonicalTitle && !allISSNs.length)
    return null;

  const preferredISSN = printISSN || electronicISSN || variantISSNs[0];
  return {
    source: "Crossref",
    canonicalTitle,
    publisher: typeof work.publisher === "string" && work.publisher.trim() ? work.publisher.trim() : undefined,
    issns: {
      printISSN,
      electronicISSN,
      variantISSNs,
      allISSNs,
      rejectedISSNs,
    },
    preferredISSN,
    doi: workDOI || undefined,
  };
}

export function journalTitlesEquivalent(a?: string, b?: string): boolean {
  const left = String(a || "").trim();
  const right = String(b || "").trim();
  if (!left || !right)
    return false;
  return normalizeJournalTitle(left) === normalizeJournalTitle(right)
    || journalTitleKey(left) === journalTitleKey(right);
}

export function assessJournalEntityStandardization(
  input: { publicationTitle?: string; ISSN?: string; journalAbbreviation?: string },
  entity: JournalEntity | null,
  options: { mode?: "blank" | "all"; knownCanonicalTitle?: string } = {},
): JournalEntityAssessment {
  const parsedExisting = extractItemISSNs(input.ISSN);
  const existingISSNs = parsedExisting.valid;
  const invalidExistingISSNs = parsedExisting.invalid;

  if (!entity) {
    return { status: "unavailable", entity: null, existingISSNs, invalidExistingISSNs, allowISSNWrite: false, allowTitleWrite: false };
  }
  const entityISSNs = entity.issns.allISSNs;
  const issnOverlap = existingISSNs.length > 0 && existingISSNs.some(issn => entityISSNs.includes(issn));
  if (existingISSNs.length > 0 && entityISSNs.length > 0 && !issnOverlap) {
    return { status: "mismatch", reason: "issn-mismatch", entity, existingISSNs, invalidExistingISSNs, allowISSNWrite: false, allowTitleWrite: false };
  }
  const itemTitle = String(input.publicationTitle || "").trim();
  const entityTitle = String(entity.canonicalTitle || "").trim();
  const titleMatches = Boolean(
    itemTitle && entityTitle && (
      journalTitlesEquivalent(itemTitle, entityTitle)
      || (options.knownCanonicalTitle && journalTitlesEquivalent(options.knownCanonicalTitle, entityTitle))
    ),
  );
  if (itemTitle && entityTitle && !titleMatches && !issnOverlap) {
    return { status: "mismatch", reason: "title-mismatch", entity, existingISSNs, invalidExistingISSNs, allowISSNWrite: false, allowTitleWrite: false };
  }

  const hasValidExisting = existingISSNs.length > 0;
  const hasInvalidExisting = invalidExistingISSNs.length > 0;
  const allowISSNWrite = Boolean(entity.preferredISSN) && (
    (!hasValidExisting && !hasInvalidExisting)
    || (options.mode === "all" && hasInvalidExisting && !hasValidExisting && titleMatches)
  );
  const allowTitleWrite = Boolean(entityTitle) && (
    !itemTitle
    || (options.mode === "all" && (titleMatches || issnOverlap) && itemTitle !== entityTitle)
  );

  let status: JournalEntityStatus = "match";
  let reason: JournalEntityAssessment["reason"];
  if (hasInvalidExisting && !hasValidExisting) {
    status = "invalid-existing";
    reason = "invalid-existing-issn";
  }
  else if (allowISSNWrite || allowTitleWrite) {
    status = "enrichable";
  }

  return {
    status,
    reason,
    entity,
    existingISSNs,
    invalidExistingISSNs,
    recommendedISSN: entity.preferredISSN,
    recommendedTitle: entityTitle || undefined,
    allowISSNWrite,
    allowTitleWrite,
  };
}

export function formatJournalEntitySummary(assessment: JournalEntityAssessment): string {
  const entity = assessment.entity;
  if (!entity)
    return "";

  const parts: string[] = [];
  if (entity.canonicalTitle)
    parts.push(entity.canonicalTitle);
  if (entity.issns.issnL)
    parts.push(`ISSN-L: ${entity.issns.issnL}`);
  if (entity.issns.printISSN)
    parts.push(`pISSN: ${entity.issns.printISSN}`);
  if (entity.issns.electronicISSN)
    parts.push(`eISSN: ${entity.issns.electronicISSN}`);

  const typedSet = new Set([entity.issns.printISSN, entity.issns.electronicISSN].filter(Boolean));
  const extraVariants = entity.issns.variantISSNs.filter(issn => !typedSet.has(issn));
  if (extraVariants.length)
    parts.push(`Print/eISSN: ${extraVariants.join(", ")}`);

  if (assessment.invalidExistingISSNs.length)
    parts.push(`invalid existing ISSN: ${assessment.invalidExistingISSNs.join(", ")}`);

  return parts.join(" · ");
}
