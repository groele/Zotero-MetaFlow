import type { AuthorStatRow, AuthorStatsSummary } from "../publication-timeline/author-stats";
import type { CoauthorPairStat, CoauthorStatsSummary } from "../publication-timeline/coauthor-stats";

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, "\"\"")}"` : safe;
}

function csvLine(cells: readonly unknown[]): string {
  return cells.map(csvCell).join(",");
}

export function buildAuthorStatsCSV(authors: readonly AuthorStatRow[]): string {
  const header = [
    "Author",
    "TotalPapers",
    "FirstAuthor",
    "LastAuthor",
    "CoAuthor",
    "LeadRatioPct",
    "Trend",
    "JournalCount",
    "TopJournal",
    "TopJournalSharePct",
    "MedianCycleDays",
    "ActiveYears",
    "PeakYear",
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
      a.leadRatio,
      a.trend,
      a.journalCount,
      a.topJournals[0]?.name ?? "",
      a.topJournalShare,
      a.medianCycleDays ?? "",
      years,
      a.peakYear ?? "",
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
    ]));
  }
  return lines.join("\r\n");
}

export function buildAuthorSummaryMarkdown(summary: AuthorStatsSummary, scope: string, rows: readonly AuthorStatRow[], topN = 10): string {
  const lines = [
    `### ${scope} — Author Publication Summary`,
    `- Authors: ${summary.totalAuthors} | Papers: ${summary.totalPapers} | Multi-paper authors: ${summary.multiPaperAuthors} | Avg authors/paper: ${summary.avgAuthorsPerPaper} | Avg lead ratio: ${summary.avgLeadRatio}%`,
  ];
  for (const a of rows.slice(0, topN)) {
    const cycle = a.medianCycleDays !== null ? `, median ${a.medianCycleDays}d` : "";
    lines.push(`- ${a.displayName}: ${a.totalPapers} papers (1st/Last/Co: ${a.firstAuthorCount}/${a.lastAuthorCount}/${a.coAuthorCount}, lead ${a.leadRatio}%${cycle})`);
  }
  return lines.join("\n");
}

export function buildCoauthorSummaryMarkdown(summary: CoauthorStatsSummary, scope: string, pairs: readonly CoauthorPairStat[], topN = 10): string {
  const lines = [
    `### ${scope} — Co-authorship Summary`,
    `- Collaboration rate: ${summary.collaborationRate}% (${summary.collaborativePapers}/${summary.totalPapers}) | Pairs: ${summary.uniquePairs} | Repeat rate: ${summary.repeatCollabRate}% | Avg/Max team: ${summary.avgTeamSize}/${summary.maxTeamSize}`,
  ];
  if (summary.collabCycleMedian !== null || summary.soloCycleMedian !== null)
    lines.push(`- Review cycle median: collaborative ${summary.collabCycleMedian ?? "—"}d vs solo ${summary.soloCycleMedian ?? "—"}d`);
  for (const p of pairs.slice(0, topN)) {
    const cycle = p.medianCycleDays !== null ? `, median ${p.medianCycleDays}d` : "";
    lines.push(`- ${p.authorA} × ${p.authorB}: ${p.sharedPapers} shared papers (${p.journalCount} journals${cycle})`);
  }
  return lines.join("\n");
}
