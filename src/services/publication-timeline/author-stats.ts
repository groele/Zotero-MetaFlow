import { normalizeAuthorName } from "../metadata/research-metadata";
import { quantile } from "./stats";

export interface AuthorPaperCreator {
  firstName?: string;
  lastName?: string;
  name?: string;
  creatorType?: string;
  fieldMode?: number;
}

export interface AuthorPaperInput {
  itemKey: string;
  journal: string;
  year: string;
  span: number | null;
  creators: readonly AuthorPaperCreator[];
}

export interface AuthorJournalStat {
  name: string;
  count: number;
}

export type AuthorActivityTrend = "rising" | "steady" | "declining" | "new";

export interface AuthorStatRow {
  key: string;
  displayName: string;
  totalPapers: number;
  soloPaperCount: number;
  firstAuthorCount: number;
  lastAuthorCount: number;
  coAuthorCount: number;
  leadPaperCount: number;
  leadRatio: number;
  journalCount: number;
  topJournalShare: number;
  topJournals: AuthorJournalStat[];
  yearCounts: Record<string, number>;
  firstYear: string | null;
  latestYear: string | null;
  peakYear: string | null;
  peakCount: number;
  recentPapers2Y: number;
  trend: AuthorActivityTrend;
  cycleCount: number;
  medianCycleDays: number | null;
  avgCycleDays: number | null;
  fastestCycleDays: number | null;
  slowestCycleDays: number | null;
  itemKeys: string[];
}

export interface AuthorStatsSummary {
  totalAuthors: number;
  totalPapers: number;
  multiPaperAuthors: number;
  avgAuthorsPerPaper: number;
  avgLeadRatio: number;
  risingAuthors: number;
  latestLibraryYear: number | null;
  topAuthor: AuthorStatRow | null;
  authors: AuthorStatRow[];
}

export type AuthorSortKey = "total" | "first" | "last" | "lead" | "cycle" | "year";

function formatCreatorDisplay(creator: AuthorPaperCreator): string {
  const single = String(creator.name || "").trim();
  if (single)
    return single.replace(/\s+/g, " ");
  return [String(creator.firstName || "").trim(), String(creator.lastName || "").trim()]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeDisplayKey(creator: AuthorPaperCreator, displayName: string): string {
  const first = String(creator.firstName || "").trim();
  const last = String(creator.lastName || "").trim();
  if (first && last) {
    const tokens = [first, last].map(normalizeAuthorName).filter(Boolean).sort();
    if (tokens.length === 2)
      return tokens.join("|");
  }
  const normalized = normalizeAuthorName(displayName);
  return normalized ? normalized.split(" ").filter(Boolean).sort().join("|") : "";
}

function pickBetterDisplayName(current: string, candidate: string): string {
  if (!current)
    return candidate;
  const currentHasFull = /\b[a-z]{2,}\b/i.test(current) && !/\b[A-Z]\.?$/.test(current);
  const candidateHasFull = /\b[a-z]{2,}\b/i.test(candidate) && !/\b[A-Z]\.?$/.test(candidate);
  if (candidateHasFull && !currentHasFull)
    return candidate;
  return candidate.length > current.length && candidateHasFull === currentHasFull ? candidate : current;
}

function computeTrend(yearCounts: Record<string, number>, latestLibraryYear: number | null, totalPapers: number): { recentPapers2Y: number; trend: AuthorActivityTrend } {
  if (latestLibraryYear === null)
    return { recentPapers2Y: 0, trend: "new" };
  const recent = (yearCounts[String(latestLibraryYear)] || 0) + (yearCounts[String(latestLibraryYear - 1)] || 0);
  const prior = (yearCounts[String(latestLibraryYear - 2)] || 0) + (yearCounts[String(latestLibraryYear - 3)] || 0);
  if (totalPapers <= 1 || (prior === 0 && recent > 0))
    return { recentPapers2Y: recent, trend: "new" };
  if (recent > prior)
    return { recentPapers2Y: recent, trend: "rising" };
  if (recent < prior)
    return { recentPapers2Y: recent, trend: "declining" };
  return { recentPapers2Y: recent, trend: "steady" };
}

interface AuthorBucket {
  key: string;
  displayName: string;
  totalPapers: number;
  soloPaperCount: number;
  firstAuthorCount: number;
  lastAuthorCount: number;
  coAuthorCount: number;
  journals: Map<string, number>;
  years: Map<string, number>;
  spans: number[];
  itemKeys: string[];
}

export function computeAuthorStats(papers: readonly AuthorPaperInput[]): AuthorStatsSummary {
  const buckets = new Map<string, AuthorBucket>();
  let papersWithAuthors = 0;
  let totalAuthorLinks = 0;
  let latestLibraryYear: number | null = null;

  for (const paper of papers) {
    const validAuthors: Array<{ key: string; displayName: string }> = [];
    const seenInPaper = new Set<string>();
    for (const creator of paper.creators || []) {
      if (creator.creatorType && creator.creatorType !== "author")
        continue;
      const displayName = formatCreatorDisplay(creator);
      if (!displayName)
        continue;
      const key = normalizeDisplayKey(creator, displayName);
      if (!key || seenInPaper.has(key))
        continue;
      seenInPaper.add(key);
      validAuthors.push({ key, displayName });
    }
    if (!validAuthors.length)
      continue;

    papersWithAuthors++;
    totalAuthorLinks += validAuthors.length;
    const isMultiAuthor = validAuthors.length > 1;
    const journalName = String(paper.journal || "").trim();
    const yearValue = /^\d{4}$/.test(paper.year) ? paper.year : "";
    if (yearValue) {
      const yNum = Number(yearValue);
      if (latestLibraryYear === null || yNum > latestLibraryYear)
        latestLibraryYear = yNum;
    }
    const validSpan = paper.span !== null && Number.isFinite(paper.span) && paper.span >= 0 ? paper.span : null;

    validAuthors.forEach((author, index) => {
      let bucket = buckets.get(author.key);
      if (!bucket) {
        bucket = {
          key: author.key,
          displayName: author.displayName,
          totalPapers: 0,
          soloPaperCount: 0,
          firstAuthorCount: 0,
          lastAuthorCount: 0,
          coAuthorCount: 0,
          journals: new Map(),
          years: new Map(),
          spans: [],
          itemKeys: [],
        };
        buckets.set(author.key, bucket);
      }

      bucket.displayName = pickBetterDisplayName(bucket.displayName, author.displayName);
      bucket.totalPapers++;
      bucket.itemKeys.push(paper.itemKey);
      if (!isMultiAuthor)
        bucket.soloPaperCount++;
      if (index === 0)
        bucket.firstAuthorCount++;
      else if (isMultiAuthor && index === validAuthors.length - 1)
        bucket.lastAuthorCount++;
      else
        bucket.coAuthorCount++;

      if (journalName && journalName !== "?")
        bucket.journals.set(journalName, (bucket.journals.get(journalName) ?? 0) + 1);
      if (yearValue)
        bucket.years.set(yearValue, (bucket.years.get(yearValue) ?? 0) + 1);
      if (validSpan !== null)
        bucket.spans.push(validSpan);
    });
  }

  const authors: AuthorStatRow[] = [...buckets.values()].map((bucket) => {
    const topJournals = [...bucket.journals.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const yearCounts = Object.fromEntries([...bucket.years.entries()].sort((a, b) => a[0].localeCompare(b[0])));
    const numericYears = Object.keys(yearCounts).sort();
    let peakYear: string | null = null;
    let peakCount = 0;
    for (const [y, c] of Object.entries(yearCounts)) {
      if (c > peakCount || (c === peakCount && peakYear && y > peakYear)) {
        peakYear = y;
        peakCount = c;
      }
    }
    const { recentPapers2Y, trend } = computeTrend(yearCounts, latestLibraryYear, bucket.totalPapers);
    const sortedSpans = [...bucket.spans].sort((a, b) => a - b);
    const cycleCount = sortedSpans.length;
    const leadPaperCount = bucket.firstAuthorCount + bucket.lastAuthorCount;
    const leadRatio = bucket.totalPapers ? Math.round((leadPaperCount / bucket.totalPapers) * 1000) / 10 : 0;
    const topJournalShare = topJournals.length && bucket.totalPapers ? Math.round((topJournals[0].count / bucket.totalPapers) * 1000) / 10 : 0;

    return {
      key: bucket.key,
      displayName: bucket.displayName,
      totalPapers: bucket.totalPapers,
      soloPaperCount: bucket.soloPaperCount,
      firstAuthorCount: bucket.firstAuthorCount,
      lastAuthorCount: bucket.lastAuthorCount,
      coAuthorCount: bucket.coAuthorCount,
      leadPaperCount,
      leadRatio,
      journalCount: bucket.journals.size,
      topJournalShare,
      topJournals,
      yearCounts,
      firstYear: numericYears[0] ?? null,
      latestYear: numericYears[numericYears.length - 1] ?? null,
      peakYear,
      peakCount,
      recentPapers2Y,
      trend,
      cycleCount,
      medianCycleDays: cycleCount ? quantile(sortedSpans, 0.5) : null,
      avgCycleDays: cycleCount ? Math.round((sortedSpans.reduce((sum, v) => sum + v, 0) / cycleCount) * 10) / 10 : null,
      fastestCycleDays: cycleCount ? sortedSpans[0] : null,
      slowestCycleDays: cycleCount ? sortedSpans[cycleCount - 1] : null,
      itemKeys: bucket.itemKeys,
    };
  });

  sortAuthorStats(authors, "total", false);

  return {
    totalAuthors: authors.length,
    totalPapers: papersWithAuthors,
    multiPaperAuthors: authors.filter(a => a.totalPapers >= 2).length,
    avgAuthorsPerPaper: papersWithAuthors ? Math.round((totalAuthorLinks / papersWithAuthors) * 10) / 10 : 0,
    avgLeadRatio: authors.length ? Math.round((authors.reduce((s, a) => s + a.leadRatio, 0) / authors.length) * 10) / 10 : 0,
    risingAuthors: authors.filter(a => a.trend === "rising").length,
    latestLibraryYear,
    topAuthor: authors[0] ?? null,
    authors,
  };
}

export function sortAuthorStats(rows: AuthorStatRow[], sortKey: AuthorSortKey, asc = false): AuthorStatRow[] {
  const dir = asc ? 1 : -1;
  return rows.sort((a, b) => {
    if (sortKey === "first")
      return (a.firstAuthorCount - b.firstAuthorCount) * dir || b.totalPapers - a.totalPapers || a.displayName.localeCompare(b.displayName);
    if (sortKey === "last")
      return (a.lastAuthorCount - b.lastAuthorCount) * dir || b.totalPapers - a.totalPapers || a.displayName.localeCompare(b.displayName);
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
