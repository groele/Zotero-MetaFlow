import type { StoredTimelineEntry } from "./store";
import { describe, expect, it } from "vitest";
import { dashboardData } from "./dashboard-data";
import {
  buildStageExportRows,
  stageAnnualTrend,
  stageCsv,
  stageGroups,
  stageJournalTrends,
  stageKeys,
  stageSummary,
} from "./stage-analysis";

function manualPaper(
  itemKey: string,
  journalTitle: string,
  dates: { received?: string; revisions?: string[]; accepted?: string; online?: string; published?: string },
): StoredTimelineEntry {
  return {
    itemKey,
    journalTitle,
    libraryID: 1,
    key: `1:${itemKey}`,
    itemType: "journalArticle",
    manual: { updatedAt: 1, ...dates },
  };
}

describe("publication stage analysis", () => {
  const baseEntries: StoredTimelineEntry[] = [
    manualPaper("a", "Journal J", { received: "2024-01-01", accepted: "2024-01-01", online: "2024-02-01", published: "2024-03-01" }),
    manualPaper("b", "Journal J", { received: "2024-01-01", revisions: ["2024-01-11", "2024-01-16"], accepted: "2024-01-21", online: "2024-02-01", published: "2024-03-01" }),
    manualPaper("c", "Journal K", { received: "", accepted: "2024-01-02", online: "2024-02-01" }),
    manualPaper("d", "Journal K", { received: "2024-01-01", accepted: "2023-12-22", online: "2024-02-01" }),
  ];

  it("accounts for valid, missing, and excluded records per stage and retains zero-day intervals", () => {
    const data = dashboardData(baseEntries, 1);
    const cycle = stageSummary(data.rows, "cycle");
    expect(cycle).toMatchObject({
      count: 4,
      n: 2,
      median: 10,
      p50: 10,
      q1: 5,
      p25: 5,
      q3: 15,
      p75: 15,
      iqr: 10,
      average: 10,
      coverage: 50,
      smallSample: true,
    });
    expect(cycle.excluded).toHaveLength(1);
    expect(cycle.missing).toHaveLength(1);
    expect(cycle.anomalies.inverted).toBe(1);

    for (const stage of stageKeys) {
      const s = stageSummary(data.rows, stage);
      expect(s.valid.length + s.missing.length + s.excluded.length).toBe(s.count);
      expect(s.excluded).toHaveLength(1);
    }
    expect(stageSummary(data.rows, "first")).toMatchObject({ n: 1, p50: 10 });
    expect(stageSummary(data.rows, "last")).toMatchObject({ n: 1, p50: 5 });
    expect(stageSummary(data.rows, "web")).toMatchObject({ n: 3 });
    expect(stageSummary(data.rows, "print")).toMatchObject({ n: 2, missing: expect.any(Array) });
    expect(stageSummary(data.rows, "total")).toMatchObject({ n: 2, p50: 60 });
  });

  it("never fabricates missing acceptance or publication dates from online dates or invalid calendar dates", () => {
    const entries: StoredTimelineEntry[] = [
      // Has received + online, but NO accepted and NO published -> must be missing for cycle & total
      manualPaper("no-acc", "Small", { received: "2024-05-01", online: "2024-06-01" }),
      // Impossible calendar date 2024-02-30 -> must be excluded (invalidDate), never rolled to March
      manualPaper("bad-cal", "Small", { received: "2024-02-30", accepted: "2024-03-10" }),
      // Partial date YYYY-MM -> must be excluded, never invented as day 01
      manualPaper("partial", "Small", { received: "2024-05", accepted: "2024-06-10" }),
      // DOI mismatch auto record -> excluded across all stages
      {
        itemKey: "doi-bad",
        journalTitle: "Small",
        libraryID: 1,
        key: "1:doi-bad",
        itemType: "journalArticle",
        auto: {
          libraryID: 1,
          itemKey: "doi-bad",
          parserVersion: "2.3.0",
          status: "doi-mismatch",
          extractedAt: 1,
          revisions: [],
          issues: ["doi-mismatch"],
        },
      },
    ];
    const data = dashboardData(entries, 1);
    const cycle = stageSummary(data.rows, "cycle");
    expect(cycle.n).toBe(0);
    expect(cycle.p50).toBeNull();
    expect(cycle.missing.map(r => r.entry.itemKey)).toEqual(["no-acc"]);
    expect(cycle.excluded.map(r => r.entry.itemKey).sort()).toEqual(["bad-cal", "doi-bad", "partial"]);
    expect(data).toMatchObject({ invalid: cycle.excluded.length, missing: cycle.missing.length });
    expect(cycle.anomalies).toEqual({ inverted: 0, doiMismatch: 1, needsReview: 0, invalidDate: 2 });

    const total = stageSummary(data.rows, "total");
    expect(total.n).toBe(0);
    expect(total.missing.map(r => r.entry.itemKey)).toEqual(["no-acc"]);
    expect(stageSummary([], "cycle")).toMatchObject({ count: 0, n: 0, coverage: null, p50: null, smallSample: false });
  });

  it("groups overview and multi-journal compare scopes, keeping unknown years and journals ordered last", () => {
    const data = dashboardData([
      ...baseEntries,
      manualPaper("e", "Journal K", { received: "2025-01-01", accepted: "2025-01-11" }),
      manualPaper("u", "", { received: "", accepted: "2024-04-01" }),
    ], 1);
    const pickedAnnual = stageGroups(data.period, true, new Set(["journal k"]), true);
    expect(pickedAnnual.map(g => g.year)).toEqual(["2025", "2024", "?"]);
    expect(stageGroups(data.period, true, new Set(["journal k"]), false)).toHaveLength(1);
    const allJournals = stageGroups(data.period, true, new Set(), false);
    expect(allJournals.at(-1)?.journal).toBe("?");
    expect(stageGroups(data.rows, false, new Set(["journal k"]), false)[0].group).toHaveLength(6);
  });

  it("keeps sparse annual points without implying changes from one paper and retains multi-journal series", () => {
    const entries: StoredTimelineEntry[] = [
      manualPaper("y22", "Nature", { received: "2022-01-01", accepted: "2022-01-31" }),
      manualPaper("y23", "Nature", { received: "2023-01-01", accepted: "2023-02-10" }),
      // Gap in 2024 -> 2025 must NOT compute YoY delta from 2023
      manualPaper("y25", "Nature", { received: "2025-01-01", accepted: "2025-01-21" }),
      manualPaper("y23b", "Science", { received: "2023-01-01", accepted: "2023-03-02" }),
      manualPaper("y25b", "Science", { received: "2025-01-01", accepted: "2025-02-15" }),
      manualPaper("undated", "Nature", { accepted: "2024-06-01" }),
    ];
    const data = dashboardData(entries, 1);
    const trend = stageAnnualTrend(data.rows.filter(r => r.journal === "nature"), "cycle");
    expect(trend.points.map(p => [p.year, p.summary.p50, p.yoyDelta])).toEqual([
      ["2022", 30, null],
      ["2023", 40, null],
      ["2025", 20, null],
    ]);
    expect(trend.undated?.count).toBe(1);
    expect(trend.undated?.missing).toHaveLength(1);

    const multi = stageJournalTrends(data.period, new Set(), "cycle");
    expect(multi.years).toEqual(["2022", "2023", "2025"]);
    expect(multi.series.map(s => s.journal)).toEqual(["nature", "science"]);
  });

  it("builds complete 7-stage export rows and escapes CSV formulas, delimiters, newlines, and nulls", () => {
    const data = dashboardData(baseEntries, 1);
    const groups = stageGroups(data.rows, false, new Set(), false);
    const exported = buildStageExportRows({
      groups,
      journals: data.journals,
      scope: "All journals",
      axis: "Received year",
      period: "All years",
      unknownLabel: "Unknown",
      stageLabel: key => key,
    });
    expect(exported).toHaveLength(stageKeys.length);
    expect(exported[0]).toEqual(["Received year", "All years", "All journals", "All years", "cycle", 4, 2, "50.0%", 1, 1, 5, 10, 15, 10]);
    expect(stageCsv([[" =1", "a,\"b\nc", null, "-2+3"]])).toBe("\"' =1\",\"a,\"\"b c\",\"\",\"'-2+3\"");
  });
});
