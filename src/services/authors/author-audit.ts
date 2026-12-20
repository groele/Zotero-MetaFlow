import type { RawCreatorLike } from "./primary-creators";
import { normalizeAuthorName } from "../metadata/research-metadata";
import { filterPrimaryCreators, isCJKName } from "./primary-creators";

export type AuthorAuditIssueKind = "missing" | "initials-only" | "duplicate-in-item" | "single-field-person";

export interface AuthorAuditFinding {
  itemKey: string;
  kind: AuthorAuditIssueKind;
  detail: string;
}

export interface AuthorAuditSummary {
  totalItems: number;
  healthyItems: number;
  missingCount: number;
  initialsOnlyCount: number;
  duplicateInItemCount: number;
  singleFieldCount: number;
  findings: AuthorAuditFinding[];
}

const ORG_NAME_RE = /\b(?:University|Universit[éy]|Institute|Institut|Lab|Laboratory|Consortium|Group|Committee|Organi[sz]ation|Ltd|Inc|LLC|GmbH|Corp|Corporation|Company|Center|Centre|Association|Society|Team|Project|Collaboration|Foundation|Agency|Department|Ministry|Council|Network|Hospital|College|School|Academy|Office|Bureau|Board|Initiative|Alliance|Working)\b/i;

/** Matches given names that contain only initials, e.g. "W.", "J.-P.", "W.Z.", "JP". */
export function isInitialsOnly(first: string): boolean {
  const trimmed = String(first || "").trim();
  if (!trimmed || isCJKName(trimmed))
    return false;
  const compact = trimmed.replace(/[.\s\-\u2010\u2011]/g, "");
  if (!/^[A-Z]{1,3}$/.test(compact))
    return false;
  return compact.length === 1 || compact.length < trimmed.length || compact.length <= 2;
}

export function auditItemAuthors(
  itemKey: string,
  creators: readonly RawCreatorLike[] | null | undefined,
  itemType?: string,
): AuthorAuditFinding[] {
  // Use the same primary-creator scoping as the author columns so patents,
  // films, and other non-"author" item types are not reported as missing.
  const authors = filterPrimaryCreators(creators, itemType);
  if (!authors.length)
    return [{ itemKey, kind: "missing", detail: "" }];

  const findings: AuthorAuditFinding[] = [];
  const seen = new Set<string>();

  for (const author of authors) {
    const first = String(author.firstName || "").trim();
    const last = String(author.lastName || "").trim();
    const single = String(author.name || "").trim();

    if (single && !first && !last) {
      if (/\s/.test(single) && !isCJKName(single) && !ORG_NAME_RE.test(single))
        findings.push({ itemKey, kind: "single-field-person", detail: single });
    }
    else if (isInitialsOnly(first)) {
      findings.push({ itemKey, kind: "initials-only", detail: `${first} ${last}`.trim() });
    }

    const key = normalizeAuthorName(single || `${first} ${last}`);
    if (key) {
      if (seen.has(key))
        findings.push({ itemKey, kind: "duplicate-in-item", detail: single || `${first} ${last}`.trim() });
      else
        seen.add(key);
    }
  }

  return findings;
}

export function summarizeAuthorAudit(
  items: ReadonlyArray<{ itemKey: string; itemType?: string; creators: readonly RawCreatorLike[] | null | undefined }>,
): AuthorAuditSummary {
  const findings: AuthorAuditFinding[] = [];
  let healthyItems = 0;

  for (const item of items) {
    const itemFindings = auditItemAuthors(item.itemKey, item.creators, item.itemType);
    if (!itemFindings.length)
      healthyItems++;
    else
      findings.push(...itemFindings);
  }

  return {
    totalItems: items.length,
    healthyItems,
    missingCount: findings.filter(f => f.kind === "missing").length,
    initialsOnlyCount: findings.filter(f => f.kind === "initials-only").length,
    duplicateInItemCount: findings.filter(f => f.kind === "duplicate-in-item").length,
    singleFieldCount: findings.filter(f => f.kind === "single-field-person").length,
    findings,
  };
}
