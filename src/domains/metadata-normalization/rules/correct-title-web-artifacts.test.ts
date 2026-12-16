import { describe, expect, it } from "vitest";
import { cleanTitleWebArtifacts } from "./correct-title-web-artifacts";

describe("correct-title-web-artifacts", () => {
  it("removes common portal suffixes, PDF badges, and web boilerplate", () => {
    expect(cleanTitleWebArtifacts("[PDF] Deep Learning for Molecular Dynamics | Nature")).toBe("Deep Learning for Molecular Dynamics");
    expect(cleanTitleWebArtifacts("A Survey on Graph Transformers - ScienceDirect")).toBe("A Survey on Graph Transformers");
  });

  it("preserves clean scholarly titles without over-stripping short titles", () => {
    expect(cleanTitleWebArtifacts("Room-temperature ferroelectricity in 3R-MoS2")).toBe("Room-temperature ferroelectricity in 3R-MoS2");
    expect(cleanTitleWebArtifacts("AI")).toBe("AI");
  });
});
