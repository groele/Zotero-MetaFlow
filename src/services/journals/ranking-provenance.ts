import type { EasyScholarField, EasyScholarRank } from "./easyscholar-fields";
import { EASYSCHOLAR_FIELD_DEFINITIONS } from "./easyscholar-fields";

export interface RankingEvidence {
  source: "easyScholar" | "easyScholar-custom" | "njau" | "local" | "extra";
  year?: number;
  fetchedAt?: number;
}

export type RankingProvenance = Partial<Record<EasyScholarField, RankingEvidence>>;

const aliases: Partial<Record<EasyScholarField, string[]>> = {
  impactFactor: ["sciif", "if"],
  impactFactor5Year: ["sciif5", "if5"],
  casUpgrade: ["sciUp"],
  casSmall: ["sciUpSmall"],
  casBasic: ["sciBase"],
  casTop: ["sciUpTop"],
  casWarning: ["sciwarn"],
};

function explicitYear(raw: unknown): number | undefined {
  return (typeof raw === "number" || typeof raw === "string") && /^(?:19|20)\d{2}$/.test(String(raw).trim()) ? Number(raw) : undefined;
}

function timestamp(raw: unknown): number | undefined {
  return typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0 && raw <= Date.now() ? raw : undefined;
}

/** Only accept field-specific years. Publication, query and cache years are unrelated. */
export function easyScholarProvenance(data: EasyScholarRank, raw: unknown, customRank: unknown, fetchedAt?: number): RankingProvenance {
  const official = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const custom = (customRank as { rankInfo?: Record<string, unknown>[] } | null)?.rankInfo;
  const provenance: RankingProvenance = {};
  for (const field of EASYSCHOLAR_FIELD_DEFINITIONS) {
    if (!data[field.key] || field.source === "supplemental")
      continue;
    const years = new Set<number>();
    if (field.source === "custom") {
      const info = Array.isArray(custom) && custom.find(row => row?.uuid === field.uuid);
      const year = info && explicitYear(info.year);
      if (year)
        years.add(year);
    }
    else {
      for (const prefix of [field.key, field.extraKey, ...aliases[field.key] || []]) {
        for (const suffix of ["Year", "_year", "年份"]) {
          const year = explicitYear(official[prefix + suffix]);
          if (year)
            years.add(year);
        }
      }
    }
    provenance[field.key] = {
      source: field.source === "custom" ? "easyScholar-custom" : "easyScholar",
      ...years.size === 1 && { year: [...years][0] },
      ...timestamp(fetchedAt) && { fetchedAt },
    };
  }
  return provenance;
}

export function readRankingEvidence(raw?: RankingEvidence): RankingEvidence | undefined {
  if (!raw || !["easyScholar", "easyScholar-custom", "njau"].includes(raw.source))
    return undefined;
  const year = explicitYear(raw.year);
  const fetchedAt = timestamp(raw.fetchedAt);
  return { source: raw.source, ...year && { year }, ...fetchedAt && { fetchedAt } };
}
