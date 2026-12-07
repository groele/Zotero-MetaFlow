import { describe, expect, it } from "vitest";
import {
  areCreatorsVariantMatch,
  clusterCreatorVariants,
  clusterFieldVariants,
  formatCreatorDisplay,
  levenshteinDistance,
  parseCreatorDisplay,
  stringSimilarity,
} from "./entity-clustering";

describe("levenshteinDistance & stringSimilarity", () => {
  it("computes edit distance and normalized similarity", () => {
    expect(levenshteinDistance("behavioural", "behavioral")).toBe(1);
    expect(stringSimilarity("behavioural", "behavioral")).toBeCloseTo(10 / 11, 4);
    expect(stringSimilarity("same", "same")).toBe(1);
  });
});

describe("clusterFieldVariants", () => {
  it("clusters publisher variants and picks canonical form", () => {
    const clusters = clusterFieldVariants([
      { value: "Springer-Verlag", count: 5 },
      { value: "Springer", count: 3 },
      { value: "Springer Verlag", count: 2 },
      { value: "Elsevier", count: 4 },
    ], { field: "publisher", threshold: 0.85, groupDiacritics: true });

    expect(clusters).toHaveLength(1);
    expect(clusters[0].canonical).toBe("Springer");
    expect(clusters[0].totalCount).toBe(10);
    expect(clusters[0].variants.map(v => v.value)).toEqual(["Springer-Verlag", "Springer", "Springer Verlag"]);
  });

  it("clusters British vs American spelling in journal titles based on threshold", () => {
    const entries = [
      { value: "Behavioural Brain Research", count: 4 },
      { value: "Behavioral Brain Research", count: 2 },
    ];
    const loose = clusterFieldVariants(entries, { field: "publicationTitle", threshold: 0.85 });
    expect(loose).toHaveLength(1);
    expect(loose[0].canonical).toBe("Behavioural Brain Research");

    const strict = clusterFieldVariants(entries, { field: "publicationTitle", threshold: 1 });
    expect(strict).toHaveLength(0);
  });

  it("surfaces single-variant place values that normalize cleanly", () => {
    const clusters = clusterFieldVariants([
      { value: "Cambridge, Mass., USA", count: 3 },
      { value: "Berlin", count: 2 },
    ], { field: "place", threshold: 0.85 });

    expect(clusters).toHaveLength(1);
    expect(clusters[0].canonical).toBe("Cambridge, MA");
  });
});

describe("creator variant matching & clustering", () => {
  it("formats and parses creator display strings", () => {
    expect(formatCreatorDisplay({ lastName: "Smith", firstName: "John", fieldMode: 0 })).toBe("Smith, John");
    expect(formatCreatorDisplay({ lastName: "NASA", firstName: "", fieldMode: 1 })).toBe("NASA");
    expect(parseCreatorDisplay("Smith, J.K.")).toEqual({ lastName: "Smith", firstName: "J. K.", fieldMode: 0 });
    expect(parseCreatorDisplay("NASA")).toEqual({ lastName: "NASA", firstName: "", fieldMode: 1 });
  });

  it("matches diacritics, initials, and minor surname typos", () => {
    expect(areCreatorsVariantMatch("Martínez, Juan", "Martinez, J.")).toBe(true);
    expect(areCreatorsVariantMatch("Smith, John Alan", "Smith, J.A.")).toBe(true);
    expect(areCreatorsVariantMatch("Smith, John", "Smith, Jane")).toBe(false);
    expect(areCreatorsVariantMatch("Smith, John", "Smith, J.", { groupInitials: false })).toBe(false);
  });

  it("clusters creator variants and prefers full name with diacritics", () => {
    const clusters = clusterCreatorVariants([
      { value: "Martinez, J.", count: 10 },
      { value: "Martínez, Juan", count: 3 },
      { value: "Martinez, Juan", count: 2 },
      { value: "Doe, Jane", count: 4 },
    ], { threshold: 0.85, groupDiacritics: true, groupInitials: true });

    expect(clusters).toHaveLength(1);
    expect(clusters[0].canonical).toBe("Martínez, Juan");
    expect(clusters[0].totalCount).toBe(15);
  });
});
