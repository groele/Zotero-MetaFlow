import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { discoverIdentifiers } from "./identifier-discovery";

vi.mock("../../utils/locale", () => ({ getString: (key: string) => key }));

describe("metadata identifier discovery", () => {
  beforeEach(() => {
    vi.stubGlobal("ztoolkit", { ExtraField: { getExtraField: () => "" } });
  });
  afterEach(() => vi.unstubAllGlobals());

  function discover(extra: string) {
    const item = { itemType: "journalArticle", getField: (key: string) => key === "extra" ? extra : "" };
    return discoverIdentifiers(item as Zotero.Item, undefined, false, false);
  }

  it.each(["Editorial Notice: Retracted (10.1234/notice)", "  editorial notice: Correction (10.1234/notice)"])("excludes %s even with no other DOI", async (line) => {
    expect(await discover(line)).toEqual([]);
  });

  it("keeps article identifiers next to an editorial notice", async () => {
    const candidates = await discover("Editorial Notice: Correction (10.1234/notice)\r\nSee https://doi.org/10.1234/paper.\nPMID: 123456");
    expect(candidates.map(c => c.value)).toEqual(["10.1234/paper", "123456"]);
  });
});
