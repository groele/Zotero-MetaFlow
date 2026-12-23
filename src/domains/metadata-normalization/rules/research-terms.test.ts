import { describe, expect, it } from "vitest";
import { toSentenceCase } from "./correct-title-sentence-case";
import { restoreResearchTerms } from "./research-terms";

describe("research title vocabulary", () => {
  it("restores only whole terms, preserving explicit subscript styles and phases", () => {
    const title = "response of 1t′-res₂, 2h-mos2/wse2 and 3r-mos<sub>2</sub> by shg";
    expect(restoreResearchTerms(title, true, "")).toBe("response of 1T′-ReS₂, 2H-MoS2/WSe2 and 3R-MoS<sub>2</sub> by SHG");
    expect(restoreResearchTerms("2h-delay stemmed xres2 res2_x 1t-metal", true, "")).toBe("2h-delay stemmed xres2 res2_x 1t-metal");
  });
  it("respects personal spelling, ignores patterns and handles disabled and changed settings", () => {
    const s = "mos2 by μpl and nano-sims";
    expect(restoreResearchTerms(s, false, "")).toBe(s);
    expect(restoreResearchTerms(s, false, "μPL, Nano-SIMS,.*")).toBe("mos2 by μPL and Nano-SIMS");
    expect(restoreResearchTerms(s, true, "μPl")).toBe("MoS2 by μPl and nano-sims");
    expect(restoreResearchTerms(s, true, "")).toBe("MoS2 by μPL and nano-sims");
  });
  it("does not rewrite identifiers, rich text, or unrelated strings", () => {
    const s = "<span class=\"nocase\">mos2</span> <i>shg</i> 10.12345/res2 https://test/afm";
    expect(restoreResearchTerms(s, true, "")).toBe(s);
  });
  it("after sentence casing, applying the same rules twice is stable", () => {
    const run = (text: string) => restoreResearchTerms(toSentenceCase(text), true, "NanoSIMS");
    const out = run("Optical Properties of 2h-mos₂ and res2 by nanosims");
    expect(out).toBe("Optical properties of 2H-MoS₂ and ReS2 by NanoSIMS");
    expect(run(out)).toBe(out);
  });
});
