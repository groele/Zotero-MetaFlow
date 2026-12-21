import type { PrimaryCreatorOptions } from "../authors/primary-creators";
import type {
  AnnualHeatmapMatrix,
  AuthorPaperInput,
  AuthorStatRow,
  InstitutionComparisonSummary,
  InstitutionGroupRow,
  JournalComparisonSummary,
  JournalGroupRow,
} from "./author-stats-types";
import {
  extractDedupedPaperAuthors,
  resolvePaperExactCycle,
  resolveVerifiedPaperAttribution,
} from "../authors/author-attribution";
import { pct1, round2, summarizeExactCycles } from "./author-stats-types";
import { journalKey } from "./dashboard-data";

interface InstitutionBucket {
  key: string;
  name: string;
  countryCode: string | null;
  ror: string | null;
  totalPapers: number;
  fractionalSum: number;
  authors: Set<string>;
  verifiedCorrespondingPapers: number;
  journals: Map<string, number>;
  years: Set<string>;
  spans: number[];
  fallbackCycleCount: number;
  itemKeys: string[];
}

interface JournalBucket {
  key: string;
  name: string;
  totalPapers: number;
  authors: Set<string>;
  authorLinks: number;
  papersWithAuthors: number;
  collaborativePapers: number;
  verifiedCorrespondingPapers: number;
  years: Set<string>;
  spans: number[];
  fallbackCycleCount: number;
  missingCycleCount: number;
  itemKeys: string[];
}

function canonicalInstitutionKey(name: string, ror?: string): string {
  const cleanRor = String(ror || "").trim().toLowerCase();
  if (cleanRor)
    return `ror:${cleanRor}`;
  return `name:${name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase()}`;
}

export function computeInstitutionComparison(
  papers: readonly AuthorPaperInput[],
  creatorOptions?: PrimaryCreatorOptions,
): InstitutionComparisonSummary {
  const buckets = new Map<string, InstitutionBucket>();
  const seenPaperKeys = new Set<string>();
  const unknownItemKeys: string[] = [];
  let scopedPapers = 0;

  for (const paper of papers) {
    const paperKey = String(paper.itemKey || "").trim();
    if (paperKey) {
      if (seenPaperKeys.has(paperKey))
        continue;
      seenPaperKeys.add(paperKey);
    }
    scopedPapers++;

    const validAuthors = extractDedupedPaperAuthors(paper.creators, paper.itemType, creatorOptions);
    const verifiedAttr = resolveVerifiedPaperAttribution(validAuthors, paper.researchMetadata);
    if (!verifiedAttr) {
      unknownItemKeys.push(paper.itemKey);
      continue;
    }

    // Deduplicate institutions within a single paper so multiple co-authors from the same
    // institution count as 1 unique paper for that institution.
    const paperInsts = new Map<string, { name: string; countryCode?: string; ror?: string; authorKeys: Set<string>; hasCorr: boolean }>();
    for (const [authorKey, verified] of verifiedAttr.matchedByKey) {
      const isCorr = verifiedAttr.verifiedCorrespondingKeys.has(authorKey);
      for (const aff of verified.affiliations) {
        const cleanName = aff.name.trim();
        if (!cleanName)
          continue;
        const instKey = canonicalInstitutionKey(cleanName, aff.ror);
        let entry = paperInsts.get(instKey);
        if (!entry) {
          entry = { name: cleanName, countryCode: aff.countryCode, ror: aff.ror, authorKeys: new Set(), hasCorr: false };
          paperInsts.set(instKey, entry);
        }
        else {
          if (cleanName.length > entry.name.length && !entry.ror)
            entry.name = cleanName;
          if (!entry.countryCode && aff.countryCode)
            entry.countryCode = aff.countryCode;
        }
        entry.authorKeys.add(authorKey);
        if (isCorr)
          entry.hasCorr = true;
      }
    }

    if (!paperInsts.size) {
      unknownItemKeys.push(paper.itemKey);
      continue;
    }

    const fracCredit = 1 / paperInsts.size;
    const journalName = String(paper.journal || "").trim();
    const yearValue = /^\d{4}$/.test(paper.year) ? paper.year : "";
    const cycle = resolvePaperExactCycle(paper);

    for (const [instKey, entry] of paperInsts) {
      let bucket = buckets.get(instKey);
      if (!bucket) {
        bucket = {
          key: instKey,
          name: entry.name,
          countryCode: entry.countryCode ?? null,
          ror: entry.ror ?? null,
          totalPapers: 0,
          fractionalSum: 0,
          authors: new Set(),
          verifiedCorrespondingPapers: 0,
          journals: new Map(),
          years: new Set(),
          spans: [],
          fallbackCycleCount: 0,
          itemKeys: [],
        };
        buckets.set(instKey, bucket);
      }
      bucket.totalPapers++;
      bucket.fractionalSum += fracCredit;
      bucket.itemKeys.push(paper.itemKey);
      for (const ak of entry.authorKeys)
        bucket.authors.add(ak);
      if (entry.hasCorr)
        bucket.verifiedCorrespondingPapers++;
      if (!bucket.countryCode && entry.countryCode)
        bucket.countryCode = entry.countryCode;
      if (journalName && journalName !== "?")
        bucket.journals.set(journalName, (bucket.journals.get(journalName) ?? 0) + 1);
      if (yearValue)
        bucket.years.add(yearValue);
      if (cycle.kind === "exact" && cycle.days !== null)
        bucket.spans.push(cycle.days);
      else if (cycle.kind === "fallback")
        bucket.fallbackCycleCount++;
    }
  }

  const institutions: InstitutionGroupRow[] = [...buckets.values()].map((bucket) => {
    const topJournals = [...bucket.journals.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const years = [...bucket.years].sort();
    const dist = summarizeExactCycles(bucket.spans);
    return {
      key: bucket.key,
      name: bucket.name,
      countryCode: bucket.countryCode,
      ror: bucket.ror,
      totalPapers: bucket.totalPapers,
      fractionalPapers: round2(bucket.fractionalSum),
      authorCount: bucket.authors.size,
      verifiedCorrespondingPapers: bucket.verifiedCorrespondingPapers,
      journalCount: bucket.journals.size,
      topJournals,
      firstYear: years[0] ?? null,
      latestYear: years[years.length - 1] ?? null,
      cycleCount: dist.n,
      fallbackCycleCount: bucket.fallbackCycleCount,
      medianCycleDays: dist.median,
      q1CycleDays: dist.q1,
      q3CycleDays: dist.q3,
      iqrCycleDays: dist.iqr,
      itemKeys: bucket.itemKeys,
    };
  }).sort((a, b) => b.totalPapers - a.totalPapers || b.fractionalPapers - a.fractionalPapers || a.name.localeCompare(b.name));

  const papersWithKnownInstitution = scopedPapers - unknownItemKeys.length;
  return {
    scopedPapers,
    papersWithKnownInstitution,
    papersUnknownInstitution: unknownItemKeys.length,
    knownCoveragePct: pct1(papersWithKnownInstitution, scopedPapers),
    unknownItemKeys,
    institutions,
  };
}

export function computeJournalComparison(
  papers: readonly AuthorPaperInput[],
  creatorOptions?: PrimaryCreatorOptions,
): JournalComparisonSummary {
  const buckets = new Map<string, JournalBucket>();
  const seenPaperKeys = new Set<string>();
  const unknownItemKeys: string[] = [];
  let scopedPapers = 0;

  for (const paper of papers) {
    const paperKey = String(paper.itemKey || "").trim();
    if (paperKey) {
      if (seenPaperKeys.has(paperKey))
        continue;
      seenPaperKeys.add(paperKey);
    }
    scopedPapers++;

    const rawJournal = String(paper.journal || "").trim();
    const jKey = journalKey(rawJournal);
    if (!jKey || jKey === "?") {
      unknownItemKeys.push(paper.itemKey);
      continue;
    }

    let bucket = buckets.get(jKey);
    if (!bucket) {
      bucket = {
        key: jKey,
        name: rawJournal,
        totalPapers: 0,
        authors: new Set(),
        authorLinks: 0,
        papersWithAuthors: 0,
        collaborativePapers: 0,
        verifiedCorrespondingPapers: 0,
        years: new Set(),
        spans: [],
        fallbackCycleCount: 0,
        missingCycleCount: 0,
        itemKeys: [],
      };
      buckets.set(jKey, bucket);
    }
    if (rawJournal.length > bucket.name.length)
      bucket.name = rawJournal;
    bucket.totalPapers++;
    bucket.itemKeys.push(paper.itemKey);

    const validAuthors = extractDedupedPaperAuthors(paper.creators, paper.itemType, creatorOptions);
    if (validAuthors.length) {
      bucket.papersWithAuthors++;
      bucket.authorLinks += validAuthors.length;
      if (validAuthors.length > 1)
        bucket.collaborativePapers++;
      for (const a of validAuthors)
        bucket.authors.add(a.key);
      const verifiedAttr = resolveVerifiedPaperAttribution(validAuthors, paper.researchMetadata);
      if (verifiedAttr && verifiedAttr.verifiedCorrespondingKeys.size > 0)
        bucket.verifiedCorrespondingPapers++;
    }

    const yearValue = /^\d{4}$/.test(paper.year) ? paper.year : "";
    if (yearValue)
      bucket.years.add(yearValue);
    const cycle = resolvePaperExactCycle(paper);
    if (cycle.kind === "exact" && cycle.days !== null)
      bucket.spans.push(cycle.days);
    else if (cycle.kind === "fallback")
      bucket.fallbackCycleCount++;
    else
      bucket.missingCycleCount++;
  }

  const journals: JournalGroupRow[] = [...buckets.values()].map((bucket) => {
    const years = [...bucket.years].sort();
    const dist = summarizeExactCycles(bucket.spans);
    return {
      key: bucket.key,
      name: bucket.name,
      totalPapers: bucket.totalPapers,
      authorCount: bucket.authors.size,
      avgAuthorsPerPaper: bucket.papersWithAuthors ? Math.round((bucket.authorLinks / bucket.papersWithAuthors) * 10) / 10 : 0,
      collaborativePapers: bucket.collaborativePapers,
      collaborationRate: pct1(bucket.collaborativePapers, bucket.papersWithAuthors),
      verifiedCorrespondingPapers: bucket.verifiedCorrespondingPapers,
      firstYear: years[0] ?? null,
      latestYear: years[years.length - 1] ?? null,
      cycleCount: dist.n,
      fallbackCycleCount: bucket.fallbackCycleCount,
      missingCycleCount: bucket.missingCycleCount,
      medianCycleDays: dist.median,
      q1CycleDays: dist.q1,
      q3CycleDays: dist.q3,
      iqrCycleDays: dist.iqr,
      itemKeys: bucket.itemKeys,
    };
  }).sort((a, b) => b.totalPapers - a.totalPapers || b.authorCount - a.authorCount || a.name.localeCompare(b.name));

  const papersWithKnownJournal = scopedPapers - unknownItemKeys.length;
  return {
    scopedPapers,
    papersWithKnownJournal,
    papersUnknownJournal: unknownItemKeys.length,
    knownCoveragePct: pct1(papersWithKnownJournal, scopedPapers),
    unknownItemKeys,
    journals,
  };
}

export function computeAnnualHeatmapMatrix(
  authors: readonly AuthorStatRow[],
  maxYears = 12,
): AnnualHeatmapMatrix {
  const yearSet = new Set<string>();
  const yearItems = new Map<string, Set<string>>();
  const datedItems = new Set<string>();
  const allVisibleItems = new Set<string>();
  let maxCellCount = 0;

  for (const author of authors) {
    for (const k of author.itemKeys)
      allVisibleItems.add(k);
    for (const row of author.annualBreakdown) {
      if (!/^\d{4}$/.test(row.year))
        continue;
      yearSet.add(row.year);
      if (row.total > maxCellCount)
        maxCellCount = row.total;
      let bucket = yearItems.get(row.year);
      if (!bucket) {
        bucket = new Set();
        yearItems.set(row.year, bucket);
      }
      for (const k of row.itemKeys) {
        bucket.add(k);
        datedItems.add(k);
      }
    }
  }

  const years = [...yearSet].sort().slice(-maxYears);
  const yearTotals = years.map((year) => {
    const keys = [...(yearItems.get(year) ?? [])];
    return { year, uniquePaperCount: keys.length, itemKeys: keys };
  });
  const missingYearItemKeys = [...allVisibleItems].filter(k => !datedItems.has(k));

  return {
    years,
    yearTotals,
    maxCellCount: Math.max(1, maxCellCount),
    missingYearPaperCount: missingYearItemKeys.length,
    missingYearItemKeys,
  };
}
