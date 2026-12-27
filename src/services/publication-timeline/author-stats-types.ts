import type { CycleSpanKind } from "../authors/author-attribution";
import type { ResearchMetadataExtraction } from "../metadata/research-metadata";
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
  itemType?: string;
  title?: string;
  journal: string;
  year: string;
  span: number | null;
  exactCycleDays?: number | null;
  cycleKind?: CycleSpanKind;
  hasTimeline?: boolean;
  creators: readonly AuthorPaperCreator[];
  researchMetadata?: ResearchMetadataExtraction | null;
}

export interface AuthorJournalStat {
  name: string;
  count: number;
}

export interface AuthorCoauthorStat {
  key: string;
  displayName: string;
  sharedPapers: number;
  itemKeys: string[];
}

export interface AuthorYearBreakdown {
  year: string;
  total: number;
  solo: number;
  firstMulti: number;
  first: number;
  last: number;
  co: number;
  verifiedCorresponding: number;
  itemKeys: string[];
}

export type AuthorActivityTrend = "rising" | "steady" | "declining" | "new";
export type AuthorCreditMode = "full" | "fractional";

export interface AuthorDataCoverage {
  scopedPapers: number;
  papersWithTimeline: number;
  papersWithoutTimeline: number;
  papersWithAuthors: number;
  papersMissingAuthors: number;
  authorCoveragePct: number;
  papersMissingYear: number;
  papersWithInstitution: number;
  papersMissingInstitution: number;
  institutionCoveragePct: number;
  papersWithJournal: number;
  papersMissingJournal: number;
  journalCoveragePct: number;
  papersWithVerifiedMetadata: number;
  papersWithVerifiedCorresponding: number;
  papersMissingCorresponding: number;
  correspondingCoveragePct: number;
  exactCyclePapers: number;
  fallbackCyclePapers: number;
  missingCyclePapers: number;
  exactCycleCoveragePct: number;
  exactCycleMedianDays: number | null;
  exactCycleQ1Days: number | null;
  exactCycleQ3Days: number | null;
  exactCycleIqrDays: number | null;
}

export interface AuthorIdentityEvidence {
  status: "verified" | "name" | "review";
  orcid: string | null;
  openAlexId: string | null;
  aliases: string[];
  reasons: string[];
  linkedPapers: number;
}

export interface AuthorStatRow {
  identityEvidence?: AuthorIdentityEvidence;
  key: string;
  displayName: string;
  totalPapers: number;
  fractionalPapers: number;
  soloPaperCount: number;
  firstMultiAuthorCount: number;
  collaborativePaperCount: number;
  firstAuthorCount: number;
  lastAuthorCount: number;
  coAuthorCount: number;
  verifiedCorrespondingCount: number;
  verifiedCorrespondingItemKeys: string[];
  verifiedMetadataPaperCount: number;
  verifiedOrcid: string | null;
  affiliations: string[];
  leadPaperCount: number;
  leadRatio: number;
  journalCount: number;
  topJournalShare: number;
  topJournals: AuthorJournalStat[];
  uniqueCoauthorCount: number;
  topCoauthors: AuthorCoauthorStat[];
  yearCounts: Record<string, number>;
  annualBreakdown: AuthorYearBreakdown[];
  firstYear: string | null;
  latestYear: string | null;
  peakYear: string | null;
  peakCount: number;
  recentPapers2Y: number;
  trend: AuthorActivityTrend;
  cycleCount: number;
  fallbackCycleCount: number;
  missingCycleCount: number;
  medianCycleDays: number | null;
  q1CycleDays: number | null;
  q3CycleDays: number | null;
  iqrCycleDays: number | null;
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
  coverage: AuthorDataCoverage;
  authors: AuthorStatRow[];
}

export type AuthorSortKey = "total" | "fractional" | "first" | "last" | "corresponding" | "lead" | "cycle" | "year";

export interface InstitutionGroupRow {
  key: string;
  name: string;
  countryCode: string | null;
  ror: string | null;
  totalPapers: number;
  fractionalPapers: number;
  authorCount: number;
  verifiedCorrespondingPapers: number;
  journalCount: number;
  topJournals: AuthorJournalStat[];
  firstYear: string | null;
  latestYear: string | null;
  cycleCount: number;
  fallbackCycleCount: number;
  medianCycleDays: number | null;
  q1CycleDays: number | null;
  q3CycleDays: number | null;
  iqrCycleDays: number | null;
  itemKeys: string[];
}

export interface InstitutionComparisonSummary {
  scopedPapers: number;
  papersWithKnownInstitution: number;
  papersUnknownInstitution: number;
  knownCoveragePct: number;
  unknownItemKeys: string[];
  institutions: InstitutionGroupRow[];
}

export interface JournalGroupRow {
  key: string;
  name: string;
  totalPapers: number;
  authorCount: number;
  avgAuthorsPerPaper: number;
  collaborativePapers: number;
  collaborationRate: number;
  verifiedCorrespondingPapers: number;
  firstYear: string | null;
  latestYear: string | null;
  cycleCount: number;
  fallbackCycleCount: number;
  missingCycleCount: number;
  medianCycleDays: number | null;
  q1CycleDays: number | null;
  q3CycleDays: number | null;
  iqrCycleDays: number | null;
  itemKeys: string[];
}

export interface JournalComparisonSummary {
  scopedPapers: number;
  papersWithKnownJournal: number;
  papersUnknownJournal: number;
  knownCoveragePct: number;
  unknownItemKeys: string[];
  journals: JournalGroupRow[];
}

export interface HeatmapYearTotal {
  year: string;
  uniquePaperCount: number;
  itemKeys: string[];
}

export interface AnnualHeatmapMatrix {
  years: string[];
  yearTotals: HeatmapYearTotal[];
  maxCellCount: number;
  missingYearPaperCount: number;
  missingYearItemKeys: string[];
}

export interface CoauthorPairStat {
  key: string;
  authorA: string;
  authorB: string;
  sharedPapers: number;
  firstLastPapers: number;
  verifiedCorrespondingPapers: number;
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
  fallbackCycleCount: number;
  missingCycleCount: number;
  medianCycleDays: number | null;
  q1CycleDays: number | null;
  q3CycleDays: number | null;
  iqrCycleDays: number | null;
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
  inferred: true;
  minSharedPapers: number;
  edgeCount: number;
  members: string[];
  memberCount: number;
  paperCount: number;
  itemKeys: string[];
}

export interface CoauthorStatsSummary {
  scopedPapers: number;
  papersWithTimeline: number;
  papersWithoutTimeline: number;
  totalPapers: number;
  papersMissingAuthors: number;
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
  verifiedCorrespondingPairs: number;
  clusterThreshold: number;
  exactCycleCount: number;
  fallbackCycleExcludedCount: number;
  missingCycleCount: number;
  baselineCycleMedian: number | null;
  baselineCycleQ1: number | null;
  baselineCycleQ3: number | null;
  baselineCycleIqr: number | null;
  soloCycleCount: number;
  soloCycleMedian: number | null;
  collabCycleCount: number;
  collabCycleMedian: number | null;
  teamSizeBuckets: TeamSizeBucket[];
  clusters: CollaborationCluster[];
  pairs: CoauthorPairStat[];
}

export type CoauthorSortKey = "shared" | "journals" | "cycle" | "year";

export function pct1(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function hasPaperTimeline(paper: Pick<AuthorPaperInput, "hasTimeline" | "cycleKind" | "span" | "exactCycleDays">): boolean {
  if (paper.hasTimeline !== undefined)
    return Boolean(paper.hasTimeline);
  return paper.cycleKind === "exact"
    || paper.cycleKind === "fallback"
    || (paper.span !== null && Number.isFinite(paper.span))
    || (paper.exactCycleDays !== undefined && paper.exactCycleDays !== null && Number.isFinite(paper.exactCycleDays));
}

export function summarizeExactCycles(spans: readonly number[]) {
  const sorted = [...spans].sort((a, b) => a - b);
  const n = sorted.length;
  const median = n ? quantile(sorted, 0.5) : null;
  const q1 = n ? quantile(sorted, 0.25) : null;
  const q3 = n ? quantile(sorted, 0.75) : null;
  const iqr = q1 !== null && q3 !== null ? Math.round((q3 - q1) * 10) / 10 : null;
  const avg = n ? Math.round((sorted.reduce((sum, v) => sum + v, 0) / n) * 10) / 10 : null;
  return { n, median, q1, q3, iqr, avg, min: n ? sorted[0] : null, max: n ? sorted[n - 1] : null };
}
