import { describe, expect, it } from "vitest";
import {
  buildLocalVariantCanonicalMap,
  creatorInitialSignature,
  formatCreatorByPreset,
} from "./creator-disambiguation-format";

describe("creator-disambiguation-format", () => {
  it("formats creator names accurately across all 5 presets", () => {
    const sample = { firstName: "geoffrey everest", lastName: "hinton" };
    expect(formatCreatorByPreset(sample, "full-western")).toEqual({ firstName: "Geoffrey Everest", lastName: "Hinton" });
    expect(formatCreatorByPreset(sample, "full-middle-initial")).toEqual({ firstName: "Geoffrey E.", lastName: "Hinton" });
    expect(formatCreatorByPreset(sample, "initials-dotted")).toEqual({ firstName: "G. E.", lastName: "Hinton" });
    expect(formatCreatorByPreset(sample, "initials-compact")).toEqual({ firstName: "GE", lastName: "Hinton" });

    const pinyin = { firstName: "Xiao-Ming", lastName: "LI" };
    expect(formatCreatorByPreset(pinyin, "cjk-pinyin-standard")).toEqual({ firstName: "Xiaoming", lastName: "Li" });
  });

  it("preserves CJK ideograph names and single-field institutional creators", () => {
    expect(formatCreatorByPreset({ firstName: "三", lastName: "张" }, "initials-compact")).toEqual({ firstName: "三", lastName: "张" });
    expect(formatCreatorByPreset({ name: "World Health Organization", fieldMode: 1 }, "initials-dotted")).toEqual({
      name: "World Health Organization",
      fieldMode: 1,
    });
  });

  it("clusters local abbreviated variants to the fullest unambiguous name without merging distinct authors", () => {
    const map = buildLocalVariantCanonicalMap([
      [{ firstName: "Y.", lastName: "LeCun" }, { firstName: "John", lastName: "Smith" }],
      [{ firstName: "Yann", lastName: "LeCun" }, { firstName: "James", lastName: "Smith" }],
    ]);

    const lecunSig = creatorInitialSignature({ firstName: "Y.", lastName: "LeCun" });
    expect(map.get(lecunSig)).toMatchObject({ firstName: "Yann", lastName: "LeCun" });

    // John Smith and James Smith share initial J., so local clustering refuses to conflate them.
    const smithSig = creatorInitialSignature({ firstName: "J.", lastName: "Smith" });
    expect(map.get(smithSig)).toBeUndefined();
  });
});
