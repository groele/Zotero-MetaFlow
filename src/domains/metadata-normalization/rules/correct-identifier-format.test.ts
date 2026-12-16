import { describe, expect, it, vi } from "vitest";
import { CorrectIdentifierFormat, normalizeAndValidateISBN, normalizeAndValidateISSN } from "./correct-identifier-format";

vi.mock("../../../utils/locale", () => ({ getString: (id: string) => id }));

describe("correct-identifier-format", () => {
  it("normalizes valid ISSNs and detects bad ISSN check digits", () => {
    expect(normalizeAndValidateISSN("ISSN 00319007")).toEqual({ normalized: "0031-9007", valid: true });
    expect(normalizeAndValidateISSN("1050124x")).toEqual({ normalized: "1050-124X", valid: true });
    expect(normalizeAndValidateISSN("1234-5678").valid).toBe(false);
  });

  it("normalizes valid ISBN-10/ISBN-13 values and flags bad checksums", () => {
    expect(normalizeAndValidateISBN("ISBN 978-0-306-40615-7")).toEqual({ normalized: "978-0-306-40615-7", valid: true });
    expect(normalizeAndValidateISBN("ISBN-10: 0306406152")).toEqual({ normalized: "0306406152", valid: true });
    expect(normalizeAndValidateISBN("978-0-306-40615-0").valid).toBe(false);
  });

  it("applies fixes and reports warnings on invalid ISSN/ISBN fields", () => {
    const setField = vi.fn();
    const report = vi.fn();
    const fields: Record<string, string> = { ISSN: "00319007", ISBN: "978-0-306-40615-0" };
    CorrectIdentifierFormat.apply({
      item: {
        itemType: "journalArticle",
        getField: (f: string) => fields[f] ?? "",
        setField,
      } as unknown as Zotero.Item,
      options: {},
      debug: vi.fn(),
      report,
    });
    expect(setField).toHaveBeenCalledWith("ISSN", "0031-9007");
    expect(report).toHaveBeenCalledWith(expect.objectContaining({
      level: "warning",
      field: "ISBN",
      message: "rule-correct-identifier-format-invalid-isbn",
    }));
  });
});
