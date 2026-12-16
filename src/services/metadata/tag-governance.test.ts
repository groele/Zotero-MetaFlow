import { describe, expect, it } from "vitest";
import { normalizeItemTags } from "./tag-governance";

describe("tag-governance", () => {
  it("normalizes case, merges built-in and custom synonyms, deduplicates, and removes auto noise", () => {
    const res = normalizeItemTags([
      { tag: "  llm ", type: 1 },
      { tag: "Large Language Models", type: 0 },
      { tag: "deep learning", type: 1 },
      { tag: "DL", type: 1 },
      { tag: "custom-alias", type: 0 },
      { tag: "This is a very long automatically scraped sentence that should be dropped as noise tag.", type: 1 },
      { tag: "   ---   ", type: 1 },
      { tag: "人工智能", type: 0 },
    ], {
      caseMode: "title-case",
      removeAutoNoise: true,
      useBuiltinSynonyms: true,
      customSynonymsText: "custom-alias=Canonical Topic",
    });

    expect(res.changed).toBe(true);
    expect(res.removedCount).toBe(2);
    expect(res.mergedCount).toBe(2);
    expect(res.tags).toEqual([
      { tag: "Large Language Models", type: 0 },
      { tag: "Deep Learning", type: 1 },
      { tag: "Canonical Topic", type: 0 },
      { tag: "人工智能", type: 0 },
    ]);
  });

  it("preserves original tags when preserve mode and no synonyms are active", () => {
    const res = normalizeItemTags([{ tag: "GraphTheory", type: 0 }], {
      caseMode: "preserve",
      removeAutoNoise: false,
      useBuiltinSynonyms: false,
      customSynonymsText: "",
    });
    expect(res.changed).toBe(false);
    expect(res.tags).toEqual([{ tag: "GraphTheory", type: 0 }]);
  });
});
