import { describe, expect, it } from "vitest";
import { computeCoauthorStats, sortCoauthorPairs } from "./coauthor-stats";

describe("computeCoauthorStats", () => {
  it("counts collaborative pairs, team size buckets, journals, and cycle medians", () => {
    const result = computeCoauthorStats([
      {
        itemKey: "P1",
        journal: "Nature",
        year: "2024",
        span: 90,
        creators: [
          { firstName: "Wei", lastName: "Zhang", creatorType: "author" },
          { firstName: "Lin", lastName: "Chen", creatorType: "author" },
          { firstName: "Alice", lastName: "Smith", creatorType: "author" },
        ],
      },
      {
        itemKey: "P2",
        journal: "Science",
        year: "2025",
        span: 50,
        creators: [
          { firstName: "Zhang", lastName: "Wei", creatorType: "author" },
          { firstName: "Lin", lastName: "Chen", creatorType: "author" },
        ],
      },
      {
        itemKey: "P3",
        journal: "PRL",
        year: "2023",
        span: null,
        creators: [
          { firstName: "Solo", lastName: "Writer", creatorType: "author" },
        ],
      },
    ]);

    expect(result.totalPapers).toBe(3);
    expect(result.collaborativePapers).toBe(2);
    expect(result.soloPapers).toBe(1);
    expect(result.collaborationRate).toBe(66.7);
    expect(result.avgTeamSize).toBe(2);
    expect(result.maxTeamSize).toBe(3);
    expect(result.uniquePairs).toBe(3);

    const top = result.pairs[0];
    expect(top.sharedPapers).toBe(2);
    expect(top.firstLastPapers).toBe(1);
    expect(top.hasFirstAuthor).toBe(true);
    expect(top.hasLastAuthor).toBe(true);
    expect(top.isRepeat).toBe(true);
    expect(top.isCrossYear).toBe(true);
    expect(top.isCrossJournal).toBe(true);
    expect(top.journalCount).toBe(2);
    expect(top.minCycleDays).toBe(50);
    expect(top.maxCycleDays).toBe(90);
    expect(top.deltaVsBaseline).toBe(0);
    expect(result.repeatCollabPairs).toBe(1);
    expect(result.crossYearPairs).toBe(1);
    expect(result.crossJournalPairs).toBe(1);
    expect(result.clusters.length).toBe(1);
    expect(result.clusters[0].memberCount).toBe(2);
    expect(result.clusters[0].paperCount).toBe(2);
    expect(result.collabCycleMedian).toBe(70);
    expect(result.soloCycleMedian).toBeNull();
    expect(top.firstYear).toBe("2024");
    expect(top.latestYear).toBe("2025");
    expect(top.medianCycleDays).toBe(70);
    expect(top.itemKeys).toEqual(["P1", "P2"]);

    expect(result.teamSizeBuckets.find(b => b.label === "1")?.count).toBe(1);
    expect(result.teamSizeBuckets.find(b => b.label === "2")?.count).toBe(1);
    expect(result.teamSizeBuckets.find(b => b.label === "3–5")?.count).toBe(1);
  });

  it("handles empty input and sorts pairs by cycle with nulls last", () => {
    const empty = computeCoauthorStats([]);
    expect(empty.totalPapers).toBe(0);
    expect(empty.uniquePairs).toBe(0);
    expect(empty.pairs).toEqual([]);

    const summary = computeCoauthorStats([
      { itemKey: "A", journal: "J1", year: "2024", span: 120, creators: [{ name: "A1" }, { name: "A2" }] },
      { itemKey: "B", journal: "J2", year: "2025", span: 40, creators: [{ name: "B1" }, { name: "B2" }] },
      { itemKey: "C", journal: "J3", year: "2022", span: null, creators: [{ name: "C1" }, { name: "C2" }] },
    ]);
    const sorted = sortCoauthorPairs([...summary.pairs], "cycle", true);
    expect(sorted.map(p => p.itemKeys[0])).toEqual(["B", "A", "C"]);
  });
});
