import { describe, expect, it } from "vitest";
import {
  buildCreatorFormatPreview,
  formatCreatorStorage,
} from "./creator-name-formatter";

describe("creator-name-formatter (3-axis storage normalization)", () => {
  it("formats Western names with noble particles across all modes", () => {
    const hinton = { lastName: "hinton", firstName: "geoffrey everest", fieldMode: 0 };
    const vdw = { lastName: "van der waals", firstName: "johannes diderik", fieldMode: 0 };

    expect(formatCreatorStorage(hinton, { western: "full", pinyin: "preserve", cjk: "preserve" }))
      .toMatchObject({ lastName: "Hinton", firstName: "Geoffrey Everest" });
    expect(formatCreatorStorage(vdw, { western: "full-middle-initial", pinyin: "preserve", cjk: "preserve" }))
      .toMatchObject({ lastName: "van der Waals", firstName: "Johannes D." });
    expect(formatCreatorStorage(hinton, { western: "initials-dotted", pinyin: "preserve", cjk: "preserve" }))
      .toMatchObject({ lastName: "Hinton", firstName: "G. E." });
    expect(formatCreatorStorage(hinton, { western: "initials-compact", pinyin: "preserve", cjk: "preserve" }))
      .toMatchObject({ lastName: "Hinton", firstName: "GE" });
  });

  it("formats Chinese Pinyin given names across joined, hyphenated, spaced, and initials modes", () => {
    const zhang = { lastName: "ZHANG", firstName: "San-Feng", fieldMode: 0 };
    expect(formatCreatorStorage(zhang, { western: "preserve", pinyin: "joined", cjk: "preserve" }))
      .toMatchObject({ lastName: "Zhang", firstName: "Sanfeng" });
    expect(formatCreatorStorage(zhang, { western: "preserve", pinyin: "hyphenated", cjk: "preserve" }))
      .toMatchObject({ lastName: "Zhang", firstName: "San-Feng" });
    expect(formatCreatorStorage(zhang, { western: "preserve", pinyin: "spaced", cjk: "preserve" }))
      .toMatchObject({ lastName: "Zhang", firstName: "San Feng" });
    expect(formatCreatorStorage(zhang, { western: "preserve", pinyin: "initials-dotted", cjk: "preserve" }))
      .toMatchObject({ lastName: "Zhang", firstName: "S. F." });
    expect(formatCreatorStorage(zhang, { western: "preserve", pinyin: "initials-compact", cjk: "preserve" }))
      .toMatchObject({ lastName: "Zhang", firstName: "SF" });

    // Regression: camelCase Chinese Pinyin given names must become proper lowercase second syllable under joined mode
    const camelSamples = [
      [{ lastName: "Li", firstName: "ShaoFei", fieldMode: 0 }, { lastName: "Li", firstName: "Shaofei" }],
      [{ lastName: "Chen", firstName: "JunYing", fieldMode: 0 }, { lastName: "Chen", firstName: "Junying" }],
      [{ lastName: "Hou", firstName: "ShiKun", fieldMode: 0 }, { lastName: "Hou", firstName: "Shikun" }],
      [{ lastName: "Zhang", firstName: "Xian", fieldMode: 0 }, { lastName: "Zhang", firstName: "Xian" }],
      [{ lastName: "Xie", firstName: "Xing", fieldMode: 0 }, { lastName: "Xie", firstName: "Xing" }],
    ] as const;
    for (const [input, expected] of camelSamples) {
      expect(formatCreatorStorage(input, { western: "full", pinyin: "joined", cjk: "split" }))
        .toMatchObject(expected);
    }
  });

  it("switches Chinese CJK names between split (with compound surnames) and single-field mode without mangling organizations", () => {
    expect(formatCreatorStorage({ lastName: "欧阳修", firstName: "", fieldMode: 1 }, { western: "preserve", pinyin: "preserve", cjk: "split" }))
      .toMatchObject({ lastName: "欧阳", firstName: "修", fieldMode: 0 });
    expect(formatCreatorStorage({ lastName: "张", firstName: "三丰", fieldMode: 0 }, { western: "preserve", pinyin: "preserve", cjk: "single" }))
      .toMatchObject({ lastName: "张三丰", firstName: "", fieldMode: 1 });
    expect(formatCreatorStorage({ lastName: "World Health Organization", firstName: "", fieldMode: 1 }, { western: "initials-compact", pinyin: "joined", cjk: "split" }))
      .toMatchObject({ lastName: "World Health Organization", firstName: "", fieldMode: 1 });
  });

  it("generates clear live preview demos for settings UI", () => {
    const preview = buildCreatorFormatPreview({ western: "full-middle-initial", pinyin: "hyphenated", cjk: "single" });
    expect(preview.western).toContain("Hinton | Geoffrey E.");
    expect(preview.pinyin).toContain("Zhang | San-Feng");
    expect(preview.cjk).toContain("张三丰");
    expect(preview.cjk).toContain("欧阳修");
  });
});
