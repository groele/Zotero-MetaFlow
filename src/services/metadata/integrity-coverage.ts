import type { IntegrityRiskAssessment, IntegrityRiskLevel } from "./open-access-grants";
import type { CrossrefWork } from "./tool-update-metadata/services/crossref-service";
import { assessIntegrityRisk, fetchCrossrefWorkByDOI, fetchOpenAlexMetadataByDOI } from "./open-access-grants";
import { classifyDOI } from "./tool-update-metadata/identifiers";
import { normalizeDOI } from "./tool-update-metadata/policy";

const providers = ["openalex", "crossref"] as const;
export type IntegritySource = typeof providers[number];
export type IntegrityCoverage = "no-doi" | "unavailable" | "partial" | "complete";
export interface IntegrityCheck {
  doi: string;
  coverage: IntegrityCoverage;
  missing: IntegritySource[];
  assessment: IntegrityRiskAssessment;
  sources: Partial<Record<IntegritySource, IntegrityRiskAssessment>>;
}

const severity: Record<IntegrityRiskLevel, number> = { unchecked: -1, clean: 0, warning: 1, correction: 2, concern: 3, retracted: 4 };

/** Return only article-level evidence. Journal warnings are evaluated separately. */
function combine(sources: IntegrityCheck["sources"], complete: boolean): IntegrityRiskAssessment {
  const results = Object.values(sources);
  let level: IntegrityRiskLevel = "unchecked";
  for (const row of results) {
    if (severity[row.level] > severity[level] && (complete || row.level !== "clean"))
      level = row.level;
  }
  return {
    level,
    reasons: [...new Set(results.flatMap(r => r.reasons))],
    relatedDOIs: [...new Set(results.flatMap(r => r.relatedDOIs))],
    notices: results.flatMap(r => r.notices || []),
  };
}

async function lookup(provider: IntegritySource, doi: string, signal?: AbortSignal, prefetched?: { crossref: CrossrefWork | null }): Promise<IntegrityRiskAssessment | undefined> {
  signal?.throwIfAborted();
  if (provider === "openalex") {
    const openAlex = await fetchOpenAlexMetadataByDOI(doi, signal);
    if (openAlex && typeof openAlex.is_retracted === "boolean" && integrityDOI(openAlex.doi) === doi)
      return assessIntegrityRisk({ openAlex });
  }
  else {
    const crossref = prefetched ? prefetched.crossref : await fetchCrossrefWorkByDOI(doi, signal);
    if (crossref && integrityDOI(crossref.DOI) === doi)
      return assessIntegrityRisk({ crossref });
  }
}

export function integrityDOI(rawDOI?: string | null): string {
  return typeof rawDOI === "string" && rawDOI.length <= 512 && classifyDOI(rawDOI) !== "invalid" ? normalizeDOI(rawDOI) : "";
}

/** Explicit retries reuse only validated, same-DOI evidence. Routine refreshes pass no previous result. */
export async function checkIntegrityCoverage(rawDOI: string, signal?: AbortSignal, previous?: IntegrityCheck, prefetched?: { crossref: CrossrefWork | null }): Promise<IntegrityCheck> {
  signal?.throwIfAborted();
  const doi = integrityDOI(rawDOI);
  const sources: IntegrityCheck["sources"] = {};
  if (doi) {
    const results = await Promise.all(providers.map(async (provider) => {
      const valid = previous?.doi === doi ? previous.sources[provider] : undefined;
      return valid ?? lookup(provider, doi, signal, prefetched);
    }));
    signal?.throwIfAborted();
    results.forEach((result, i) => {
      if (result)
        sources[providers[i]] = result;
    });
  }
  const missing = providers.filter(provider => !sources[provider]);
  const coverage = !doi ? "no-doi" : missing.length === 2 ? "unavailable" : missing.length ? "partial" : "complete";
  return { doi, coverage, missing, assessment: combine(sources, coverage === "complete"), sources };
}
