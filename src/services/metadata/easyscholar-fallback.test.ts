// autocorrect-disable
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildJournalTitleFallbackCandidates, fetchEasyScholarWithFallback } from "./easyscholar-fallback";

const mocks = vi.hoisted(() => ({
  requestServiceGET: vi.fn(),
  requestCachedGET: vi.fn(),
}));

vi.mock("../../utils/http", async (original) => {
  const actual = await original<typeof import("../../utils/http")>();
  return {
    ...actual,
    requestServiceGET: mocks.requestServiceGET,
    requestCachedGET: mocks.requestCachedGET,
  };
});

afterEach(() => {
  mocks.requestServiceGET.mockReset();
  mocks.requestCachedGET.mockReset();
});

describe("easyScholar fallback and ISSN cross-validation", () => {
  it("builds deduplicated local fallback candidates from subtitles, parentheticals, and abbreviations", () => {
    const candidates = buildJournalTitleFallbackCandidates(
      "Nature: International Weekly Journal of Science (Online)",
      "Nature",
    );
    expect(candidates).toEqual([
      "Nature",
      "Nature: International Weekly Journal of Science",
    ]);

    const ampCandidates = buildJournalTitleFallbackCandidates("Journal of A & B");
    expect(ampCandidates).toEqual(["Journal of A and B"]);
  });

  it("returns immediately on primary hit without fallback queries", async () => {
    const fetchRank = vi.fn().mockResolvedValue({ status: "success", data: { impactFactor: "64.8" } });
    const outcome = await fetchEasyScholarWithFallback({
      primaryTitle: "Nature",
      journalAbbreviation: "Nat.",
      expectedISSNs: ["00280836"],
      fetchRank,
    });
    expect(outcome.result).toEqual({ status: "success", data: { impactFactor: "64.8" } });
    expect(outcome.matchedTitle).toBe("Nature");
    expect(fetchRank).toHaveBeenCalledTimes(1);
    expect(mocks.requestServiceGET).not.toHaveBeenCalled();
  });

  it("falls back to stripped title and abbreviation without repeating normalized queries", async () => {
    const fetchRank = vi.fn()
      .mockResolvedValueOnce({ status: "not-found" })
      .mockResolvedValueOnce({ status: "not-found" })
      .mockResolvedValueOnce({ status: "success", data: { jcr: "Q1" } });

    const outcome = await fetchEasyScholarWithFallback({
      primaryTitle: "Journal of Testing: Part A",
      journalAbbreviation: "J. Test.",
      expectedISSNs: ["12345678"],
      fetchRank,
    });

    expect(outcome.result).toEqual({ status: "success", data: { jcr: "Q1" } });
    expect(outcome.matchedTitle).toBe("J. Test.");
    expect(fetchRank.mock.calls.map(call => call[0])).toEqual([
      "Journal of Testing: Part A",
      "Journal of Testing",
      "J. Test.",
    ]);
  });

  it("resolves canonical Crossref container-title and ISSN when DOI is available", async () => {
    const fetchRank = vi.fn(async (title: string, _signal?: AbortSignal, issns?: readonly string[]) => {
      if (title === "Nature Machine Intelligence" && issns?.includes("25225839"))
        return { status: "success" as const, data: { impactFactor: "18.8" } };
      return { status: "not-found" as const };
    });
    mocks.requestServiceGET.mockResolvedValue({
      status: 200,
      responseText: JSON.stringify({
        message: {
          "DOI": "10.1038/s42256-024-00001-1",
          "container-title": ["Nature Machine Intelligence"],
          "short-container-title": ["Nat. Mach. Intell."],
          "ISSN": ["2522-5839"],
        },
      }),
    });

    const outcome = await fetchEasyScholarWithFallback({
      primaryTitle: "Nat Mach Intell",
      doi: "https://doi.org/10.1038/s42256-024-00001-1",
      fetchRank,
    });

    expect(outcome.result).toEqual({ status: "success", data: { impactFactor: "18.8" } });
    expect(outcome.matchedTitle).toBe("Nature Machine Intelligence");
    expect(outcome.resolvedISSNs).toEqual(["25225839"]);
  });

  it("preserves item expectedISSNs over API ISSNs and caps fallback attempts", async () => {
    const fetchRank = vi.fn().mockResolvedValue({ status: "not-found" });
    mocks.requestCachedGET.mockResolvedValue({
      status: 200,
      responseText: JSON.stringify({
        display_name: "Canonical Journal",
        abbreviated_title: "Canon. J.",
        alternate_titles: ["CJ", "Canonical J.", "Canonical Journal: Extra"],
        issn_l: "9999-9999",
      }),
    });

    const outcome = await fetchEasyScholarWithFallback({
      primaryTitle: "Unknown Journal: Subtitle (Print)",
      journalAbbreviation: "Unk. J.",
      expectedISSNs: ["11112222"],
      fetchRank,
    });

    expect(outcome.result).toEqual({ status: "not-found" });
    expect(outcome.resolvedISSNs).toEqual(["11112222"]);
    // 1 primary + at most 4 fallback attempts
    expect(fetchRank.mock.calls.length).toBeLessThanOrEqual(5);
    for (const call of fetchRank.mock.calls)
      expect(call[2]).toEqual(["11112222"]);
  });
});
