import type { StoredTimelineEntry } from "./store";
import { describe, expect, it } from "vitest";
import { computeForecast, createDashboardQuery, dashboardData, journalCycleSummary, summarize } from "./dashboard-data";
import { stageSummary } from "./stage-analysis";
import { buildTimelineAuditCSV } from "./stats";

function fixture(key: string, received: string, accepted: string, journal = "ACS Nano", published = "2025-01-01"): StoredTimelineEntry {
  return {
    libraryID: 1,
    key,
    itemKey: key,
    journalTitle: journal,
    itemType: "journalArticle",
    doi: `10.1234/${key}`,
    manual: { received, accepted, published, updatedAt: 1 },
  };
}

describe("publication statistics tab", () => {
  it("scopes by library and journal, normalizes DOI and prefers the usable duplicate", () => {
    const valid = fixture("a", "2024-01-01", "2024-01-31");
    const data = dashboardData([
      { ...fixture("b", "", ""), doi: "https://doi.org/10.1234/A" },
      valid,
      { ...valid, libraryID: 2 },
      fixture("c", "2024-01-01", "2024-01-01", "ACS  NANO"),
      fixture("d", "", "", "Nature"),
    ], 1, "acs nano", "2025", true);
    expect(data.records).toBe(4);
    expect(data.unique).toBe(3);
    expect(data.cycle).toMatchObject({ n: 2, median: 15, min: 0, max: 30, average: 15, q1: 7.5, q3: 22.5 });
    expect(data.comparison).toHaveLength(2);
    expect(data.overall).toMatchObject({ total: 3, n: 2, median: 15 });
    expect(data.years).toEqual(["2025"]);
    expect(data.distribution[0].count).toBe(2);
  });

  it("keeps missing and inverted dates outside valid counts, even when zero valid samples remain", () => {
    const data = dashboardData([fixture("b", "2024-01-01", "", "ACS Nano", ""), fixture("c", "2024-05-01", "2024-04-01")], 1);
    expect(data.missing).toBe(1);
    expect(data.invalid).toBe(1);
    expect(data.cycle.median).toBeNull();
    expect(summarize([null, -1, 0]).n).toBe(1);
    expect(buildTimelineAuditCSV(data.rows.map(r => r.entry))).toContain("inverted-order");
  });

  it("keeps online and print spans separate when acceptance is missing", () => {
    const onlineAndPrint: StoredTimelineEntry = {
      libraryID: 1,
      key: "wiley-1",
      itemKey: "wiley-1",
      journalTitle: "Small",
      itemType: "journalArticle",
      doi: "10.1002/smll.202404346",
      manual: { received: "2024-05-29", online: "2024-09-05", published: "2024-12-15", updatedAt: 1 },
    };
    const data = dashboardData([onlineAndPrint], 1, "small");
    expect(data.cycle).toMatchObject({ n: 0, median: null });
    expect(data.missing).toBe(1);
    expect(new Map(data.stages).get("toOnline")).toMatchObject({ n: 1, median: 99 });
    expect(new Map(data.stages).get("total")).toMatchObject({ n: 1, median: 200 });
    expect(journalCycleSummary([onlineAndPrint], 1, "Small")).toMatchObject({ n: 0, total: 1, median: null });
  });

  it("reserves acceptance statistics for explicit dates across overview, drill-down, CSV and forecast", () => {
    const records = Array.from({ length: 10 }, (_, i) => ({
      ...fixture(String(i), "", ""),
      manual: { received: "2025-01-01", online: "2025-04-01", updatedAt: 1 },
    }));
    const query = createDashboardQuery(records, 1);
    const data = query();
    expect(query()).toBe(data);
    expect(query("other").rows).toHaveLength(0);
    expect(query("acs nano").cycle.n).toBe(0);
    expect(stageSummary(data.rows, "cycle").n).toBe(0);
    expect(stageSummary(data.rows, "toOnline")).toMatchObject({ n: 10, median: 90 });
    expect(new Map(data.stages).get("total")?.n).toBe(0);
    expect(data.revisionRounds.find(r => r.rounds === "unknown")?.count).toBe(10);
    expect(computeForecast(data.cycle, null, null)).toBeNull();
    const [header, first] = buildTimelineAuditCSV(records).split("\n").map(r => r.split(","));
    expect(first[header.indexOf("receivedToOnlineDays")]).toBe("90");
    expect(first[header.indexOf("receivedToPublishedDays")]).toBe("");
    const exact = dashboardData(records.map(r => ({ ...r, manual: { ...r.manual, accepted: "2025-03-02" } })), 1);
    expect(exact.cycle).toMatchObject({ n: 10, median: 60 });
    expect(stageSummary(exact.rows, "cycle")).toMatchObject({ n: 10, median: 60 });
    expect(computeForecast(exact.cycle, { n: 9, median: 30 }, null, new Date(2026, 0, 1))).toMatchObject({ acceptedMedian: "2026-03-02", firstRevision: null });
  });

  it("supports recent multi-year range filters alongside single-year selection", () => {
    const items = [
      fixture("y2026", "2026-01-01", "2026-01-31"),
      fixture("y2025", "2025-01-01", "2025-02-20"),
      fixture("y2023", "2023-01-01", "2023-04-01"),
      fixture("y2020", "2020-01-01", "2020-05-01"),
    ];
    expect(dashboardData(items, 1, "", "recent:1").rows).toHaveLength(1);
    expect(dashboardData(items, 1, "", "recent:2").rows).toHaveLength(2);
    expect(dashboardData(items, 1, "", "recent:5").rows).toHaveLength(3);
    expect(dashboardData(items, 1, "", "2023").rows).toHaveLength(1);
  });

  it("computes revision rounds, source breakdown, and submission forecast", () => {
    const base = fixture("r1", "2024-01-01", "2024-04-01");
    base.manual = { received: "2024-01-01", revisions: ["2024-03-01"], accepted: "2024-04-01", published: "2024-04-15", updatedAt: 1 };
    const data = dashboardData([base, fixture("r0", "2024-01-01", "2024-02-01")], 1);
    expect(data.revisionRounds.find(r => r.rounds === "unknown")?.count).toBe(1);
    expect(data.revisionRounds.find(r => r.rounds === "1")?.count).toBe(1);
    expect(data.sources).toEqual([{ key: "manual", count: 2 }]);
    expect(computeForecast(data.cycle, null, null)).toBeNull();
    const fc = computeForecast({ ...data.cycle, n: 10 }, { n: 10, median: 60 }, { n: 1, median: 105 }, new Date(2026, 0, 1));
    expect(fc?.published).toBeNull();
    expect(fc?.firstRevision).toBe("2026-03-02");
    expect(fc?.acceptedMedian).toBe("2026-03-03");
  });
});

it("counts received dates without acceptance and keeps Sunday last in UTC", () => {
  const { calendar } = dashboardData([
    fixture("a", "2024-02-29", ""),
    fixture("b", "2024-03-03", "2024-04-10"),
    fixture("c", "", "2024-03-01"),
    fixture("d", "2024-02-30", ""),
  ], 1);
  expect(calendar.weekdays).toEqual([0, 0, 0, 1, 0, 0, 1]);
  expect(calendar.months.slice(1, 3)).toEqual([1, 1]);
  expect(calendar.omitted).toBe(2);
});
