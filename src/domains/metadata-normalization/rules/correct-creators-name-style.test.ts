import { afterEach, describe, expect, it, vi } from "vitest";
import { CorrectCreatorsNameStyle } from "./correct-creators-name-style";

describe("correct-creators-name-style rule", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("applies 3-axis storage normalization when configured and remains a no-op under preserve defaults", () => {
    const prefs: Record<string, string> = {
      "creators.format.western": "preserve",
      "creators.format.pinyin": "preserve",
      "creators.format.cjk": "preserve",
    };
    vi.stubGlobal("Zotero", {
      Prefs: {
        get: (key: string) => {
          const matched = Object.keys(prefs).find(k => key.endsWith(`.${k}`));
          return matched ? prefs[matched] : undefined;
        },
      },
    });

    const initial = [
      { lastName: "Hinton", firstName: "Geoffrey Everest", fieldMode: 0 },
      { lastName: "Zhang", firstName: "Sanfeng", fieldMode: 0 },
      { lastName: "欧阳修", firstName: "", fieldMode: 1 },
    ];
    let creators = structuredClone(initial);
    const setCreators = vi.fn((next: any[]) => {
      creators = next;
    });
    const report = vi.fn();
    const item = { getCreators: () => creators, setCreators } as unknown as Zotero.Item;

    // Preserve default: no changes
    CorrectCreatorsNameStyle.apply({ item, options: {}, debug: vi.fn(), report } as any);
    expect(setCreators).not.toHaveBeenCalled();

    // Switch to custom 3-axis profile
    prefs["creators.format.western"] = "full-middle-initial";
    prefs["creators.format.pinyin"] = "hyphenated";
    prefs["creators.format.cjk"] = "split";

    CorrectCreatorsNameStyle.apply({ item, options: {}, debug: vi.fn(), report } as any);
    expect(setCreators).toHaveBeenCalledTimes(1);
    expect(creators).toEqual([
      { lastName: "Hinton", firstName: "Geoffrey E.", fieldMode: 0 },
      { lastName: "Zhang", firstName: "San-Feng", fieldMode: 0 },
      { lastName: "欧阳", firstName: "修", fieldMode: 0 },
    ]);
    expect(report).toHaveBeenCalledTimes(1);
  });
});
