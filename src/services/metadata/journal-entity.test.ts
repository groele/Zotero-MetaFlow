import { afterEach, describe, expect, it, vi } from "vitest";
import * as http from "../network/http";
import {
  assessJournalEntityStandardization,
  extractItemISSNs,
  extractJournalEntityFromCrossref,
  extractJournalEntityFromOpenAlex,
  formatJournalEntitySummary,
  normalizeISSN,
} from "./journal-entity";
import {
  clearISSNResolutionAttempts,
  fetchISSNFromOpenAlex,
  resolveJournalEntity,
} from "./tool-update-metadata/issn-resolver";
import { transformOpenAlexWork } from "./tool-update-metadata/services/openalex-service";

afterEach(() => {
  clearISSNResolutionAttempts();
  vi.restoreAllMocks();
});

describe("journal entity standardization", () => {
  it("distinguishes ISSN-L from print/eISSN variants and validates checksums", () => {
    const entity = extractJournalEntityFromOpenAlex({
      doi: "https://doi.org/10.1038/s41586-024-00001-1",
      primary_location: {
        source: {
          id: "https://openalex.org/S137773608",
          display_name: "Nature",
          type: "journal",
          issn_l: "0028-0836",
          issn: ["0028-0836", "1476-4687", "1234-5678"],
        },
      },
    }, "10.1038/s41586-024-00001-1");

    expect(entity).not.toBeNull();
    expect(entity!.canonicalTitle).toBe("Nature");
    expect(entity!.issns.issnL).toBe("0028-0836");
    expect(entity!.issns.variantISSNs).toEqual(["0028-0836", "1476-4687"]);
    expect(entity!.issns.allISSNs).toEqual(["0028-0836", "1476-4687"]);
    expect(entity!.issns.rejectedISSNs).toEqual(["1234-5678"]);
    expect(entity!.preferredISSN).toBe("0028-0836");
  });

  it("distinguishes Crossref print and electronic ISSNs and rejects invalid check digits", () => {
    const entity = extractJournalEntityFromCrossref({
      "DOI": "10.1038/s41586-024-00001-1",
      "container-title": ["Nature"],
      "issn-type": [
        { type: "print", value: "0028-0836" },
        { type: "electronic", value: "1476-4687" },
        { type: "electronic", value: "0028-0837" },
      ],
    }, "10.1038/s41586-024-00001-1");

    expect(entity?.issns.printISSN).toBe("0028-0836");
    expect(entity?.issns.electronicISSN).toBe("1476-4687");
    expect(entity?.issns.rejectedISSNs).toEqual(["0028-0837"]);
    expect(entity?.preferredISSN).toBe("0028-0836");
  });

  it("validates mod-11 check digit including X and strips invalid checksums in OpenAlex transform", () => {
    expect(normalizeISSN("2434561x")).toBe("2434-561X");
    expect(normalizeISSN("0028-0837")).toBeUndefined();

    const parsed = extractItemISSNs("ISSN-L: 0028-0836; eISSN: 1476-4687; bad: 0028-0837");
    expect(parsed.valid).toEqual(["0028-0836", "1476-4687"]);
    expect(parsed.invalid).toEqual(["bad: 0028-0837"]);
    expect(parsed.issnL).toBe("0028-0836");
    expect(parsed.electronicISSN).toBe("1476-4687");

    const badTransformed = transformOpenAlexWork({
      doi: "https://doi.org/10.1000/bad-issn",
      title: "Bad ISSN Paper",
      primary_location: {
        source: {
          display_name: "Broken Journal",
          type: "journal",
          issn_l: "0028-0837",
          issn: ["1234-5678"],
        },
      },
    });
    expect(badTransformed.ISSN).toBeUndefined();
  });

  it("rejects mismatched DOI and non-journal repository sources", () => {
    expect(extractJournalEntityFromOpenAlex({
      doi: "https://doi.org/10.1038/other",
      primary_location: { source: { display_name: "Nature", type: "journal", issn_l: "0028-0836" } },
    }, "10.1038/expected")).toBeNull();

    expect(extractJournalEntityFromOpenAlex({
      doi: "https://doi.org/10.48550/arxiv.2401.00001",
      primary_location: { source: { display_name: "arXiv", type: "repository", issn_l: "2331-8422" } },
    }, "10.48550/arxiv.2401.00001")).toBeNull();
  });

  it("prevents cross-journal mismatch on conflicting ISSN or publication title and avoids blind overwrite", () => {
    const natureEntity = extractJournalEntityFromOpenAlex({
      doi: "https://doi.org/10.1038/test",
      primary_location: {
        source: {
          display_name: "Nature",
          type: "journal",
          issn_l: "0028-0836",
          issn: ["0028-0836", "1476-4687"],
        },
      },
    }, "10.1038/test");

    // Conflicting valid ISSN (Science 0036-8075 vs Nature 0028-0836 / 1476-4687)
    const issnMismatch = assessJournalEntityStandardization(
      { publicationTitle: "Nature", ISSN: "0036-8075" },
      natureEntity,
      { mode: "all" },
    );
    expect(issnMismatch.status).toBe("mismatch");
    expect(issnMismatch.reason).toBe("issn-mismatch");
    expect(issnMismatch.allowISSNWrite).toBe(false);
    expect(issnMismatch.allowTitleWrite).toBe(false);

    // Conflicting journal title with no ISSN overlap
    const titleMismatch = assessJournalEntityStandardization(
      { publicationTitle: "Science", ISSN: "" },
      natureEntity,
      { mode: "all" },
    );
    expect(titleMismatch.status).toBe("mismatch");
    expect(titleMismatch.reason).toBe("title-mismatch");
    expect(titleMismatch.allowISSNWrite).toBe(false);

    // Existing valid eISSN matches Nature's variant set -> recognized as same journal without blind overwrite
    const sameJournalViaEISSN = assessJournalEntityStandardization(
      { publicationTitle: "Nature", ISSN: "1476-4687" },
      natureEntity,
      { mode: "blank" },
    );
    expect(sameJournalViaEISSN.status).toBe("match");
    expect(sameJournalViaEISSN.allowISSNWrite).toBe(false);
    expect(sameJournalViaEISSN.allowTitleWrite).toBe(false);
    expect(formatJournalEntitySummary(sameJournalViaEISSN)).toContain("ISSN-L: 0028-0836");
    expect(formatJournalEntitySummary(sameJournalViaEISSN)).toContain("Print/eISSN: 0028-0836, 1476-4687");
  });

  it("reuses ISSN resolver to block cross-journal OpenAlex mismatches and return full JournalEntity", async () => {
    vi.spyOn(http, "requestCachedGET").mockResolvedValueOnce({
      status: 200,
      response: JSON.stringify({
        doi: "https://doi.org/10.1038/mismatch-check",
        primary_location: {
          source: {
            display_name: "Nature",
            type: "journal",
            issn_l: "0028-0836",
            issn: ["0028-0836", "1476-4687"],
          },
        },
      }),
    } as any);

    const blocked = await fetchISSNFromOpenAlex({
      doi: "10.1038/mismatch-check",
      expectedPublicationTitle: "Science",
    });
    expect(blocked).toBeUndefined();

    vi.spyOn(http, "requestServiceGET").mockResolvedValueOnce({ status: 404, response: "" } as any);
    vi.spyOn(http, "requestCachedGET").mockResolvedValueOnce({
      status: 200,
      response: JSON.stringify({
        doi: "https://doi.org/10.1038/match-check",
        primary_location: {
          source: {
            display_name: "Nature",
            type: "journal",
            issn_l: "0028-0836",
            issn: ["0028-0836", "1476-4687"],
          },
        },
      }),
    } as any);

    const resolved = await resolveJournalEntity({
      doi: "10.1038/match-check",
      publicationTitle: "Nature",
    });
    expect(resolved?.source).toBe("OpenAlex");
    expect(resolved?.issn).toBe("0028-0836");
    expect(resolved?.entity.issns.issnL).toBe("0028-0836");
    expect(resolved?.entity.issns.variantISSNs).toEqual(["0028-0836", "1476-4687"]);
  });
});
