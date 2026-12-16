import { describe, expect, it, vi } from "vitest";
import { applyEntityReplacements, buildReplacementMap, collectFieldVariantCounts } from "./tool-normalize-entities";

function makeMockItem(fields: Record<string, string>, creators: any[] = []) {
  const store = { ...fields };
  let creatorList = creators.map(c => ({ ...c }));
  return {
    getField: vi.fn((name: string) => store[name] || ""),
    setField: vi.fn((name: string, val: string) => {
      store[name] = val;
    }),
    getCreators: vi.fn(() => creatorList.map(c => ({ ...c }))),
    setCreators: vi.fn((next: any[]) => {
      creatorList = next.map(c => ({ ...c }));
    }),
    _store: store,
    _creators: () => creatorList,
  };
}

describe("tool-normalize-entities helpers", () => {
  it("collects variant counts for text fields and creators", () => {
    const items = [
      makeMockItem({ publisher: "Springer-Verlag" }, [{ lastName: "Smith", firstName: "J.", fieldMode: 0 }]),
      makeMockItem({ publisher: "Springer-Verlag" }, [{ lastName: "Smith", firstName: "John", fieldMode: 0 }]),
      makeMockItem({ publisher: "Springer" }, [{ lastName: "Smith", firstName: "J.", fieldMode: 0 }]),
    ];

    expect(collectFieldVariantCounts(items as any, "publisher")).toEqual([
      { value: "Springer-Verlag", count: 2 },
      { value: "Springer", count: 1 },
    ]);
    expect(collectFieldVariantCounts(items as any, "creators")).toEqual([
      { value: "Smith, J.", count: 2 },
      { value: "Smith, John", count: 1 },
    ]);
  });

  it("builds replacement map only for enabled clusters", () => {
    const map = buildReplacementMap(
      [
        {
          id: "c1",
          canonical: "Springer",
          variants: [{ value: "Springer-Verlag", count: 2 }, { value: "Springer", count: 1 }],
          totalCount: 3,
        },
        {
          id: "c2",
          canonical: "Elsevier",
          variants: [{ value: "Elsevier B.V.", count: 1 }],
          totalCount: 1,
        },
      ],
      new Map([
        ["c1", { enabled: true, canonical: "Springer" }],
        ["c2", { enabled: false, canonical: "Elsevier" }],
      ]),
    );

    expect(map.get("Springer-Verlag")).toBe("Springer");
    expect(map.has("Springer")).toBe(false);
    expect(map.has("Elsevier B.V.")).toBe(false);
  });

  it("applies replacements to text fields and creators", () => {
    const item = makeMockItem(
      { publisher: "Springer-Verlag" },
      [{ lastName: "Martinez", firstName: "J.", fieldMode: 0, creatorTypeID: 1 }],
    );

    expect(applyEntityReplacements(item as any, "publisher", new Map([["Springer-Verlag", "Springer"]]))).toBe(true);
    expect(item._store.publisher).toBe("Springer");

    expect(applyEntityReplacements(item as any, "creators", new Map([["Martinez, J.", "Martínez, Juan"]]))).toBe(true);
    expect(item._creators()[0]).toMatchObject({ lastName: "Martínez", firstName: "Juan", fieldMode: 0 });
  });
});
