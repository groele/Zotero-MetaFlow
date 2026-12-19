import { describe, expect, it } from "vitest";
import { buildTrendLayout, computeNiceScale } from "./trend-layout";

describe("computeNiceScale", () => {
  it("produces crisp integer ticks covering the max value without excessive headroom", () => {
    const scale = computeNiceScale(104, 4);
    expect(scale.ticks).toEqual([120, 90, 60, 30, 0]);
    expect(scale.max).toBe(120);
    expect(scale.step).toBe(30);
  });

  it("handles small values without zero step", () => {
    const scale = computeNiceScale(3, 4);
    expect(scale.step).toBe(1);
    expect(scale.max).toBe(4);
    expect(scale.ticks).toEqual([4, 3, 2, 1, 0]);
  });
});

describe("buildTrendLayout", () => {
  it("collapses multi-year gaps into one compact slot with a dashed connector", () => {
    const layout = buildTrendLayout([
      { name: "2002", median: 104, n: 2, total: 2 },
      { name: "2015", median: 96, n: 1, total: 1 },
      { name: "2016", median: 65.5, n: 2, total: 2 },
      { name: "?", median: null, n: 0, total: 20 },
    ]);

    expect(layout.collapsedYears).toBe(12);
    expect(layout.slots.map(s => s.kind)).toEqual(["year", "gap", "year", "year"]);
    expect(layout.slots[1]).toMatchObject({
      kind: "gap",
      startYear: 2003,
      endYear: 2014,
      count: 12,
    });
    expect(layout.connectors.map(c => c.kind)).toEqual(["dashed", "solid"]);
    expect(layout.connectors[0].gapCount).toBe(12);
    expect(layout.connectors[1].gapCount).toBe(0);
    expect(layout.missingItems).toEqual([{ name: "?", median: null, n: 0, total: 20 }]);
    // Compact width should be dramatically smaller than linear 15 * 76 + 48 = 1188px.
    expect(layout.minWidthPx).toBeLessThan(400);
  });

  it("keeps consecutive years contiguous with no gap slots", () => {
    const layout = buildTrendLayout([
      { name: "2023", median: 80, n: 5, total: 6 },
      { name: "2024", median: 72, n: 8, total: 8 },
      { name: "2025", median: 68, n: 4, total: 5 },
    ]);

    expect(layout.collapsedYears).toBe(0);
    expect(layout.slots.every(s => s.kind === "year")).toBe(true);
    expect(layout.connectors.every(c => c.kind === "solid")).toBe(true);
  });

  it("handles a single missing year cleanly", () => {
    const layout = buildTrendLayout([
      { name: "2020", median: 90, n: 2, total: 2 },
      { name: "2022", median: 70, n: 3, total: 3 },
    ]);

    expect(layout.collapsedYears).toBe(1);
    expect(layout.slots[1]).toMatchObject({
      kind: "gap",
      startYear: 2021,
      endYear: 2021,
      count: 1,
    });
    expect(layout.connectors[0].kind).toBe("dashed");
  });

  it("returns empty slots when fewer than two valid years exist", () => {
    const layout = buildTrendLayout([
      { name: "2024", median: 60, n: 1, total: 1 },
      { name: "2023", median: null, n: 0, total: 2 },
    ]);
    expect(layout.slots).toEqual([]);
    expect(layout.yearSlots).toEqual([]);
    expect(layout.missingItems).toHaveLength(1);
  });

  it("assigns normalized monotonic slot ratios spanning 0..1", () => {
    const layout = buildTrendLayout([
      { name: "2002", median: 104, n: 2, total: 2 },
      { name: "2015", median: 96, n: 1, total: 1 },
      { name: "2016", median: 65.5, n: 2, total: 2 },
    ]);
    expect(layout.slots[0].startRatio).toBeCloseTo(0);
    expect(layout.slots[layout.slots.length - 1].endRatio).toBeCloseTo(1);
    for (let i = 1; i < layout.slots.length; i++) {
      expect(layout.slots[i].startRatio).toBeCloseTo(layout.slots[i - 1].endRatio);
    }
  });
});
