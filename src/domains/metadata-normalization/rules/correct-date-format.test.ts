import { afterEach, describe, expect, it, vi } from "vitest";
import { isZotero11ExtendedDate, updateDateFormatToISO } from "./correct-date-format";

describe("isZotero11ExtendedDate", () => {
  it("preserves Zotero 11 ranges, approximate/uncertain dates, eras, and quoted literals", () => {
    expect(isZotero11ExtendedDate("1995–1996")).toBe(true);
    expect(isZotero11ExtendedDate("1995-1996")).toBe(true);
    expect(isZotero11ExtendedDate("2021/2026")).toBe(true);
    expect(isZotero11ExtendedDate("2020-01/2020-06")).toBe(true);
    expect(isZotero11ExtendedDate("ca. 1995")).toBe(true);
    expect(isZotero11ExtendedDate("c. 1995")).toBe(true);
    expect(isZotero11ExtendedDate("approx. 2002")).toBe(true);
    expect(isZotero11ExtendedDate("~2002")).toBe(true);
    expect(isZotero11ExtendedDate("2004-06~")).toBe(true);
    expect(isZotero11ExtendedDate("1995?")).toBe(true);
    expect(isZotero11ExtendedDate("1995%")).toBe(true);
    expect(isZotero11ExtendedDate("429 BCE")).toBe(true);
    expect(isZotero11ExtendedDate("500 BC")).toBe(true);
    expect(isZotero11ExtendedDate("100 CE")).toBe(true);
    expect(isZotero11ExtendedDate("-0428")).toBe(true);
    expect(isZotero11ExtendedDate("公元前 429 年")).toBe(true);
    expect(isZotero11ExtendedDate("\"Winter 2020\"")).toBe(true);
    expect(isZotero11ExtendedDate("“2020”")).toBe(true);
  });

  it("does not misclassify ordinary dates", () => {
    expect(isZotero11ExtendedDate("")).toBe(false);
    expect(isZotero11ExtendedDate("2024-05-12")).toBe(false);
    expect(isZotero11ExtendedDate("2024-05")).toBe(false);
    expect(isZotero11ExtendedDate("2024")).toBe(false);
    expect(isZotero11ExtendedDate("May 12, 2024")).toBe(false);
    expect(isZotero11ExtendedDate("12 May 2024")).toBe(false);
    expect(isZotero11ExtendedDate("2024/05/12")).toBe(false);
  });
});

describe("updateDateFormatToISO", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("skips Zotero.Date.strToISO for Zotero 11 extended dates", () => {
    const strToISO = vi.fn(() => "1995");
    vi.stubGlobal("Zotero", { Date: { strToISO } });

    const setField = vi.fn();
    const item = {
      getField: () => "1995–1996",
      setField,
    } as unknown as Zotero.Item;

    updateDateFormatToISO(item, "date");
    expect(strToISO).not.toHaveBeenCalled();
    expect(setField).not.toHaveBeenCalled();
  });

  it("normalizes standard dates via Zotero.Date.strToISO", () => {
    const strToISO = vi.fn(() => "2024-05-12");
    vi.stubGlobal("Zotero", { Date: { strToISO } });

    const setField = vi.fn();
    const item = {
      getField: () => "May 12, 2024",
      setField,
    } as unknown as Zotero.Item;

    updateDateFormatToISO(item, "date");
    expect(strToISO).toHaveBeenCalledWith("May 12, 2024");
    expect(setField).toHaveBeenCalledWith("date", "2024-05-12");
  });
});
