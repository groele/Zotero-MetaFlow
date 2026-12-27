import type { AuthorStatRow, AuthorStatsSummary } from "../publication-timeline/author-stats";
import type { CoauthorPairStat, CoauthorStatsSummary } from "../publication-timeline/coauthor-stats";

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, "\"\"")}"` : safe;
}

export function csvLine(cells: readonly unknown[]): string {
  return cells.map(csvCell).join(",");
}

export function buildAuthorStatsCSV(authors: readonly AuthorStatRow[]): string {
  const header = [
    "Author",
    "TotalPapers",
    "FirstAuthor",
    "LastAuthor",
    "CoAuthor",
    "VerifiedCorresponding",
    "LeadRatioPct",
    "Trend",
    "JournalCount",
    "TopJournal",
    "TopJournalSharePct",
    "ExactCycleSampleN",
    "MedianCycleDays",
    "Q1CycleDays",
    "Q3CycleDays",
    "IQRCycleDays",
    "FallbackCyclesExcluded",
    "ActiveYears",
    "PeakYear",
    "VerifiedORCID",
    "SoloPapers",
    "FirstMultiAuthor",
    "FractionalPapers",
    "IdentityStatus",
    "OpenAlexAuthorID",
    "PapersWithIdentifier",
    "BylineVariants",
    "IdentityNotes",
  ];
  const lines = [csvLine(header)];
  for (const a of authors) {
    const years = a.firstYear && a.latestYear
      ? (a.firstYear === a.latestYear ? a.firstYear : `${a.firstYear}-${a.latestYear}`)
      : "";
    lines.push(csvLine([
      a.displayName,
      a.totalPapers,
      a.firstAuthorCount,
      a.lastAuthorCount,
      a.coAuthorCount,
      a.verifiedCorrespondingCount,
      a.leadRatio,
      a.trend,
      a.journalCount,
      a.topJournals[0]?.name ?? "",
      a.topJournalShare,
      a.cycleCount,
      a.medianCycleDays ?? "",
      a.q1CycleDays ?? "",
      a.q3CycleDays ?? "",
      a.iqrCycleDays ?? "",
      a.fallbackCycleCount,
      years,
      a.peakYear ?? "",
      a.verifiedOrcid ?? "",
      a.soloPaperCount,
      a.firstMultiAuthorCount,
      a.fractionalPapers,
      a.identityEvidence?.status ?? "",
      a.identityEvidence?.openAlexId ?? "",
      a.identityEvidence?.linkedPapers ?? "",
      a.identityEvidence?.aliases.join(" | ") ?? "",
      a.identityEvidence?.reasons.join(" | ") ?? "",
    ]));
  }
  return lines.join("\r\n");
}

export function buildCoauthorStatsCSV(pairs: readonly CoauthorPairStat[]): string {
  const header = [
    "AuthorA",
    "AuthorB",
    "SharedPapers",
    "FirstLastPapers",
    "JournalCount",
    "TopJournal",
    "MedianCycleDays",
    "DeltaVsBaselineDays",
    "ActiveYears",
    "Repeat",
    "CrossYear",
    "CrossJournal",
    "ExactCycleSampleN",
    "Q1CycleDays",
    "Q3CycleDays",
    "IQRCycleDays",
    "FallbackCyclesExcluded",
    "VerifiedCorrespondingPapers",
  ];
  const lines = [csvLine(header)];
  for (const p of pairs) {
    const years = p.firstYear && p.latestYear
      ? (p.firstYear === p.latestYear ? p.firstYear : `${p.firstYear}-${p.latestYear}`)
      : "";
    lines.push(csvLine([
      p.authorA,
      p.authorB,
      p.sharedPapers,
      p.firstLastPapers,
      p.journalCount,
      p.topJournals[0]?.name ?? "",
      p.medianCycleDays ?? "",
      p.deltaVsBaseline ?? "",
      years,
      p.isRepeat ? "yes" : "no",
      p.isCrossYear ? "yes" : "no",
      p.isCrossJournal ? "yes" : "no",
      p.cycleCount,
      p.q1CycleDays ?? "",
      p.q3CycleDays ?? "",
      p.iqrCycleDays ?? "",
      p.fallbackCycleCount,
      p.verifiedCorrespondingPapers,
    ]));
  }
  return lines.join("\r\n");
}

export function buildAuthorSummaryMarkdown(summary: AuthorStatsSummary, scope: string, rows: readonly AuthorStatRow[], topN = 10): string {
  const cov = summary.coverage;
  const timelinePart = cov.papersWithoutTimeline > 0
    ? ` | With timeline: ${cov.papersWithTimeline}, regular without timeline: ${cov.papersWithoutTimeline}`
    : "";
  const lines = [
    `### ${scope} — Author Publication Summary`,
    `- Authors: ${summary.totalAuthors} | Papers: ${summary.totalPapers}/${cov.scopedPapers} (missing authors: ${cov.papersMissingAuthors}${timelinePart}) | Multi-paper authors: ${summary.multiPaperAuthors} | Avg authors/paper: ${summary.avgAuthorsPerPaper} | Avg lead ratio: ${summary.avgLeadRatio}%`,
    `- Attribution coverage: verified corresponding ${cov.papersWithVerifiedCorresponding}/${cov.papersWithAuthors} (${cov.correspondingCoveragePct}%, unverified: ${cov.papersMissingCorresponding}) | Exact cycles: n=${cov.exactCyclePapers} (fallback excluded: ${cov.fallbackCyclePapers}, missing: ${cov.missingCyclePapers})`,
  ];
  for (const a of rows.slice(0, topN)) {
    const iqr = a.q1CycleDays !== null && a.q3CycleDays !== null ? ` IQR ${a.q1CycleDays}–${a.q3CycleDays}` : "";
    const cycle = a.medianCycleDays !== null ? `, exact median ${a.medianCycleDays}d (n=${a.cycleCount}${iqr})` : "";
    const corr = a.verifiedCorrespondingCount > 0 ? `, verified corr: ${a.verifiedCorrespondingCount}` : "";
    lines.push(`- ${a.displayName}: ${a.totalPapers} papers (frac ${a.fractionalPapers}; Solo/1st/Mid/Last: ${a.soloPaperCount}/${a.firstMultiAuthorCount}/${a.coAuthorCount}/${a.lastAuthorCount}${corr}, lead ${a.leadRatio}%${cycle})`);
  }
  return lines.join("\n");
}

export function buildCoauthorSummaryMarkdown(summary: CoauthorStatsSummary, scope: string, pairs: readonly CoauthorPairStat[], topN = 10): string {
  const lines = [
    `### ${scope} — Co-authorship Summary`,
    `- Collaboration rate: ${summary.collaborationRate}% (${summary.collaborativePapers}/${summary.totalPapers}) | Pairs: ${summary.uniquePairs} | Repeat rate: ${summary.repeatCollabRate}% | Avg/Max team: ${summary.avgTeamSize}/${summary.maxTeamSize}`,
  ];
  if (summary.collabCycleMedian !== null || summary.soloCycleMedian !== null)
    lines.push(`- Exact review cycle median: collaborative ${summary.collabCycleMedian ?? "—"}d (n=${summary.collabCycleCount}) vs solo ${summary.soloCycleMedian ?? "—"}d (n=${summary.soloCycleCount}) · fallback excluded: ${summary.fallbackCycleExcludedCount}`);
  for (const p of pairs.slice(0, topN)) {
    const cycle = p.medianCycleDays !== null ? `, exact median ${p.medianCycleDays}d (n=${p.cycleCount})` : "";
    lines.push(`- ${p.authorA} × ${p.authorB}: ${p.sharedPapers} shared papers (${p.journalCount} journals${cycle})`);
  }
  return lines.join("\n");
}
