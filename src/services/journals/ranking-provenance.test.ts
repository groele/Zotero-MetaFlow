import { expect, it } from "vitest";
import { easyScholarProvenance, readRankingEvidence } from "./ranking-provenance";

it("uses only explicit, unambiguous field years and keeps undated caches unknown", () => {
  const rank = { jcr: "Q2", impactFactor: "10", ccfCustom: "A", casBasic: "2" };
  const raw = { year: 2026, jcrYear: 2024, sciifYear: 2023, impactFactorYear: 2021 };
  const custom = { rankInfo: [{ uuid: "1614919989423271936", year: "2022" }] };
  expect(easyScholarProvenance(rank, raw, custom)).toEqual({
    jcr: { source: "easyScholar", year: 2024 },
    impactFactor: { source: "easyScholar" },
    ccfCustom: { source: "easyScholar-custom", year: 2022 },
    casBasic: { source: "easyScholar" },
  });
  expect(readRankingEvidence({ source: "njau", year: 123, fetchedAt: Infinity })).toEqual({ source: "njau" });
});
