import { describe, expect, it } from "vitest";
import { extractResponseJournalIdentity, matchesJournalIdentity } from "./journal-identity";

describe("journal identity matching", () => {
  it("rejects responses with neither valid journal title nor valid ISSN by default", () => {
    expect(matchesJournalIdentity("Nature", ["0028-0836"], [])).toBe(false);
    expect(matchesJournalIdentity("Nature", ["0028-0836"], [{ classname: "A 类" }])).toBe(false);
    expect(matchesJournalIdentity("Nature", undefined, [{ classname: "A 类", issn: "not-an-issn" }])).toBe(false);
  });

  it("allows missing identity only when requireIdentity is explicitly false, while still rejecting conflicts", () => {
    expect(matchesJournalIdentity("Nature", ["0028-0836"], [], { requireIdentity: false })).toBe(true);
    expect(matchesJournalIdentity("Nature", ["0028-0836"], [{ issn: "1234-5678" }], { requireIdentity: false })).toBe(false);
    expect(matchesJournalIdentity("Nature", undefined, [{ publicationName: "Nature Physics" }], { requireIdentity: false })).toBe(false);
  });

  it("accepts matching ISSN or normalized title and rejects mismatches", () => {
    expect(matchesJournalIdentity("Journal of Testing", ["12345678"], [{ journalName: "journal of testing" }])).toBe(true);
    expect(matchesJournalIdentity("Journal of Testing", ["12345678"], [{ issn: "1234-5678" }])).toBe(true);
    expect(matchesJournalIdentity("Journal of Testing", ["12345678"], [{ journalName: "Other Journal" }])).toBe(false);
    expect(matchesJournalIdentity("Journal of Testing", ["12345678"], [{ journalName: "Journal of Testing", issn: "8765-4321" }])).toBe(false);
    expect(extractResponseJournalIdentity([{ qikanName: "Nature", eISSN: "1476-4687" }])).toEqual({
      titles: ["Nature"],
      issns: ["14764687"],
    });
  });
});
