import type { OpenAlexWork } from "./tool-update-metadata/services/openalex-service";
import { describe, expect, it } from "vitest";
import {
  extractResearchMetadataFromOpenAlex,
  formatResearchMetadataSummary,
  selectExplicitOpenAlexCorresponding,
} from "./research-metadata";

const BASE_DOI = "10.1038/s41586-025-00042-9";

function buildWork(overrides: Partial<OpenAlexWork> = {}): OpenAlexWork {
  return {
    id: "https://openalex.org/W123456789",
    doi: `https://doi.org/${BASE_DOI}`,
    title: "Verified Multi-Author Study",
    authorships: [
      {
        author_position: "first",
        is_corresponding: false,
        raw_author_name: "Alice Smith",
        author: {
          id: "https://openalex.org/A1",
          display_name: "Alice Smith",
          orcid: "https://orcid.org/0000-0001-1111-1111",
        },
        institutions: [
          { display_name: "Massachusetts Institute of Technology", country_code: "US" },
        ],
      },
      {
        author_position: "middle",
        is_corresponding: true,
        raw_author_name: "Bo Chen",
        author: {
          id: "https://openalex.org/A2",
          display_name: "Bo Chen",
          orcid: "https://orcid.org/0000-0002-2222-222X",
        },
        institutions: [
          { display_name: "Tsinghua University", country_code: "CN" },
          { display_name: "Tsinghua University", country_code: "CN" },
        ],
      },
      {
        author_position: "last",
        is_corresponding: true,
        raw_author_name: "María García",
        author: {
          id: "https://openalex.org/A3",
          display_name: "María García",
        },
        institutions: [],
        raw_affiliation_strings: ["University of Oxford, UK"],
      },
    ],
    ...overrides,
  };
}

describe("openAlex research metadata extraction", () => {
  it("extracts multiple explicit corresponding authors and per-author affiliations after DOI and author verification", () => {
    const result = extractResearchMetadataFromOpenAlex(buildWork(), {
      expectedDOI: BASE_DOI,
      creators: [
        { creatorType: "author", firstName: "Alice", lastName: "Smith" },
        { creatorType: "author", firstName: "B.", lastName: "Chen" },
        { creatorType: "author", firstName: "Maria", lastName: "Garcia" },
      ],
    });

    expect(result).not.toBeNull();
    expect(result!.verifiedAuthorCount).toBe(3);
    expect(result!.correspondingAuthors.map(a => a.name)).toEqual(["Bo Chen", "María García"]);
    expect(result!.correspondingAuthors[0].orcid).toBe("0000-0002-2222-222X");
    expect(result!.correspondingAuthors[0].affiliations).toEqual([
      { name: "Tsinghua University", countryCode: "CN", ror: undefined, source: "institution" },
    ]);
    expect(result!.correspondingAuthors[1].affiliations).toEqual([
      { name: "University of Oxford, UK", source: "raw" },
    ]);
    expect(result!.authors[0].affiliations[0].name).toBe("Massachusetts Institute of Technology");

    const summary = formatResearchMetadataSummary(result);
    expect(summary).toContain("Bo Chen (Tsinghua University)");
    expect(summary).toContain("María García (University of Oxford, UK)");
    expect(summary).toContain("Alice Smith (Massachusetts Institute of Technology)");
  });

  it("supports explicit corresponding_author_ids when is_corresponding is omitted without guessing", () => {
    const work = buildWork({
      corresponding_author_ids: ["https://openalex.org/A1", "https://openalex.org/A3"],
      authorships: [
        {
          author_position: "first",
          author: { id: "https://openalex.org/A1", display_name: "Alice Smith" },
          institutions: [{ display_name: "MIT" }],
        },
        {
          author_position: "middle",
          is_corresponding: false,
          author: { id: "https://openalex.org/A2", display_name: "Bo Chen" },
          institutions: [{ display_name: "Tsinghua University" }],
        },
        {
          author_position: "last",
          author: { id: "https://openalex.org/A3", display_name: "Maria Garcia" },
          institutions: [{ display_name: "Oxford" }],
        },
      ],
    });

    const explicit = selectExplicitOpenAlexCorresponding(work);
    expect(explicit.map(c => c.name)).toEqual(["Alice Smith", "Maria Garcia"]);
  });

  it("never guesses first or last authors when OpenAlex has no explicit correspondence flags", () => {
    const work = buildWork({
      corresponding_author_ids: [],
      authorships: [
        {
          author_position: "first",
          is_corresponding: false,
          author: { id: "https://openalex.org/A1", display_name: "Alice Smith" },
          institutions: [{ display_name: "MIT" }],
        },
        {
          author_position: "last",
          author: { id: "https://openalex.org/A2", display_name: "Bo Chen" },
          institutions: [{ display_name: "Tsinghua University" }],
        },
      ],
    });

    expect(selectExplicitOpenAlexCorresponding(work)).toEqual([]);

    const result = extractResearchMetadataFromOpenAlex(work, {
      expectedDOI: BASE_DOI,
      creators: [
        { creatorType: "author", firstName: "Alice", lastName: "Smith" },
        { creatorType: "author", firstName: "Bo", lastName: "Chen" },
      ],
    });
    expect(result).not.toBeNull();
    expect(result!.correspondingAuthors).toEqual([]);
    expect(result!.authors).toHaveLength(2);
    expect(formatResearchMetadataSummary(result)).not.toContain("Corresponding:");
    expect(formatResearchMetadataSummary(result)).toContain("Affiliations: Alice Smith (MIT); Bo Chen (Tsinghua University)");
  });

  it("rejects extraction when DOI is missing or mismatched", () => {
    const creators = [{ creatorType: "author", firstName: "Alice", lastName: "Smith" }];
    expect(extractResearchMetadataFromOpenAlex(buildWork(), { expectedDOI: "", creators })).toBeNull();
    expect(extractResearchMetadataFromOpenAlex(buildWork(), { expectedDOI: "10.1038/different-paper", creators })).toBeNull();
    expect(extractResearchMetadataFromOpenAlex(buildWork({ doi: undefined }), { expectedDOI: BASE_DOI, creators })).toBeNull();
  });

  it("rejects unverified author identities and excludes unmatched OpenAlex corresponding authors", () => {
    // Missing or placeholder Zotero creators
    expect(extractResearchMetadataFromOpenAlex(buildWork(), { expectedDOI: BASE_DOI, creators: [] })).toBeNull();
    expect(extractResearchMetadataFromOpenAlex(buildWork(), {
      expectedDOI: BASE_DOI,
      creators: [{ creatorType: "author", lastName: "Unknown" }],
    })).toBeNull();

    // Completely unrelated authors on Zotero item
    expect(extractResearchMetadataFromOpenAlex(buildWork(), {
      expectedDOI: BASE_DOI,
      creators: [{ creatorType: "author", firstName: "Completely", lastName: "Unrelated" }],
    })).toBeNull();

    // Only Alice Smith matches Zotero item -> unmatched corresponding authors Bo Chen & Maria Garcia are excluded
    const partial = extractResearchMetadataFromOpenAlex(buildWork(), {
      expectedDOI: BASE_DOI,
      creators: [{ creatorType: "author", firstName: "Alice", lastName: "Smith" }],
    });
    expect(partial).not.toBeNull();
    expect(partial!.verifiedAuthorCount).toBe(1);
    expect(partial!.correspondingAuthors).toEqual([]);
  });
});
