import type { AuthorPaperCreator, AuthorPaperInput } from "./author-stats";
import { normalizeAuthorName } from "../metadata/research-metadata";
import { quantile } from "./stats";

export interface CoauthorPairStat {
  key: string;
  authorA: string;
  authorB: string;
  sharedPapers: number;
  firstLastPapers: number;
  hasFirstAuthor: boolean;
  hasLastAuthor: boolean;
  journalCount: number;
  yearCount: number;
  isRepeat: boolean;
  isCrossYear: boolean;
  isCrossJournal: boolean;
  topJournals: Array<{ name: string; count: number }>;
  firstYear: string | null;
  latestYear: string | null;
  cycleCount: number;
  medianCycleDays: number | null;
  minCycleDays: number | null;
  maxCycleDays: number | null;
  deltaVsBaseline: number | null;
  itemKeys: string[];
}

export interface TeamSizeBucket {
  label: string;
  count: number;
  share: number;
}

export interface CollaborationCluster {
  id: number;
  members: string[];
  memberCount: number;
  paperCount: number;
  itemKeys: string[];
}

export interface CoauthorStatsSummary {
  totalPapers: number;
  collaborativePapers: number;
  soloPapers: number;
  collaborationRate: number;
  avgTeamSize: number;
  maxTeamSize: number;
  uniquePairs: number;
  repeatCollabPairs: number;
  repeatCollabRate: number;
  crossYearPairs: number;
  crossJournalPairs: number;
  baselineCycleMedian: number | null;
  soloCycleMedian: number | null;
  collabCycleMedian: number | null;
  teamSizeBuckets: TeamSizeBucket[];
  clusters: CollaborationCluster[];
  pairs: CoauthorPairStat[];
}

export type CoauthorSortKey = "shared" | "journals" | "cycle" | "year";
const MAX_AUTHORS_FOR_PAIRS = 40;

function formatCreator(creator: AuthorPaperCreator): string {
  const single = String(creator.name || "").trim();
  if (single)
    return single.replace(/\s+/g, " ");
  return [String(creator.firstName || "").trim(), String(creator.lastName || "").trim()]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeKey(creator: AuthorPaperCreator, display: string): string {
  const first = String(creator.firstName || "").trim();
  const last = String(creator.lastName || "").trim();
  if (first && last) {
    const tokens = [first, last].map(normalizeAuthorName).filter(Boolean).sort();
    if (tokens.length === 2)
      return tokens.join("|");
  }
  const normalized = normalizeAuthorName(display);
  return normalized ? normalized.split(" ").filter(Boolean).sort().join("|") : "";
}

function pickName(current: string, candidate: string): string {
  if (!current)
    return candidate;
  const curFull = /\b[a-z]{2,}\b/i.test(current) && !/\b[A-Z]\.?$/.test(current);
  const candFull = /\b[a-z]{2,}\b/i.test(candidate) && !/\b[A-Z]\.?$/.test(candidate);
  if (candFull && !curFull)
    return candidate;
  return candidate.length > current.length && candFull === curFull ? candidate : current;
}

function buildClusters(pairs: readonly CoauthorPairStat[]): CollaborationCluster[] {
  const strongPairs = pairs.filter(p => p.sharedPapers >= 2);
  const source = strongPairs.length ? strongPairs : pairs.slice(0, 60);
  const adj = new Map<string, Set<string>>();
  const pairItems = new Map<string, Set<string>>();
  for (const p of source) {
    if (!adj.has(p.authorA))
      adj.set(p.authorA, new Set());
    if (!adj.has(p.authorB))
      adj.set(p.authorB, new Set());
    adj.get(p.authorA)!.add(p.authorB);
    adj.get(p.authorB)!.add(p.authorA);
    if (!pairItems.has(p.authorA))
      pairItems.set(p.authorA, new Set());
    if (!pairItems.has(p.authorB))
      pairItems.set(p.authorB, new Set());
    for (const k of p.itemKeys) {
      pairItems.get(p.authorA)!.add(k);
      pairItems.get(p.authorB)!.add(k);
    }
  }
  const visited = new Set<string>();
  const clusters: CollaborationCluster[] = [];
  for (const node of adj.keys()) {
    if (visited.has(node))
      continue;
    const queue = [node];
    const members: string[] = [];
    const items = new Set<string>();
    visited.add(node);
    while (queue.length) {
      const cur = queue.shift()!;
      members.push(cur);
      for (const k of pairItems.get(cur) ?? [])
        items.add(k);
      for (const next of adj.get(cur) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    members.sort((a, b) => (pairItems.get(b)?.size ?? 0) - (pairItems.get(a)?.size ?? 0) || a.localeCompare(b));
    clusters.push({ id: clusters.length + 1, members, memberCount: members.length, paperCount: items.size, itemKeys: [...items] });
  }
  return clusters.sort((a, b) => b.paperCount - a.paperCount || b.memberCount - a.memberCount).slice(0, 6);
}

interface PairBucket {
  key: string;
  authorA: string;
  authorB: string;
  sharedPapers: number;
  firstLastPapers: number;
  hasFirstAuthor: boolean;
  hasLastAuthor: boolean;
  journals: Map<string, number>;
  years: Set<string>;
  spans: number[];
  itemKeys: string[];
}

export function computeCoauthorStats(papers: readonly AuthorPaperInput[]): CoauthorStatsSummary {
  const pairMap = new Map<string, PairBucket>();
  const sizeCounts = { solo: 0, duo: 0, small: 0, medium: 0, large: 0 };
  const allSpans: number[] = [];
  const soloSpans: number[] = [];
  const collabSpans: number[] = [];
  let totalPapers = 0;
  let collaborativePapers = 0;
  let totalTeamMembers = 0;
  let maxTeamSize = 0;

  for (const paper of papers) {
    const uniqueAuthors: Array<{ key: string; name: string }> = [];
    const seen = new Set<string>();
    for (const creator of paper.creators || []) {
      if (creator.creatorType && creator.creatorType !== "author")
        continue;
      const name = formatCreator(creator);
      if (!name)
        continue;
      const key = normalizeKey(creator, name);
      if (!key || seen.has(key))
        continue;
      seen.add(key);
      uniqueAuthors.push({ key, name });
    }
    if (!uniqueAuthors.length)
      continue;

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

    const validSpan = paper.span !== null && Number.isFinite(paper.span) && paper.span >= 0 ? paper.span : null;
    if (validSpan !== null) {
      allSpans.push(validSpan);
      if (size === 1)
        soloSpans.push(validSpan);
      else
        collabSpans.push(validSpan);
    }
    if (size < 2)
      continue;
    collaborativePapers++;

    const pairSlice = uniqueAuthors.slice(0, MAX_AUTHORS_FOR_PAIRS);
    const journalName = String(paper.journal || "").trim();
    const yearValue = /^\d{4}$/.test(paper.year) ? paper.year : "";

    for (let i = 0; i < pairSlice.length; i++) {
      for (let j = i + 1; j < pairSlice.length; j++) {
        const left = pairSlice[i].key <= pairSlice[j].key ? pairSlice[i] : pairSlice[j];
        const right = pairSlice[i].key <= pairSlice[j].key ? pairSlice[j] : pairSlice[i];
        const pairKey = `${left.key}::${right.key}`;
        let bucket = pairMap.get(pairKey);
        if (!bucket) {
          bucket = { key: pairKey, authorA: left.name, authorB: right.name, sharedPapers: 0, firstLastPapers: 0, hasFirstAuthor: false, hasLastAuthor: false, journals: new Map(), years: new Set(), spans: [], itemKeys: [] };
          pairMap.set(pairKey, bucket);
        }
        if (i === 0 && j === uniqueAuthors.length - 1)
          bucket.firstLastPapers++;
        if (i === 0)
          bucket.hasFirstAuthor = true;
        if (j === uniqueAuthors.length - 1)
          bucket.hasLastAuthor = true;
        bucket.authorA = pickName(bucket.authorA, left.name);
        bucket.authorB = pickName(bucket.authorB, right.name);
        bucket.sharedPapers++;
        bucket.itemKeys.push(paper.itemKey);
        if (journalName && journalName !== "?")
          bucket.journals.set(journalName, (bucket.journals.get(journalName) ?? 0) + 1);
        if (yearValue)
          bucket.years.add(yearValue);
        if (validSpan !== null)
          bucket.spans.push(validSpan);
      }
    }
  }

  allSpans.sort((a, b) => a - b);
  soloSpans.sort((a, b) => a - b);
  collabSpans.sort((a, b) => a - b);
  const baselineCycleMedian = allSpans.length ? quantile(allSpans, 0.5) : null;
  const soloCycleMedian = soloSpans.length ? quantile(soloSpans, 0.5) : null;
  const collabCycleMedian = collabSpans.length ? quantile(collabSpans, 0.5) : null;
  const pct = (count: number) => totalPapers ? Math.round((count / totalPapers) * 1000) / 10 : 0;
  const teamSizeBuckets: TeamSizeBucket[] = [
    { label: "1", count: sizeCounts.solo, share: pct(sizeCounts.solo) },
    { label: "2", count: sizeCounts.duo, share: pct(sizeCounts.duo) },
    { label: "3–5", count: sizeCounts.small, share: pct(sizeCounts.small) },
    { label: "6–10", count: sizeCounts.medium, share: pct(sizeCounts.medium) },
    { label: "11+", count: sizeCounts.large, share: pct(sizeCounts.large) },
  ];

  const pairs: CoauthorPairStat[] = [...pairMap.values()].map((bucket) => {
    const topJournals = [...bucket.journals.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const years = [...bucket.years].sort();
    const sortedSpans = [...bucket.spans].sort((a, b) => a - b);
    const medianCycleDays = sortedSpans.length ? quantile(sortedSpans, 0.5) : null;
    return {
      key: bucket.key,
      authorA: bucket.authorA,
      authorB: bucket.authorB,
      sharedPapers: bucket.sharedPapers,
      firstLastPapers: bucket.firstLastPapers,
      hasFirstAuthor: bucket.hasFirstAuthor,
      hasLastAuthor: bucket.hasLastAuthor,
      journalCount: bucket.journals.size,
      yearCount: years.length,
      isRepeat: bucket.sharedPapers >= 2,
      isCrossYear: years.length >= 2,
      isCrossJournal: bucket.journals.size >= 2,
      topJournals,
      firstYear: years[0] ?? null,
      latestYear: years[years.length - 1] ?? null,
      cycleCount: sortedSpans.length,
      medianCycleDays,
      minCycleDays: sortedSpans.length ? sortedSpans[0] : null,
      maxCycleDays: sortedSpans.length ? sortedSpans[sortedSpans.length - 1] : null,
      deltaVsBaseline: medianCycleDays !== null && baselineCycleMedian !== null ? Math.round(medianCycleDays - baselineCycleMedian) : null,
      itemKeys: bucket.itemKeys,
    };
  });

  sortCoauthorPairs(pairs, "shared", false);
  const repeatCollabPairs = pairs.filter(p => p.isRepeat).length;

  return {
    totalPapers,
    collaborativePapers,
    soloPapers: sizeCounts.solo,
    collaborationRate: totalPapers ? Math.round((collaborativePapers / totalPapers) * 1000) / 10 : 0,
    avgTeamSize: totalPapers ? Math.round((totalTeamMembers / totalPapers) * 10) / 10 : 0,
    maxTeamSize,
    uniquePairs: pairs.length,
    repeatCollabPairs,
    repeatCollabRate: pairs.length ? Math.round((repeatCollabPairs / pairs.length) * 1000) / 10 : 0,
    crossYearPairs: pairs.filter(p => p.isCrossYear).length,
    crossJournalPairs: pairs.filter(p => p.isCrossJournal).length,
    baselineCycleMedian,
    soloCycleMedian,
    collabCycleMedian,
    teamSizeBuckets,
    clusters: buildClusters(pairs),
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
