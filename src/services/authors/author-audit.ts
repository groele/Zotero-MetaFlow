import type { RawCreatorLike } from "./primary-creators";
import { normalizeAuthorName } from "../metadata/research-metadata";
import { isCJKName } from "./primary-creators";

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

const INITIAL_FIRST_RE = /^[A-Z]\.?(?:\s+[A-Z]\.?)*$/;

export function auditItemAuthors(
  itemKey: string,
  creators: readonly RawCreatorLike[] | null | undefined,
): AuthorAuditFinding[] {
  const authors = (Array.isArray(creators) ? creators : []).filter(c => c && (!c.creatorType || c.creatorType === "author"));
  if (!authors.length)
    return [{ itemKey, kind: "missing", detail: "" }];

  const findings: AuthorAuditFinding[] = [];
  const seen = new Set<string>();

  for (const author of authors) {
    const first = String(author.firstName || "").trim();
    const last = String(author.lastName || "").trim();
    const single = String(author.name || "").trim();

    if (single && !first && !last) {
      if (/\s/.test(single) && !isCJKName(single) && !/\b(?:University|Institute|Lab|Consortium|Group|Committee|Organization|Ltd|Inc)\b/i.test(single))
        findings.push({ itemKey, kind: "single-field-person", detail: single });
    }
    else if (first && !isCJKName(first) && INITIAL_FIRST_RE.test(first)) {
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
  items: ReadonlyArray<{ itemKey: string; creators: readonly RawCreatorLike[] | null | undefined }>,
): AuthorAuditSummary {
  const findings: AuthorAuditFinding[] = [];
  let healthyItems = 0;

  for (const item of items) {
    const itemFindings = auditItemAuthors(item.itemKey, item.creators);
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
