import type { PrimaryCreatorOptions } from "../authors/primary-creators";
import type { AuthorBucket } from "./author-bucket";
import type {
  AuthorActivityTrend,
  AuthorCoauthorStat,
  AuthorPaperInput,
  AuthorSortKey,
  AuthorStatRow,
  AuthorStatsSummary,
  AuthorYearBreakdown,
} from "./author-stats-types";
import {
  extractDedupedPaperAuthors,
  extractValidatedVerifiedOrcid,
  pickPreferredAuthorDisplayName,
  resolvePaperExactCycle,
  resolveVerifiedPaperAttribution,
} from "../authors/author-attribution";
import { createBucket } from "./author-bucket";
import { hasPaperTimeline, pct1, round2, summarizeExactCycles } from "./author-stats-types";

export type {
  AuthorActivityTrend,
  AuthorCoauthorStat,
  AuthorCreditMode,
  AuthorDataCoverage,
  AuthorJournalStat,
  AuthorPaperCreator,
  AuthorPaperInput,
  AuthorSortKey,
  AuthorStatRow,
  AuthorStatsSummary,
  AuthorYearBreakdown,
} from "./author-stats-types";

function computeTrend(yearCounts: Record<string, number>, latestYear: number | null, totalPapers: number): { recentPapers2Y: number; trend: AuthorActivityTrend } {
  if (latestYear === null)
    return { recentPapers2Y: 0, trend: "new" };
  const recent = (yearCounts[String(latestYear)] || 0) + (yearCounts[String(latestYear - 1)] || 0);
  const prior = (yearCounts[String(latestYear - 2)] || 0) + (yearCounts[String(latestYear - 3)] || 0);
  if (totalPapers <= 1 || (prior === 0 && recent > 0))
    return { recentPapers2Y: recent, trend: "new" };
  return { recentPapers2Y: recent, trend: recent > prior ? "rising" : recent < prior ? "declining" : "steady" };
}

export function computeAuthorStats(papers: readonly AuthorPaperInput[], creatorOptions?: PrimaryCreatorOptions): AuthorStatsSummary {
  const conflictingOrcids = new Set<string>();
  const buckets = new Map<string, AuthorBucket>();
  const seenPaperKeys = new Set<string>();
  const exactPaperSpans: number[] = [];
  let scopedPapers = 0;
  let papersWithTimeline = 0;
  let papersWithAuthors = 0;
  let papersMissingYear = 0;
  let papersWithInstitution = 0;
  let papersWithJournal = 0;
  let papersWithVerifiedMetadata = 0;
  let papersWithVerifiedCorresponding = 0;
  let fallbackCyclePapers = 0;
  let missingCyclePapers = 0;
  let totalAuthorLinks = 0;
  let latestLibraryYear: number | null = null;

  for (const paper of papers) {
    const paperKey = String(paper.itemKey || "").trim();
    if (paperKey) {
      if (seenPaperKeys.has(paperKey))
        continue;
      seenPaperKeys.add(paperKey);
    }
    scopedPapers++;
    if (hasPaperTimeline(paper))
      papersWithTimeline++;
    const journalName = String(paper.journal || "").trim();
    const hasJournal = Boolean(journalName && journalName !== "?");
    if (hasJournal)
      papersWithJournal++;
    const yearValue = /^\d{4}$/.test(paper.year) ? paper.year : "";
    if (!yearValue)
      papersMissingYear++;

    const validAuthors = extractDedupedPaperAuthors(paper.creators, paper.itemType, creatorOptions);
    if (!validAuthors.length)
      continue;

    papersWithAuthors++;
    totalAuthorLinks += validAuthors.length;
    const isMultiAuthor = validAuthors.length > 1;
    const fracCredit = 1 / validAuthors.length;
    if (yearValue) {
      const yNum = Number(yearValue);
      if (latestLibraryYear === null || yNum > latestLibraryYear)
        latestLibraryYear = yNum;
    }

    const cycle = resolvePaperExactCycle(paper);
    if (cycle.kind === "exact" && cycle.days !== null)
      exactPaperSpans.push(cycle.days);
    else if (cycle.kind === "fallback")
      fallbackCyclePapers++;
    else
      missingCyclePapers++;

    const verifiedAttr = resolveVerifiedPaperAttribution(validAuthors, paper.researchMetadata);
    if (verifiedAttr) {
      papersWithVerifiedMetadata++;
      if (verifiedAttr.verifiedCorrespondingKeys.size > 0)
        papersWithVerifiedCorresponding++;
      if ([...verifiedAttr.matchedByKey.values()].some(v => v.affiliations.length > 0))
        papersWithInstitution++;
    }

    validAuthors.forEach((author, index) => {
      let bucket = buckets.get(author.key);
      if (!bucket) {
        bucket = createBucket(author.key, author.displayName);
        buckets.set(author.key, bucket);
      }
      bucket.displayName = pickPreferredAuthorDisplayName(bucket.displayName, author.displayName);
      bucket.totalPapers++;
      bucket.fractionalSum += fracCredit;
      bucket.itemKeys.push(paper.itemKey);
      const role: "solo" | "firstMulti" | "last" | "co" = !isMultiAuthor
        ? "solo"
        : index === 0 ? "firstMulti" : index === validAuthors.length - 1 ? "last" : "co";
      if (role === "solo") {
        bucket.soloPaperCount++;
        bucket.firstAuthorCount++;
      }
      else if (role === "firstMulti") {
        bucket.firstMultiAuthorCount++;
        bucket.firstAuthorCount++;
      }
      else if (role === "last") {
        bucket.lastAuthorCount++;
      }
      else {
        bucket.coAuthorCount++;
      }

      const verifiedAuthor = verifiedAttr?.matchedByKey.get(author.key);
      const isVerifiedCorr = Boolean(verifiedAttr?.verifiedCorrespondingKeys.has(author.key));
      if (verifiedAuthor) {
        bucket.verifiedMetadataPaperCount++;
        const orcid = extractValidatedVerifiedOrcid(verifiedAuthor);
        if (orcid && bucket.verifiedOrcid && bucket.verifiedOrcid !== orcid)
          conflictingOrcids.add(author.key);
        bucket.verifiedOrcid ??= orcid;
        for (const aff of verifiedAuthor.affiliations) {
          const affKey = aff.name.toLowerCase();
          if (aff.name && !bucket.affiliations.has(affKey))
            bucket.affiliations.set(affKey, aff.name);
        }
      }
      if (isVerifiedCorr) {
        bucket.verifiedCorrespondingCount++;
        bucket.verifiedCorrespondingItemKeys.push(paper.itemKey);
      }
      if (hasJournal)
        bucket.journals.set(journalName, (bucket.journals.get(journalName) ?? 0) + 1);
      if (yearValue) {
        const yb = bucket.years.get(yearValue) ?? { total: 0, solo: 0, firstMulti: 0, first: 0, last: 0, co: 0, verifiedCorresponding: 0, itemKeys: [] };
        yb.total++;
        yb[role]++;
        if (role === "solo" || role === "firstMulti")
          yb.first++;
        if (isVerifiedCorr)
          yb.verifiedCorresponding++;
        yb.itemKeys.push(paper.itemKey);
        bucket.years.set(yearValue, yb);
      }
      if (cycle.kind === "exact" && cycle.days !== null)
        bucket.spans.push(cycle.days);
      else if (cycle.kind === "fallback")
        bucket.fallbackCycleCount++;
      else
        bucket.missingCycleCount++;

      for (const peer of validAuthors) {
        if (peer.key === author.key)
          continue;
        const existing = bucket.coauthors.get(peer.key);
        if (existing) {
          existing.displayName = pickPreferredAuthorDisplayName(existing.displayName, peer.displayName);
          existing.itemKeys.push(paper.itemKey);
        }
        else {
          bucket.coauthors.set(peer.key, { displayName: peer.displayName, itemKeys: [paper.itemKey] });
        }
      }
    });
  }

  const authors: AuthorStatRow[] = [...buckets.values()].map((b) => {
    const topJournals = [...b.journals.entries()].map(([name, count]) => ({ name, count })).sort((a, c) => c.count - a.count || a.name.localeCompare(c.name));
    const annualBreakdown: AuthorYearBreakdown[] = [...b.years.entries()].sort((a, c) => a[0].localeCompare(c[0])).map(([year, yb]) => ({ year, ...yb }));
    const yearCounts = Object.fromEntries(annualBreakdown.map(y => [y.year, y.total]));
    const numericYears = annualBreakdown.map(y => y.year);
    let peakYear: string | null = null;
    let peakCount = 0;
    for (const row of annualBreakdown) {
      if (row.total > peakCount || (row.total === peakCount && peakYear && row.year > peakYear)) {
        peakYear = row.year;
        peakCount = row.total;
      }
    }
    const { recentPapers2Y, trend } = computeTrend(yearCounts, latestLibraryYear, b.totalPapers);
    const dist = summarizeExactCycles(b.spans);
    const leadPaperCount = b.firstAuthorCount + b.lastAuthorCount;
    const topCoauthors: AuthorCoauthorStat[] = [...b.coauthors.entries()]
      .map(([key, c]) => ({ key, displayName: pickPreferredAuthorDisplayName(c.displayName, buckets.get(key)?.displayName || c.displayName), sharedPapers: c.itemKeys.length, itemKeys: c.itemKeys }))
      .sort((a, c) => c.sharedPapers - a.sharedPapers || a.displayName.localeCompare(c.displayName));

    return {
      key: b.key,
      displayName: b.displayName,
      totalPapers: b.totalPapers,
      fractionalPapers: round2(b.fractionalSum),
      soloPaperCount: b.soloPaperCount,
      firstMultiAuthorCount: b.firstMultiAuthorCount,
      collaborativePaperCount: b.totalPapers - b.soloPaperCount,
      firstAuthorCount: b.firstAuthorCount,
      lastAuthorCount: b.lastAuthorCount,
      coAuthorCount: b.coAuthorCount,
      verifiedCorrespondingCount: b.verifiedCorrespondingCount,
      verifiedCorrespondingItemKeys: b.verifiedCorrespondingItemKeys,
      verifiedMetadataPaperCount: b.verifiedMetadataPaperCount,
      verifiedOrcid: conflictingOrcids.has(b.key) ? null : b.verifiedOrcid,
      affiliations: [...b.affiliations.values()].slice(0, 6),
      leadPaperCount,
      leadRatio: pct1(leadPaperCount, b.totalPapers),
      journalCount: b.journals.size,
      topJournalShare: topJournals.length ? pct1(topJournals[0].count, b.totalPapers) : 0,
      topJournals,
      uniqueCoauthorCount: b.coauthors.size,
      topCoauthors,
      yearCounts,
      annualBreakdown,
      firstYear: numericYears[0] ?? null,
      latestYear: numericYears[numericYears.length - 1] ?? null,
      peakYear,
      peakCount,
      recentPapers2Y,
      trend,
      cycleCount: dist.n,
      fallbackCycleCount: b.fallbackCycleCount,
      missingCycleCount: b.missingCycleCount,
      medianCycleDays: dist.median,
      q1CycleDays: dist.q1,
      q3CycleDays: dist.q3,
      iqrCycleDays: dist.iqr,
      avgCycleDays: dist.avg,
      fastestCycleDays: dist.min,
      slowestCycleDays: dist.max,
      itemKeys: b.itemKeys,
    };
  });

  sortAuthorStats(authors, "total", false);
  const overallDist = summarizeExactCycles(exactPaperSpans);
  return {
    totalAuthors: authors.length,
    totalPapers: papersWithAuthors,
    multiPaperAuthors: authors.filter(a => a.totalPapers >= 2).length,
    avgAuthorsPerPaper: papersWithAuthors ? Math.round((totalAuthorLinks / papersWithAuthors) * 10) / 10 : 0,
    avgLeadRatio: authors.length ? Math.round((authors.reduce((s, a) => s + a.leadRatio, 0) / authors.length) * 10) / 10 : 0,
    risingAuthors: authors.filter(a => a.trend === "rising").length,
    latestLibraryYear,
    topAuthor: authors[0] ?? null,
    coverage: {
      scopedPapers,
      papersWithTimeline,
      papersWithoutTimeline: scopedPapers - papersWithTimeline,
      papersWithAuthors,
      papersMissingAuthors: scopedPapers - papersWithAuthors,
      authorCoveragePct: pct1(papersWithAuthors, scopedPapers),
      papersMissingYear,
      papersWithInstitution,
      papersMissingInstitution: scopedPapers - papersWithInstitution,
      institutionCoveragePct: pct1(papersWithInstitution, scopedPapers),
      papersWithJournal,
      papersMissingJournal: scopedPapers - papersWithJournal,
      journalCoveragePct: pct1(papersWithJournal, scopedPapers),
      papersWithVerifiedMetadata,
      papersWithVerifiedCorresponding,
      papersMissingCorresponding: papersWithAuthors - papersWithVerifiedCorresponding,
      correspondingCoveragePct: pct1(papersWithVerifiedCorresponding, papersWithAuthors),
      exactCyclePapers: overallDist.n,
      fallbackCyclePapers,
      missingCyclePapers,
      exactCycleCoveragePct: pct1(overallDist.n, papersWithAuthors),
      exactCycleMedianDays: overallDist.median,
      exactCycleQ1Days: overallDist.q1,
      exactCycleQ3Days: overallDist.q3,
      exactCycleIqrDays: overallDist.iqr,
    },
    authors,
  };
}

export function sortAuthorStats(rows: AuthorStatRow[], sortKey: AuthorSortKey, asc = false): AuthorStatRow[] {
  const dir = asc ? 1 : -1;
  return rows.sort((a, b) => {
    if (sortKey === "fractional")
      return (a.fractionalPapers - b.fractionalPapers) * dir || b.totalPapers - a.totalPapers || a.displayName.localeCompare(b.displayName);
    if (sortKey === "first")
      return (a.firstAuthorCount - b.firstAuthorCount) * dir || b.totalPapers - a.totalPapers || a.displayName.localeCompare(b.displayName);
    if (sortKey === "last")
      return (a.lastAuthorCount - b.lastAuthorCount) * dir || b.totalPapers - a.totalPapers || a.displayName.localeCompare(b.displayName);
    if (sortKey === "corresponding")
      return (a.verifiedCorrespondingCount - b.verifiedCorrespondingCount) * dir || b.totalPapers - a.totalPapers || a.displayName.localeCompare(b.displayName);
    if (sortKey === "lead")
      return (a.leadRatio - b.leadRatio) * dir || b.leadPaperCount - a.leadPaperCount || a.displayName.localeCompare(b.displayName);
    if (sortKey === "cycle") {
      if (a.medianCycleDays === null && b.medianCycleDays === null)
        return b.totalPapers - a.totalPapers || a.displayName.localeCompare(b.displayName);
      if (a.medianCycleDays === null)
        return 1;
      if (b.medianCycleDays === null)
        return -1;
      return (a.medianCycleDays - b.medianCycleDays) * dir || b.totalPapers - a.totalPapers || a.displayName.localeCompare(b.displayName);
    }
    if (sortKey === "year")
      return ((a.latestYear || "").localeCompare(b.latestYear || "")) * dir || b.totalPapers - a.totalPapers || a.displayName.localeCompare(b.displayName);
    return (a.totalPapers - b.totalPapers) * dir || b.firstAuthorCount - a.firstAuthorCount || a.displayName.localeCompare(b.displayName);
  });
}
