import { describe, expect, it } from "vitest";
import { computeAuthorStats, sortAuthorStats } from "./author-stats";

describe("computeAuthorStats", () => {
  it("aggregates author counts, roles, journals, years, and cycle medians", () => {
    const result = computeAuthorStats([
      {
        itemKey: "P1",
        journal: "Nature Physics",
        year: "2024",
        span: 100,
        creators: [
          { firstName: "Wei", lastName: "Zhang", creatorType: "author" },
          { firstName: "Lin", lastName: "Chen", creatorType: "author" },
          { firstName: "Alice", lastName: "Smith", creatorType: "author" },
          { firstName: "Ignore", lastName: "Editor", creatorType: "editor" },
        ],
      },
      {
        itemKey: "P2",
        journal: "Nature Physics",
        year: "2025",
        span: 60,
        creators: [
          { firstName: "Wei", lastName: "Zhang", creatorType: "author" },
          { firstName: "Bob", lastName: "Lee", creatorType: "author" },
        ],
      },
      {
        itemKey: "P3",
        journal: "PRL",
        year: "2023",
        span: null,
        creators: [
          { firstName: "Alice", lastName: "Smith", creatorType: "author" },
          { firstName: "Zhang", lastName: "Wei", creatorType: "author" },
        ],
      },
    ]);

    expect(result.totalPapers).toBe(3);
    expect(result.totalAuthors).toBe(4);
    expect(result.multiPaperAuthors).toBe(2);
    expect(result.avgAuthorsPerPaper).toBe(2.3);

    const zhang = result.authors.find(a => a.displayName === "Wei Zhang");
    expect(zhang).toBeDefined();
    expect(zhang?.totalPapers).toBe(3);
    expect(zhang?.firstAuthorCount).toBe(2);
    expect(zhang?.lastAuthorCount).toBe(1);
    expect(zhang?.coAuthorCount).toBe(0);
    expect(zhang?.leadPaperCount).toBe(3);
    expect(zhang?.leadRatio).toBe(100);
    expect(zhang?.journalCount).toBe(2);
    expect(zhang?.topJournalShare).toBe(66.7);
    expect(zhang?.topJournals[0]).toEqual({ name: "Nature Physics", count: 2 });
    expect(zhang?.firstYear).toBe("2023");
    expect(zhang?.latestYear).toBe("2025");
    expect(zhang?.peakYear).toBe("2025");
    expect(zhang?.peakCount).toBe(1);
    expect(zhang?.trend).toBe("rising");
    expect(zhang?.cycleCount).toBe(2);
    expect(zhang?.medianCycleDays).toBe(80);
    expect(zhang?.avgCycleDays).toBe(80);
    expect(zhang?.fastestCycleDays).toBe(60);
    expect(zhang?.slowestCycleDays).toBe(100);
    expect(zhang?.itemKeys).toEqual(["P1", "P2", "P3"]);

    const chen = result.authors.find(a => a.displayName === "Lin Chen");
    expect(chen?.coAuthorCount).toBe(1);
    expect(result.authors.find(a => a.displayName.includes("Editor"))).toBeUndefined();
  });

  it("handles single-author papers, diacritics, and duplicate authors within one paper", () => {
    const result = computeAuthorStats([
      {
        itemKey: "S1",
        journal: "Science",
        year: "2024",
        span: 45,
        creators: [
          { firstName: "José", lastName: "García", creatorType: "author" },
          { firstName: "Jose", lastName: "Garcia", creatorType: "author" },
        ],
      },
    ]);

    expect(result.totalAuthors).toBe(1);
    expect(result.authors[0].totalPapers).toBe(1);
    expect(result.authors[0].firstAuthorCount).toBe(1);
    expect(result.authors[0].lastAuthorCount).toBe(0);
    expect(result.authors[0].coAuthorCount).toBe(0);
  });

  it("returns empty summary for empty input and sorts missing cycle days last", () => {
    const empty = computeAuthorStats([]);
    expect(empty).toEqual({
      totalAuthors: 0,
      totalPapers: 0,
      multiPaperAuthors: 0,
      avgAuthorsPerPaper: 0,
      avgLeadRatio: 0,
      risingAuthors: 0,
      latestLibraryYear: null,
      topAuthor: null,
      authors: [],
    });

    const summary = computeAuthorStats([
      { itemKey: "A", journal: "J1", year: "2024", span: 120, creators: [{ name: "Author Slow" }] },
      { itemKey: "B", journal: "J1", year: "2025", span: 30, creators: [{ name: "Author Fast" }] },
      { itemKey: "C", journal: "J1", year: "2022", span: null, creators: [{ name: "Author Unknown" }] },
    ]);

    const sorted = sortAuthorStats([...summary.authors], "cycle", true);
    expect(sorted.map(a => a.displayName)).toEqual(["Author Fast", "Author Slow", "Author Unknown"]);
  });
});
