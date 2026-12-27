import type { CreatorFormatPreset } from "../metadata/creator-disambiguation-format";
import { bumpLintPrefsRevision } from "../../utils/lint-fingerprint-cache";
import { classifyDOI } from "../metadata/tool-update-metadata/identifiers";
import { getPref, setPref } from "./prefs";

export type ComplianceStyleProfileId
  = | "gbt7714"
    | "ieee-acm"
    | "nature-science"
    | "apa7"
    | "pubmed-vancouver";

export const COMPLIANCE_STYLE_PROFILE_IDS: readonly ComplianceStyleProfileId[] = [
  "gbt7714",
  "ieee-acm",
  "nature-science",
  "apa7",
  "pubmed-vancouver",
] as const;

export interface ComplianceStyleProfileSpec {
  id: ComplianceStyleProfileId;
  creatorFormat: CreatorFormatPreset;
  prefs: Record<string, boolean | string>;
  requiredByItemType: Partial<Record<string, readonly string[]>>;
}

export const COMPLIANCE_STYLE_PROFILES: Record<ComplianceStyleProfileId, ComplianceStyleProfileSpec> = {
  "gbt7714": {
    id: "gbt7714",
    creatorFormat: "initials-compact",
    prefs: {
      "creators.disambiguation.format": "initials-compact",
      "creators.format.western": "initials-compact",
      "creators.format.pinyin": "initials-compact",
      "creators.format.cjk": "split",
      "rule.require-journal-abbr": true,
      "rule.require-journal-abbr.usefull": false,
      "rule.require-journal-abbr.withDots": false,
      "rule.correct-title-sentence-case": false,
      "rule.no-title-trailing-dot": true,
      "rule.correct-pages-connector": true,
    },
    requiredByItemType: {
      journalArticle: ["title", "creators", "publicationTitle", "date", "volume", "pages"],
      conferencePaper: ["title", "creators", "proceedingsTitle", "date", "pages"],
      book: ["title", "creators", "publisher", "place", "date"],
      thesis: ["title", "creators", "university", "place", "date"],
    },
  },
  "ieee-acm": {
    id: "ieee-acm",
    creatorFormat: "initials-dotted",
    prefs: {
      "creators.disambiguation.format": "initials-dotted",
      "creators.format.western": "initials-dotted",
      "creators.format.pinyin": "hyphenated",
      "creators.format.cjk": "split",
      "rule.require-journal-abbr": true,
      "rule.require-journal-abbr.usefull": false,
      "rule.require-journal-abbr.withDots": true,
      "rule.correct-title-sentence-case": false,
      "rule.no-title-trailing-dot": true,
      "rule.correct-pages-connector": true,
    },
    requiredByItemType: {
      journalArticle: ["title", "creators", "publicationTitle", "journalAbbreviation", "date", "volume", "pages", "DOI"],
      conferencePaper: ["title", "creators", "proceedingsTitle", "date", "pages", "DOI"],
      book: ["title", "creators", "publisher", "date"],
    },
  },
  "nature-science": {
    id: "nature-science",
    creatorFormat: "full-middle-initial",
    prefs: {
      "creators.disambiguation.format": "full-middle-initial",
      "creators.format.western": "full-middle-initial",
      "creators.format.pinyin": "hyphenated",
      "creators.format.cjk": "split",
      "rule.require-journal-abbr": true,
      "rule.require-journal-abbr.usefull": false,
      "rule.require-journal-abbr.withDots": false,
      "rule.correct-title-sentence-case": true,
      "rule.no-title-trailing-dot": true,
      "rule.correct-pages-connector": true,
    },
    requiredByItemType: {
      journalArticle: ["title", "creators", "publicationTitle", "journalAbbreviation", "date", "volume", "pages", "DOI"],
      conferencePaper: ["title", "creators", "proceedingsTitle", "date", "pages"],
      book: ["title", "creators", "publisher", "date"],
    },
  },
  "apa7": {
    id: "apa7",
    creatorFormat: "full-western",
    prefs: {
      "creators.disambiguation.format": "full-western",
      "creators.format.western": "full",
      "creators.format.pinyin": "joined",
      "creators.format.cjk": "split",
      "rule.require-journal-abbr": false,
      "rule.require-journal-abbr.usefull": true,
      "rule.correct-title-sentence-case": true,
      "rule.no-title-trailing-dot": true,
      "rule.correct-pages-connector": true,
    },
    requiredByItemType: {
      journalArticle: ["title", "creators", "publicationTitle", "date", "volume", "pages", "DOI"],
      conferencePaper: ["title", "creators", "proceedingsTitle", "date"],
      book: ["title", "creators", "publisher", "date"],
    },
  },
  "pubmed-vancouver": {
    id: "pubmed-vancouver",
    creatorFormat: "initials-compact",
    prefs: {
      "creators.disambiguation.format": "initials-compact",
      "creators.format.western": "initials-compact",
      "creators.format.pinyin": "initials-compact",
      "creators.format.cjk": "split",
      "rule.require-journal-abbr": true,
      "rule.require-journal-abbr.usefull": false,
      "rule.require-journal-abbr.withDots": false,
      "rule.correct-title-sentence-case": true,
      "rule.no-title-trailing-dot": true,
      "rule.correct-pages-connector": true,
    },
    requiredByItemType: {
      journalArticle: ["title", "creators", "publicationTitle", "journalAbbreviation", "date", "volume", "pages", "DOI"],
      book: ["title", "creators", "publisher", "date"],
    },
  },
};

export function isComplianceStyleProfileId(value: unknown): value is ComplianceStyleProfileId {
  return typeof value === "string" && (COMPLIANCE_STYLE_PROFILE_IDS as readonly string[]).includes(value);
}

export function getActiveStyleProfile(): ComplianceStyleProfileId {
  const raw = getPref("workflow.styleProfile" as any, "ieee-acm");
  return isComplianceStyleProfileId(raw) ? raw : "ieee-acm";
}

export function applyStyleProfile(profileId: ComplianceStyleProfileId): number {
  const spec = COMPLIANCE_STYLE_PROFILES[profileId];
  setPref("workflow.styleProfile" as any, profileId);
  let applied = 0;
  for (const [key, value] of Object.entries(spec.prefs)) {
    setPref(key as any, value as any);
    applied++;
  }
  bumpLintPrefsRevision();
  return applied;
}

export interface ComplianceItemSnapshot {
  itemType: string;
  creatorsCount: number;
  fields: Record<string, string>;
}

const BASE_FIELDS = ["title", "creators", "date"] as const;
const CHAPTER_FIELDS = ["title", "creators", "bookTitle", "date", "publisher"] as const;
const THESIS_FIELDS = ["title", "creators", "university", "date"] as const;

export function requiredSubmissionFields(type: string, profileId: ComplianceStyleProfileId): readonly string[] {
  return COMPLIANCE_STYLE_PROFILES[profileId].requiredByItemType[type]
    ?? (type === "bookSection" ? CHAPTER_FIELDS : type === "thesis" ? THESIS_FIELDS : BASE_FIELDS);
}

export { classifyDOI as submissionDOIStatus };

export function evaluateSubmissionCompliance(
  snapshot: ComplianceItemSnapshot,
  profileId: ComplianceStyleProfileId,
  doiState = classifyDOI(snapshot.fields.DOI),
): string[] {
  const required = requiredSubmissionFields(snapshot.itemType, profileId);
  const missing: string[] = [];
  for (const field of required) {
    if (field === "creators") {
      if (snapshot.creatorsCount <= 0)
        missing.push("creators");
      continue;
    }
    if (!String(snapshot.fields[field] || "").trim())
      missing.push(field);
  }
  if (doiState === "invalid")
    missing.push("DOI");
  return missing;
}
