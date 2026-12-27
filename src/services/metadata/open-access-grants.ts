import type { EditorialNotice } from "./editorial-notices";
import type { CrossrefWork } from "./tool-update-metadata/services/crossref-service";
import type { OpenAlexWork } from "./tool-update-metadata/services/openalex-service";
import { parseResponseJSON, requestServiceGET } from "../network/http";
import { extractCrossrefEditorialRelations } from "./editorial-notices";
import { normalizeDOI } from "./tool-update-metadata/policy";

export interface OpenAccessGrantsInfo {
  isOA: boolean;
  oaStatus: string;
  oaUrl?: string;
  grants: string[];
}

export type IntegrityRiskLevel = "retracted" | "concern" | "correction" | "warning" | "clean" | "unchecked";

export interface IntegrityRiskAssessment {
  level: IntegrityRiskLevel;
  reasons: string[];
  relatedDOIs: string[];
  notices?: EditorialNotice[];
}

export function extractOpenAccessAndGrants(work?: OpenAlexWork | null): OpenAccessGrantsInfo | null {
  if (!work || typeof work !== "object")
    return null;
  const oa = work.open_access;
  const isOA = Boolean(oa?.is_oa);
  const oaStatus = String(oa?.oa_status || (isOA ? "open" : "closed")).trim().toLowerCase();
  const oaUrl = String(
    work.best_oa_location?.pdf_url
    || oa?.oa_url
    || work.best_oa_location?.landing_page_url
    || "",
  ).trim() || undefined;

  const grantSet = new Set<string>();
  if (Array.isArray(work.grants)) {
    for (const grant of work.grants) {
      const funder = String(grant?.funder_display_name || "").trim();
      const award = String(grant?.award_id || "").trim();
      if (funder && award)
        grantSet.add(`${funder} (${award})`);
      else if (funder)
        grantSet.add(funder);
      else if (award)
        grantSet.add(award);
    }
  }

  return {
    isOA,
    oaStatus,
    oaUrl,
    grants: [...grantSet].slice(0, 8),
  };
}

export function assessIntegrityRisk(input: {
  openAlex?: OpenAlexWork | null;
  crossref?: CrossrefWork | null;
  casWarning?: string;
}): IntegrityRiskAssessment {
  const reasons: string[] = [];
  const notices: EditorialNotice[] = [];
  const relatedDOIs = new Set<string>();
  let level: IntegrityRiskLevel = input.openAlex || input.crossref ? "clean" : "unchecked";

  const promote = (next: IntegrityRiskLevel) => {
    const rank: Record<IntegrityRiskLevel, number> = {
      unchecked: -1,
      clean: 0,
      warning: 1,
      correction: 2,
      concern: 3,
      retracted: 4,
    };
    if (rank[next] > rank[level])
      level = next;
  };

  if (input.openAlex?.is_retracted === true) {
    promote("retracted");
    notices.push({ kind: "retracted" });
    reasons.push("OpenAlex: Retracted work");
  }

  if (input.crossref) {
    const editorial = extractCrossrefEditorialRelations(input.crossref);
    if (editorial) {
      for (const notice of editorial.incoming) {
        notices.push(notice);
        if (notice.doi)
          relatedDOIs.add(notice.doi);
        if (notice.kind === "retracted") {
          promote("retracted");
          reasons.push(notice.doi ? `Crossref: Retraction (${notice.doi})` : "Crossref: Retraction notice");
        }
        else if (notice.kind === "concern") {
          promote("concern");
          reasons.push(notice.doi ? `Crossref: Expression of concern (${notice.doi})` : "Crossref: Expression of concern");
        }
        else if (notice.kind === "correction") {
          promote("correction");
          reasons.push(notice.doi ? `Crossref: Correction/Erratum (${notice.doi})` : "Crossref: Correction/Erratum");
        }
      }
    }
  }

  if (input.casWarning && !/^(?:否|no|none|false|-)$/i.test(input.casWarning.trim())) {
    promote("warning");
    reasons.push(`CAS Journal Warning: ${input.casWarning.trim()}`);
  }

  return {
    level,
    reasons: [...new Set(reasons)],
    relatedDOIs: [...relatedDOIs],
    notices,
  };
}

export async function fetchOpenAlexMetadataByDOI(doi: string, signal?: AbortSignal): Promise<OpenAlexWork | null> {
  const clean = normalizeDOI(doi);
  if (!clean)
    return null;
  const url = `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(clean)}`;
  try {
    const res = await requestServiceGET("openalex", url, { timeout: 10000 }, signal);
    const parsed = parseResponseJSON<OpenAlexWork>(res);
    if (parsed?.doi && normalizeDOI(parsed.doi) !== clean)
      return null;
    return parsed && (parsed.id || parsed.title || parsed.open_access || parsed.grants || typeof parsed.is_retracted === "boolean" || parsed.primary_location || parsed.authorships) ? parsed : null;
  }
  catch {
    return null;
  }
}

export async function fetchCrossrefWorkByDOI(doi: string, signal?: AbortSignal): Promise<CrossrefWork | null> {
  const clean = normalizeDOI(doi);
  if (!clean)
    return null;
  const url = `https://api.crossref.org/works/${encodeURIComponent(clean)}`;
  try {
    const res = await requestServiceGET("crossref", url, { timeout: 10000 }, signal);
    const parsed = parseResponseJSON<{ message?: CrossrefWork }>(res);
    return parsed?.message && normalizeDOI(parsed.message.DOI) === clean ? parsed.message : null;
  }
  catch {
    return null;
  }
}

export function upsertExtraPrefixedLines(extra: string, updates: ReadonlyArray<readonly [string, string]>): string {
  const lines = extra ? extra.split(/\r?\n/) : [];
  const next = [...lines];
  for (const [prefix, value] of updates) {
    if (!value)
      continue;
    const formatted = `${prefix}: ${value}`;
    const idx = next.findIndex(line => line.toLowerCase().startsWith(`${prefix.toLowerCase()}:`));
    if (idx >= 0)
      next[idx] = formatted;
    else
      next.push(formatted);
  }
  return next.join("\n").trim();
}
