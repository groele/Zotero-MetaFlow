import { expect, it } from "vitest";
import { compareSampleValues, matchesSample, sampleTerms } from "./sample-query";

it("matches terms across fields and normalizes DOI links", () => {
  const fields = ["Bilayer", undefined, "Science", "10.1234/AbC"];
  expect(matchesSample(sampleTerms(" science  BILAYER https://doi.org/10.1234/abc "), fields)).toBe(true);
  expect(matchesSample(sampleTerms("Science graphene"), fields)).toBe(false);
  expect(matchesSample(sampleTerms("   "), fields)).toBe(true);
});

it.each([true, false])("keeps missing values last, ascending=%s", (asc) => {
  expect([null, 9, 0].sort((a, b) => compareSampleValues(a, b, asc))).toEqual(asc ? [0, 9, null] : [9, 0, null]);
  expect(compareSampleValues(null, "2026-01-01", asc)).toBeGreaterThan(0);
  expect(compareSampleValues(null, null, asc)).toBe(0);
});
