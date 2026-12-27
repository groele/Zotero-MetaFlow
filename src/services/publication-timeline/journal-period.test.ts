import type { StoredTimelineEntry } from "./store";
import { describe, expect, it } from "vitest";
import { dashboardData } from "./dashboard-data";
import { missingCycleGroups, periodComparison, stageAuditRows } from "./journal-period";
import { stageAnnualTrend, stageSummary } from "./stage-analysis";

function paper(itemKey: string, journalTitle: string, dates: Partial<NonNullable<StoredTimelineEntry["manual"]>>): StoredTimelineEntry {
  return { key: `1:${itemKey}`, itemKey, libraryID: 1, journalTitle, manual: { ...dates, updatedAt: 1 } };
}

function yearGroup(year: number, journal: string, n: number, days: number) {
  return Array.from({ length: n }, (_, i) => paper(`${year}-${journal}-${i}`, journal, {
    received: `${year}-01-01`,
    accepted: `${year}-01-${String(1 + days).padStart(2, "0")}`,
    published: `${year + 1}-01-01`,
  }));
}

describe("journal period evidence", () => {
  it("compares only known peer journals in the very same year and preserves both denominators", () => {
    const entries = [
      ...yearGroup(2024, "A", 10, 10),
      ...yearGroup(2024, "B", 10, 15),
      ...yearGroup(2024, "", 13, 30),
      ...yearGroup(2023, "B", 20, 25),
      paper("incomplete", "A", { received: "2024-02-01" }),
      paper("reverse", "B", { received: "2024-04-01", accepted: "2024-03-10" }),
    ];
    const compared = periodComparison(dashboardData(entries, 1, "a", "2024"))!;
    expect(compared).toMatchObject({ peers: true, delta: -5, focus: { total: 11, median: 10 }, reference: { total: 11, median: 15 } });
    expect(compared.focus.valid).toHaveLength(10);
    expect(compared.reference.valid.every(row => row.journal === "b" && row.year === "2024")).toBe(true);
    expect(periodComparison(dashboardData(entries, 1, "?", "2024"))).toBeNull();
    expect(periodComparison(dashboardData(entries, 1, "a", "2024", true))).toBeNull();
    expect(periodComparison(dashboardData(entries, 1, "a", "2025", true))?.focus.year).toBe("2025");
  });

  it("requires ten usable periods in both consecutive years and never reaches outside the active time filter", () => {
    const groups = [...yearGroup(2023, "A", 10, 10), ...yearGroup(2024, "A", 10, 20)];
    const model = dashboardData(groups, 1);
    expect(periodComparison(model)).toMatchObject({ peers: false, delta: 10 });
    expect(stageAnnualTrend(model.rows, "cycle").points.map(point => point.yoyDelta)).toEqual([null, 10]);
    expect(periodComparison(dashboardData(groups, 1, "", "2024"))).toBeNull();
    expect(periodComparison(dashboardData(groups.slice(1), 1))).toBeNull();
    expect(periodComparison(dashboardData(groups.slice(0, -1), 1))).toBeNull();
    expect(periodComparison(dashboardData([...groups, ...yearGroup(2026, "A", 10, 21)], 1))).toBeNull();
  });

  it("drills using the selected stage, distinguishing missing, invalid and genuine zero-day records", () => {
    const rows = [
      paper("incomplete", "A", { received: "2024-02-01", online: "2024-03-01" }),
      paper("web", "A", { accepted: "2024-02-01", online: "2024-02-01" }),
      paper("blank", "A", {}),
      paper("invalid", "A", { received: "2024-02-01", online: "2024-02-31" }),
      paper("reverse", "A", { received: "2024-03-01", accepted: "2024-02-01" }),
    ];
    const model = dashboardData(rows, 1);
    expect(model.sources).toContainEqual({ key: "unknown", count: 1 });
    expect(model.sources.some(source => source.key === "pdf")).toBe(false);
    const missing = missingCycleGroups(model.rows);
    expect(missing.accepted.map(row => row.entry.itemKey)).toEqual(["incomplete", "invalid"]);
    expect(missing.received.map(row => row.entry.itemKey)).toEqual(["web"]);
    expect(missing.both.map(row => row.entry.itemKey)).toEqual(["blank"]);
    const online = stageAuditRows(model.rows, "toOnline");
    expect(online.map(row => row.span)).toEqual([29, null, null, null, null]);
    expect(online.filter(row => row.invalid)).toHaveLength(2);
    expect(stageAuditRows(model.rows, "web")[1].span).toBe(0);
    expect(stageSummary(model.rows, "toOnline").n).toBe(1);
    expect(model.cycle.n).toBe(0);
    expect(model.revisionRounds.find(group => group.rounds === "unknown")).toMatchObject({ count: 4, cycleN: 0, median: null });
  });

  it("separates impossible acceptance dates from missing ones without excluding verifiable online intervals", () => {
    const model = dashboardData([paper("a", "A", { received: "2024-02-01", accepted: "2024-02-30", online: "2024-03-01" })], 1);
    expect(model).toMatchObject({ invalid: 1, missing: 0 });
    expect(stageAuditRows(model.rows, "cycle")[0]).toMatchObject({ invalid: true, span: null });
    expect(stageAuditRows(model.rows, "toOnline")[0]).toMatchObject({ invalid: false, span: 29 });
    expect(missingCycleGroups(model.rows).accepted).toHaveLength(0);
  });
});
