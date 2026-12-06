import { describe, expect, it } from "vitest";
import { buildOpenAlexWorkURL, OpenAlexService, transformOpenAlexWork } from "./openalex-service";

describe("openAlexService multi-identifier and retraction support", () => {
  it("builds endpoints for DOI, PMID, PMCID, and arXiv identifiers", () => {
    expect(buildOpenAlexWorkURL({ DOI: "10.1038/nature12373" })).toBe("https://api.openalex.org/works/https://doi.org/10.1038%2Fnature12373");
    expect(buildOpenAlexWorkURL({ PMID: "23851394" })).toBe("https://api.openalex.org/works/pmid:23851394");
    expect(buildOpenAlexWorkURL({ PMCID: "pmc4000001" })).toBe("https://api.openalex.org/works/pmcid:PMC4000001");
    expect(buildOpenAlexWorkURL({ arXiv: "2401.12345v2" })).toBe("https://api.openalex.org/works/https://doi.org/10.48550%2Farxiv.2401.12345");
    expect(OpenAlexService.shouldApply({ item: {} as any, identifiers: { PMID: "23851394" }, isPreprint: false, debug: () => {} })).toBe(true);
    expect(OpenAlexService.shouldApply({ item: {} as any, identifiers: { arXiv: "2401.12345" }, isPreprint: true, debug: () => {} })).toBe(true);
  });

  it("maps OpenAlex is_retracted flag to editorial notice relation", () => {
    const transformed = transformOpenAlexWork({
      doi: "https://doi.org/10.1000/retracted",
      title: "Retracted Study",
      type: "article",
      is_retracted: true,
    });
    expect(transformed.crossrefEditorial).toEqual({
      incoming: [{ kind: "retracted" }],
      outgoing: [],
    });
  });
});
