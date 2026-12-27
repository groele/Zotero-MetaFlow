import type { AuthorStatRow } from "../publication-timeline/author-stats-types";
import type { PreparedAuthorPaper } from "./analysis-identities";
import type { CachedAuthorResearch } from "./author-attribution";
import { normalizeOpenAlexAuthorId } from "./research-team";

export interface AuthorEvidencePaper {
  key: string;
  title: string;
  year: string;
  journal: string;
  position: number;
  total: number;
  corresponding: boolean;
}

export interface AffiliationEvidence {
  name: string;
  earliest: string;
  latest: string;
  keys: string[];
}

/** Restrict the profile to the selected identity's scoped papers, including name-only groups. */
export function summarizeAuthorProfile(author: AuthorStatRow, index: ReadonlyMap<string, PreparedAuthorPaper>) {
  const institutions = new Map<string, AffiliationEvidence>();
  const verifiedKeys: string[] = [];
  const uncertainKeys: string[] = [];
  const samples: AuthorEvidencePaper[] = [];
  const ids = new Set<string>();
  const bylines = new Map<string, { local: string; upstream: string; method: string; keys: string[] }>();
  let expires: number | undefined;
  for (const key of author.itemKeys) {
    const row = index.get(key);
    if (!row)
      continue;
    const position = row.authors.findIndex(a => a.key === author.key);
    if (position < 0)
      continue;
    const { paper, verifiedAttr } = row;
    const metadata = verifiedAttr?.matchedByKey.get(author.key);
    const year = /^[1-9]\d{3}$/.test(paper.year) ? paper.year : "";
    const signature = row.authors[position];
    const local = signature.byline || signature.displayName;
    const upstream = metadata?.name || "";
    const method = signature.identityIssue || metadata?.matchMethod || (metadata ? "full" : signature.collective ? "group" : "local");
    const identity = JSON.stringify([local, upstream, method]);
    const line = bylines.get(identity) ?? { local, upstream, method, keys: [] as string[] };
    line.keys.push(key);
    bylines.set(identity, line);
    if (signature.ambiguous || signature.identityIssue || author.key.endsWith("##?"))
      uncertainKeys.push(key);
    if (paper.title?.trim()) {
      samples.push({
        key,
        year,
        title: paper.title.replace(/<[^>]*>/g, "").trim(),
        journal: paper.journal === "?" ? "" : paper.journal,
        position: position + 1,
        total: row.authors.length,
        corresponding: !!metadata?.explicitCorresponding,
      });
    }
    if (!metadata)
      continue;
    verifiedKeys.push(key);
    const expiry = (paper.researchMetadata as CachedAuthorResearch)?.cacheExpiresAt;
    if (expiry && Number.isFinite(expiry))
      expires = Math.min(expires ?? expiry, expiry);
    const id = normalizeOpenAlexAuthorId(metadata.openAlexID);
    if (id)
      ids.add(id);
    for (const aff of metadata.affiliations) {
      const name = aff.name.trim();
      if (!name)
        continue;
      const identity = (aff.ror || name).normalize("NFKC").toLowerCase();
      const group = institutions.get(identity) ?? { name, earliest: year, latest: year, keys: [] as string[] };
      if (year && (!group.earliest || year < group.earliest))
        group.earliest = year;
      if (year > group.latest)
        group.latest = year;
      if (group.keys.at(-1) !== key)
        group.keys.push(key);
      institutions.set(identity, group);
    }
  }
  const affiliations = [...institutions.values()].sort((a, b) => b.latest.localeCompare(a.latest) || b.keys.length - a.keys.length || a.name.localeCompare(b.name));
  samples.sort((a, b) => b.year.localeCompare(a.year) || Number(b.corresponding) - Number(a.corresponding) || a.title.localeCompare(b.title));
  return {
    affiliations,
    samples: samples.slice(0, 3),
    bylines: [...bylines.values()].sort((a, b) => b.keys.length - a.keys.length || a.local.localeCompare(b.local)),
    verifiedKeys,
    uncertainKeys,
    expires,
    openAlexId: ids.size === 1 ? [...ids][0] : undefined,
    split: author.key.includes("##"),
    conflictingIds: ids.size > 1,
  };
}

export type AuthorProfile = ReturnType<typeof summarizeAuthorProfile>;
