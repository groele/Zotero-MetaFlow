import { describe, expect, it } from "vitest";
import { computeAuthorStats } from "../publication-timeline/author-stats";
import { computeCoauthorStats } from "../publication-timeline/coauthor-stats";
import { buildAuthorStatsCSV, buildAuthorSummaryMarkdown, buildCoauthorStatsCSV, buildCoauthorSummaryMarkdown } from "./author-export";

describe("author-export", () => {
  const papers = [
    {
      itemKey: "P1",
      journal: "Nature, Physics",
      year: "2024",
      span: 80,
      creators: [
        { firstName: "Wei", lastName: "Zhang", creatorType: "author" },
        { name: "=CMD(\"evil\")", creatorType: "author" },
      ],
    },
    {
      itemKey: "P2",
      journal: "Science",
      year: "2025",
      span: 60,
      creators: [
        { firstName: "Wei", lastName: "Zhang", creatorType: "author" },
        { name: "=CMD(\"evil\")", creatorType: "author" },
      ],
    },
  ];

  it("exports author CSV with RFC-4180 escaping and formula injection protection", () => {
    const summary = computeAuthorStats(papers);
    const csv = buildAuthorStatsCSV(summary.authors);
    expect(csv.split("\r\n")[0]).toContain("Author,TotalPapers,FirstAuthor");
    expect(csv).toContain("\"Nature, Physics\"");
    expect(csv).toContain("\"'=CMD(\"\"evil\"\")\"");

    const md = buildAuthorSummaryMarkdown(summary, "All", summary.authors);
    expect(md).toContain("Wei Zhang: 2 papers");
    expect(md).toContain("lead 100%");
  });

  it("exports co-author CSV and Markdown summary cleanly", () => {
    const summary = computeCoauthorStats(papers);
    const csv = buildCoauthorStatsCSV(summary.pairs);
    expect(csv.split("\r\n")[0]).toContain("AuthorA,AuthorB,SharedPapers");
    expect(csv).toContain(",2,2,2,");

    const md = buildCoauthorSummaryMarkdown(summary, "All", summary.pairs);
    expect(md).toContain("Collaboration rate: 100%");
    expect(md).toContain("2 shared papers");
  });

  it("includes exact cycle sample/IQR, fallback exclusion, and attribution coverage in exports", () => {
    const summary = computeAuthorStats([
      { itemKey: "E1", journal: "Nature", year: "2024", span: 40, exactCycleDays: 40, cycleKind: "exact", creators: [{ firstName: "Wei", lastName: "Zhang" }] },
      { itemKey: "E2", journal: "Nature", year: "2025", span: 80, exactCycleDays: 80, cycleKind: "exact", creators: [{ firstName: "Wei", lastName: "Zhang" }] },
      { itemKey: "F1", journal: "Small", year: "2025", span: 200, exactCycleDays: null, cycleKind: "fallback", creators: [{ firstName: "Wei", lastName: "Zhang" }] },
    ]);
    const csv = buildAuthorStatsCSV(summary.authors);
    expect(csv.split("\r\n")[0]).toContain("VerifiedCorresponding");
    expect(csv.split("\r\n")[0]).toContain("ExactCycleSampleN,MedianCycleDays,Q1CycleDays,Q3CycleDays,IQRCycleDays,FallbackCyclesExcluded");
    expect(csv).toContain(",2,60,50,70,20,1,");

    const md = buildAuthorSummaryMarkdown(summary, "All", summary.authors);
    expect(md).toContain("Attribution coverage: verified corresponding 0/3 (0%, unverified: 3)");
    expect(md).toContain("fallback excluded: 1");
    expect(md).toContain("exact median 60d (n=2 IQR 50–70)");
  });
});
