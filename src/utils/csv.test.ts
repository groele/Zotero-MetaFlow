import { describe, expect, it } from "vitest";
import { detectCSVDelimiter, parseCSVString } from "./csv";

it.each([
  ["\"Special, Journal\";\"Spec. J.\"\n", ";"],
  ["\uFEFF\n\"Journal; Part A\",\"J. A.\"\r\n", ","],
  ["\"Journal, \"\"Quoted\"\"; Name\"\t\"J. Name\"\n", "\t"],
  ["\"Journal\nPart, A\";\"J. A.\"\n", ";"],
  ["title,issn,category\n", ","],
  ["title|abbr\n", "|"],
  ["", ","],
])("detects the actual separator in %s", (text, expected) => {
  expect(detectCSVDelimiter(text)).toBe(expected);
});

describe("parseCSVString", () => {
  it("parses quoted fields, escaped quotes, embedded newlines, BOM, and named headers cleanly", () => {
    const csvText = "\uFEFF\"Special, \"\"Quoted\"\"\nJournal\", \"Spec. J.\"\r\n\"Nature\", \"Nat.\"";
    expect(parseCSVString(csvText, { headers: ["publicationTitle", "abbr"], noheader: true })).toEqual([
      { publicationTitle: "Special, \"Quoted\"\nJournal", abbr: "Spec. J." },
      { publicationTitle: "Nature", abbr: "Nat." },
    ]);
    expect(parseCSVString("title;issn\nNature;0028-0836\n", { noheader: false })).toEqual([
      { title: "Nature", issn: "0028-0836" },
    ]);
  });
});
