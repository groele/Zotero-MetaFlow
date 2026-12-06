import { beforeEach, describe, expect, it, vi } from "vitest";
import { lookupPublishedDOIViaFallback, resolvePublishedCandidate } from "./preprint-lookup";
import * as serviceRegistry from "./tool-update-metadata/services";
import { CrossrefService } from "./tool-update-metadata/services/crossref-service";
import { OpenAlexService } from "./tool-update-metadata/services/openalex-service";

vi.mock("../../utils/locale", () => ({ getString: (id: string) => id }));

describe("preprint-lookup multi-tier fallback", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal("Zotero", {
      Utilities: {
        cleanAuthor: (name: string) => {
          const parts = name.trim().split(/\s+/);
          const lastName = parts.pop() || "";
          return { firstName: parts.join(" "), lastName, creatorType: "author" };
        },
        trimInternal: (s: string) => s.trim(),
      },
    });
  });

  it("discovers published DOI for arXiv preprint via Semantic Scholar when title and author agree", async () => {
    const s2 = serviceRegistry.services.find(s => s.id === "semantic-scholar-service")!;
    vi.spyOn(s2, "fetch").mockResolvedValue({
      paperId: "s2-pub",
      title: "Attention Is All You Need",
      externalIds: { DOI: "10.5555/3295222.3295349" },
      authors: [{ name: "Ashish Vaswani" }],
    } as any);

    const item = { id: 1, itemType: "preprint" } as unknown as Zotero.Item;
    const doi = await lookupPublishedDOIViaFallback(item, {
      arxivID: "1706.03762",
      preprintData: {
        title: "Attention Is All You Need",
        creators: [{ creatorType: "author", firstName: "Ashish", lastName: "Vaswani" }],
      },
    });
    expect(doi).toBe("10.5555/3295222.3295349");
  });

  it("rejects mismatched title or preprint-only DOI from S2 and falls back to OpenAlex", async () => {
    const s2 = serviceRegistry.services.find(s => s.id === "semantic-scholar-service")!;
    vi.spyOn(s2, "fetch").mockResolvedValue({
      paperId: "s2-preprint",
      title: "Completely Unrelated Study",
      externalIds: { DOI: "10.1038/wrong-paper" },
      authors: [{ name: "Other Person" }],
    } as any);
    vi.spyOn(OpenAlexService, "fetch").mockResolvedValue({
      doi: "https://doi.org/10.1038/s41586-024-07487-w",
      title: "Accurate structure prediction of biomolecular interactions with AlphaFold 3",
      authorships: [{ author: { display_name: "Josh Abramson" } }],
    });

    const item = { id: 2, itemType: "preprint" } as unknown as Zotero.Item;
    const doi = await lookupPublishedDOIViaFallback(item, {
      arxivID: "2405.00001",
      preprintData: {
        title: "Accurate structure prediction of biomolecular interactions with AlphaFold 3",
        creators: [{ creatorType: "author", firstName: "Josh", lastName: "Abramson" }],
      },
    });
    expect(doi).toBe("10.1038/s41586-024-07487-w");
  });

  it("uses OpenAlex as a keyless fallback inside resolvePublishedCandidate", async () => {
    vi.spyOn(CrossrefService, "fetch").mockResolvedValue(undefined as any);
    vi.spyOn(OpenAlexService, "fetch").mockResolvedValue({
      doi: "https://doi.org/10.1145/3600000.3600001",
      title: "Formal Published Paper",
      type: "article",
      publication_date: "2025-05-01",
      primary_location: { source: { display_name: "ACM Computing Surveys", type: "journal" } },
    });
    const item = { id: 3, itemType: "preprint" } as unknown as Zotero.Item;
    const resolved = await resolvePublishedCandidate(
      item,
      "10.1145/3600000.3600001",
      async () => { throw new Error("translator failed"); },
    );
    expect(resolved.source).toBe("OpenAlex");
    expect(resolved.candidate?.title).toBe("Formal Published Paper");
    expect(resolved.candidate?.DOI).toBe("10.1145/3600000.3600001");
  });
});
