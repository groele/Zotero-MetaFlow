import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { numericBounds, parseNumericSetting } from "./numeric-policy";
import { DEFAULT_PREFS } from "./preference-defaults";
import { readIntPref } from "./prefs";

describe("numeric preference contract", () => {
  afterEach(() => vi.unstubAllGlobals());
  const xhtml = readFileSync("addon/content/preferences.xhtml", "utf8");
  const controls = xhtml.match(/<html:input\b[^>]+>/g) || [];
  for (const key of Object.keys(numericBounds) as Array<keyof typeof numericBounds>) {
    it(`keeps editor limits and runtime bounds aligned for ${key}`, () => {
      const [min, max] = numericBounds[key];
      const control = controls.find(value => value.includes(`preference="${key}"`));
      expect(control).toContain(`min="${min}"`);
      expect(control).toContain(`max="${max}"`);
      expect(control).toContain("step=\"1\"");
      expect(parseNumericSetting(key, DEFAULT_PREFS[key])).toBe(DEFAULT_PREFS[key]);
      expect(parseNumericSetting(key, String(min))).toBe(min);
      expect(parseNumericSetting(key, max)).toBe(max);
      for (const value of [min - 1, max + 1, min + 0.5, "", NaN, Infinity, null, false])
        expect(parseNumericSetting(key, value)).toBeNull();
    });
  }
  it("reads through the active kernel and discards invalid stored values", () => {
    const get = vi.fn().mockReturnValueOnce("96").mockReturnValueOnce(101);
    vi.stubGlobal("addon", { kernel: { prefs: { get } } });
    expect(readIntPref("supplementary.download.maxFileMiB")).toBe(96);
    expect(readIntPref("supplementary.download.maxFileMiB")).toBe(80);
    expect(get).toHaveBeenCalledTimes(2);
  });
});
