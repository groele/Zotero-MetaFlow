import type { PrimaryCreatorOptions } from "../authors/primary-creators";
import type {
  AuthorPaperInput,
  CoauthorPairStat,
  CoauthorSortKey,
  CoauthorStatsSummary,
  CollaborationCluster,
  TeamSizeBucket,
} from "./author-stats-types";
import { prepareAuthorIdentities } from "../authors/analysis-identities";
import {
  pickPreferredAuthorDisplayName,
  resolvePaperExactCycle,
} from "../authors/author-attribution";
import { hasPaperTimeline, pct1, summarizeExactCycles } from "./author-stats-types";

export type {
  CoauthorPairStat,
  CoauthorSortKey,
  CoauthorStatsSummary,
  CollaborationCluster,
  TeamSizeBucket,
} from "./author-stats-types";

const MAX_AUTHORS_FOR_PAIRS = 40;
export const DEFAULT_REPEATED_TEAM_THRESHOLD = 2;

/**
 * Infers repeated collaboration teams strictly from co-author pairs meeting
 * the explainable shared-paper threshold (default >= 2 unique shared papers).
 * Counts unique papers per team, marks every team as inferred only, and sorts
 * members alphabetically to avoid implying unverified team leaders.
 */
function buildClusters(pairs: Iterable<PairBucket>, names: ReadonlyMap<string, string>, minSharedPapers: number): CollaborationCluster[] {
  const incidentEdges = new Map<string, PairBucket[]>();
  for (const pair of pairs) {
    if (pair.sharedPapers < minSharedPapers)
      continue;
    for (const key of [pair.keyA, pair.keyB]) {
      const edges = incidentEdges.get(key) ?? [];
      edges.push(pair);
      incidentEdges.set(key, edges);
    }
  }
  const visited = new Set<string>();
  const clusters: CollaborationCluster[] = [];
  for (const node of incidentEdges.keys()) {
    if (visited.has(node))
      continue;
    const queue = [node];
    const members: string[] = [];
    const seenEdges = new Set<string>();
    const uniqueItems = new Set<string>();
    visited.add(node);
    for (let pos = 0; pos < queue.length; pos++) {
      const cur = queue[pos];
      members.push(names.get(cur)!);
      for (const edge of incidentEdges.get(cur) ?? []) {
        if (!seenEdges.has(edge.key)) {
          seenEdges.add(edge.key);
          for (const k of edge.itemKeys)
            uniqueItems.add(k);
        }
        const next = edge.keyA === cur ? edge.keyB : edge.keyA;
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    members.sort((a, b) => a.localeCompare(b));
    clusters.push({
      id: clusters.length + 1,
      inferred: true,
      minSharedPapers,
      edgeCount: seenEdges.size,
      members,
      memberCount: members.length,
      paperCount: uniqueItems.size,
      itemKeys: [...uniqueItems],
    });
  }
  return clusters
    .sort((a, b) => b.paperCount - a.paperCount || b.edgeCount - a.edgeCount || b.memberCount - a.memberCount)
    .slice(0, 6)
    .map((c, idx) => ({ ...c, id: idx + 1 }));
}

interface PairBucket {
  key: string;
  keyA: string;
  keyB: string;
  sharedPapers: number;
  firstLastPapers: number;
  verifiedCorrespondingPapers: number;
  hasFirstAuthor: boolean;
  hasLastAuthor: boolean;
  journals: Map<string, number>;
  years: Set<string>;
  spans: number[];
  fallbackCycleCount: number;
  missingCycleCount: number;
  itemKeys: string[];
}

export function computeCoauthorStats(
  papers: readonly AuthorPaperInput[],
  options?: { minTeamSharedPapers?: number; creatorOptions?: PrimaryCreatorOptions },
  prepared = prepareAuthorIdentities(papers, options?.creatorOptions),
): CoauthorStatsSummary {
  const clusterThreshold = Math.max(2, options?.minTeamSharedPapers ?? DEFAULT_REPEATED_TEAM_THRESHOLD);
  const names = new Map<string, string>();
  const pairMap = new Map<string, PairBucket>();
  const sizeCounts = { solo: 0, duo: 0, small: 0, medium: 0, large: 0 };
  const allSpans: number[] = [];
  const soloSpans: number[] = [];
  const collabSpans: number[] = [];
  let scopedPapers = 0;
  let papersWithTimeline = 0;
  let totalPapers = 0;
  let collaborativePapers = 0;
  let fallbackCycleExcludedCount = 0;
  let missingCycleCount = 0;
  let totalTeamMembers = 0;
  let maxTeamSize = 0;

  for (const { paper, authors: uniqueAuthors, verifiedAttr } of prepared) {
    scopedPapers++;
    if (hasPaperTimeline(paper))
      papersWithTimeline++;

    if (!uniqueAuthors.length)
      continue;

    // Choose one label per resolved identity across the entire scope, including solo work.
    for (const author of uniqueAuthors)
      names.set(author.key, pickPreferredAuthorDisplayName(names.get(author.key) ?? "", author.displayName));
    totalPapers++;
    const size = uniqueAuthors.length;
    totalTeamMembers += size;
    if (size > maxTeamSize)
      maxTeamSize = size;
    if (size === 1)
      sizeCounts.solo++;
    else if (size === 2)
      sizeCounts.duo++;
    else if (size <= 5)
      sizeCounts.small++;
    else if (size <= 10)
      sizeCounts.medium++;
    else
      sizeCounts.large++;

    const cycle = resolvePaperExactCycle(paper);
    if (cycle.kind === "exact" && cycle.days !== null) {
      allSpans.push(cycle.days);
      if (size === 1)
        soloSpans.push(cycle.days);
      else
        collabSpans.push(cycle.days);
    }
    else if (cycle.kind === "fallback") {
      fallbackCycleExcludedCount++;
    }
    else {
      missingCycleCount++;
    }

    if (size < 2)
      continue;
    collaborativePapers++;

    const pairSlice = uniqueAuthors.slice(0, MAX_AUTHORS_FOR_PAIRS);
    const journalName = String(paper.journal || "").trim();
    const yearValue = /^\d{4}$/.test(paper.year) ? paper.year : "";
    const seenPairsInPaper = new Set<string>();

    for (let i = 0; i < pairSlice.length; i++) {
      for (let j = i + 1; j < pairSlice.length; j++) {
        const left = pairSlice[i].key <= pairSlice[j].key ? pairSlice[i] : pairSlice[j];
        const right = pairSlice[i].key <= pairSlice[j].key ? pairSlice[j] : pairSlice[i];
        const pairKey = `${left.key}::${right.key}`;
        if (seenPairsInPaper.has(pairKey))
          continue;
        seenPairsInPaper.add(pairKey);

        let bucket = pairMap.get(pairKey);
        if (!bucket) {
          bucket = {
            key: pairKey,
            keyA: left.key,
            keyB: right.key,
            sharedPapers: 0,
            firstLastPapers: 0,
            verifiedCorrespondingPapers: 0,
            hasFirstAuthor: false,
            hasLastAuthor: false,
            journals: new Map(),
            years: new Set(),
            spans: [],
            fallbackCycleCount: 0,
            missingCycleCount: 0,
            itemKeys: [],
          };
          pairMap.set(pairKey, bucket);
        }
        if (i === 0 && j === uniqueAuthors.length - 1)
          bucket.firstLastPapers++;
        if (i === 0)
          bucket.hasFirstAuthor = true;
        if (j === uniqueAuthors.length - 1)
          bucket.hasLastAuthor = true;
        if (verifiedAttr && (verifiedAttr.verifiedCorrespondingKeys.has(left.key) || verifiedAttr.verifiedCorrespondingKeys.has(right.key)))
          bucket.verifiedCorrespondingPapers++;
        bucket.sharedPapers++;
        bucket.itemKeys.push(paper.itemKey);
        if (journalName && journalName !== "?")
          bucket.journals.set(journalName, (bucket.journals.get(journalName) ?? 0) + 1);
        if (yearValue)
          bucket.years.add(yearValue);
        if (cycle.kind === "exact" && cycle.days !== null)
          bucket.spans.push(cycle.days);
        else if (cycle.kind === "fallback")
          bucket.fallbackCycleCount++;
        else
          bucket.missingCycleCount++;
      }
    }
  }

  const baseDist = summarizeExactCycles(allSpans);
  const soloDist = summarizeExactCycles(soloSpans);
  const collabDist = summarizeExactCycles(collabSpans);
  const teamSizeBuckets: TeamSizeBucket[] = [
    { label: "1", count: sizeCounts.solo, share: pct1(sizeCounts.solo, totalPapers) },
    { label: "2", count: sizeCounts.duo, share: pct1(sizeCounts.duo, totalPapers) },
    { label: "3–5", count: sizeCounts.small, share: pct1(sizeCounts.small, totalPapers) },
    { label: "6–10", count: sizeCounts.medium, share: pct1(sizeCounts.medium, totalPapers) },
    { label: "11+", count: sizeCounts.large, share: pct1(sizeCounts.large, totalPapers) },
  ];

  const pairs: CoauthorPairStat[] = [...pairMap.values()].map((bucket) => {
    const topJournals = [...bucket.journals.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const years = [...bucket.years].sort();
    const dist = summarizeExactCycles(bucket.spans);
    return {
      key: bucket.key,
      authorA: names.get(bucket.keyA)!,
      authorB: names.get(bucket.keyB)!,
      sharedPapers: bucket.sharedPapers,
      firstLastPapers: bucket.firstLastPapers,
      verifiedCorrespondingPapers: bucket.verifiedCorrespondingPapers,
      hasFirstAuthor: bucket.hasFirstAuthor,
      hasLastAuthor: bucket.hasLastAuthor,
      journalCount: bucket.journals.size,
      yearCount: years.length,
      isRepeat: bucket.sharedPapers >= clusterThreshold,
      isCrossYear: years.length >= 2,
      isCrossJournal: bucket.journals.size >= 2,
      topJournals,
      firstYear: years[0] ?? null,
      latestYear: years[years.length - 1] ?? null,
      cycleCount: dist.n,
      fallbackCycleCount: bucket.fallbackCycleCount,
      missingCycleCount: bucket.missingCycleCount,
      medianCycleDays: dist.median,
      q1CycleDays: dist.q1,
      q3CycleDays: dist.q3,
      iqrCycleDays: dist.iqr,
      minCycleDays: dist.min,
      maxCycleDays: dist.max,
      deltaVsBaseline: dist.median !== null && baseDist.median !== null ? Math.round(dist.median - baseDist.median) : null,
      itemKeys: bucket.itemKeys,
    };
  });

  sortCoauthorPairs(pairs, "shared", false);
  const repeatCollabPairs = pairs.filter(p => p.isRepeat).length;

  return {
    scopedPapers,
    papersWithTimeline,
    papersWithoutTimeline: scopedPapers - papersWithTimeline,
    totalPapers,
    papersMissingAuthors: scopedPapers - totalPapers,
    collaborativePapers,
    soloPapers: sizeCounts.solo,
    collaborationRate: pct1(collaborativePapers, totalPapers),
    avgTeamSize: totalPapers ? Math.round((totalTeamMembers / totalPapers) * 10) / 10 : 0,
    maxTeamSize,
    uniquePairs: pairs.length,
    repeatCollabPairs,
    repeatCollabRate: pct1(repeatCollabPairs, pairs.length),
    crossYearPairs: pairs.filter(p => p.isCrossYear).length,
    crossJournalPairs: pairs.filter(p => p.isCrossJournal).length,
    verifiedCorrespondingPairs: pairs.filter(p => p.verifiedCorrespondingPapers > 0).length,
    clusterThreshold,
    exactCycleCount: baseDist.n,
    fallbackCycleExcludedCount,
    missingCycleCount,
    baselineCycleMedian: baseDist.median,
    baselineCycleQ1: baseDist.q1,
    baselineCycleQ3: baseDist.q3,
    baselineCycleIqr: baseDist.iqr,
    soloCycleCount: soloDist.n,
    soloCycleMedian: soloDist.median,
    collabCycleCount: collabDist.n,
    collabCycleMedian: collabDist.median,
    teamSizeBuckets,
    clusters: buildClusters(pairMap.values(), names, clusterThreshold),
    pairs,
  };
}

export function sortCoauthorPairs(rows: CoauthorPairStat[], sortKey: CoauthorSortKey, asc = false): CoauthorPairStat[] {
  const dir = asc ? 1 : -1;
  return rows.sort((a, b) => {
    if (sortKey === "journals")
      return (a.journalCount - b.journalCount) * dir || b.sharedPapers - a.sharedPapers || a.authorA.localeCompare(b.authorA);
    if (sortKey === "cycle") {
      if (a.medianCycleDays === null && b.medianCycleDays === null)
        return b.sharedPapers - a.sharedPapers;
      if (a.medianCycleDays === null)
        return 1;
      if (b.medianCycleDays === null)
        return -1;
      return (a.medianCycleDays - b.medianCycleDays) * dir || b.sharedPapers - a.sharedPapers;
    }
    if (sortKey === "year")
      return ((a.latestYear || "").localeCompare(b.latestYear || "")) * dir || b.sharedPapers - a.sharedPapers;
    return (a.sharedPapers - b.sharedPapers) * dir || b.journalCount - a.journalCount || a.authorA.localeCompare(b.authorA);
  });
}
