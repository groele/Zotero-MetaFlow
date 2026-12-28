import { beforeEach, describe, expect, it, vi } from "vitest";
import * as zoteroFields from "../../utils/zotero";
import { inspectMetadata, inspectPreprint } from "./metadata-inspector";
import * as issn from "./tool-update-metadata/issn-resolver";
import * as serviceRegistry from "./tool-update-metadata/services";
import { CrossrefService } from "./tool-update-metadata/services/crossref-service";
import { IdentifiersTranslateService, URLTranslateService } from "./tool-update-metadata/services/translate-service";

vi.mock("../../utils/locale", () => ({ getString: (id: string) => id }));
vi.mock("../../utils/zotero", () => ({ isFieldValidForItemType: vi.fn(() => false) }));

describe("metadata-inspector fallback and URL scheme validation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal("Zotero", {
      getMainWindow: () => ({ AbortController }),
      HTTP: { processDocuments: vi.fn() },
    });
  });

  it("overlaps mandatory editorial lookup with translation and still gives the translator first choice", async () => {
    const original = { itemType: "journalArticle", title: "Source title", DOI: "10.1234/overlap", ISSN: "0028-0836" } as const;
    const item = { id: 1, itemType: original.itemType, getField: () => "" } as unknown as Zotero.Item;
    vi.spyOn(serviceRegistry, "hasConfiguredSemanticScholarAPI").mockReturnValue(false);
    let finish!: () => void;
    const gate = new Promise<void>(resolve => (finish = resolve));
    const translation = vi.spyOn(IdentifiersTranslateService, "fetch").mockImplementation(async () => {
      await gate;
      return { ...original, libraryCatalog: "Translator" };
    });
    const crossref = vi.spyOn(CrossrefService, "fetch").mockResolvedValue({
      status: "ok",
      message: { DOI: original.DOI, title: ["Another title"], volume: "9" },
    });
    const semantic = serviceRegistry.services.find(s => s.id === "semantic-scholar-service")!;
    vi.spyOn(semantic, "fetch").mockRejectedValue(new Error("offline"));
    const pending = inspectMetadata(item, { kind: "DOI", value: original.DOI, source: "item" }, original);
    try {
      await vi.waitFor(() => {
        expect(translation).toHaveBeenCalledOnce();
        expect(crossref).toHaveBeenCalledOnce();
      });
    }
    finally {
      finish();
    }
    const proposal = await pending;
    expect(proposal.candidate.title).toBe(original.title);
    expect(proposal.candidate.volume).toBe("9");
    expect(proposal.unavailableSemanticScholarDOI).toBe(original.DOI);
    expect(crossref).toHaveBeenCalledOnce();
  });

  it("skips journal-only lookups in an authors-only review and keeps them for full updates", async () => {
    const original = { itemType: "journalArticle", title: "Source title", DOI: "10.1234/authors" } as const;
    const identifier = { kind: "DOI", value: original.DOI, source: "item" } as const;
    const item = { id: 1, itemType: original.itemType, getField: () => "" } as unknown as Zotero.Item;
    vi.spyOn(serviceRegistry, "hasConfiguredSemanticScholarAPI").mockReturnValue(false);
    vi.spyOn(IdentifiersTranslateService, "fetch").mockResolvedValue({
      ...original,
      creators: [{ firstName: "Emily", lastName: "Smith", creatorType: "author" }],
    });
    const crossref = vi.spyOn(CrossrefService, "fetch").mockResolvedValue(undefined);
    const semantic = serviceRegistry.services.find(s => s.id === "semantic-scholar-service")!;
    vi.spyOn(semantic, "fetch").mockResolvedValue(undefined);
    vi.mocked(zoteroFields.isFieldValidForItemType).mockReturnValueOnce(true).mockReturnValueOnce(true);
    const lookup = vi.spyOn(issn, "resolveMissingISSN").mockResolvedValue({ issn: "0028-0836", source: "Crossref" });
    const authors = await inspectMetadata(item, identifier, original, undefined, true, false);
    expect(authors.candidate.creators).toHaveLength(1);
    expect(lookup).not.toHaveBeenCalled();
    expect(crossref).not.toHaveBeenCalled();
    const full = await inspectMetadata(item, identifier, original);
    expect(full.candidate.ISSN).toBe("0028-0836");
    expect(lookup).toHaveBeenCalledOnce();
    expect(crossref).toHaveBeenCalledOnce();
    vi.mocked(zoteroFields.isFieldValidForItemType).mockReset();
  });

  it("checks Crossref notices even when the DOI translator already matches", async () => {
    const original = { itemType: "journalArticle", title: "Original work", DOI: "10.1234/original", volume: "1", issue: "2", pages: "10-15", date: "2012", publicationTitle: "Original Journal", ISSN: "1234-5678" } as const;
    vi.spyOn(serviceRegistry, "hasConfiguredSemanticScholarAPI").mockReturnValue(false);
    vi.spyOn(IdentifiersTranslateService, "fetch").mockResolvedValue({ ...original });
    const crossref = vi.spyOn(CrossrefService, "fetch").mockResolvedValue({
      status: "ok",
      message: { "DOI": original.DOI, "title": [original.title], "updated-by": [{ DOI: "10.1234/retraction", type: "retraction" }] },
    });
    const item = { id: 1, itemType: original.itemType, getField: () => "" } as unknown as Zotero.Item;
    const proposal = await inspectMetadata(item, { kind: "DOI", value: original.DOI, source: "item" }, original);
    expect(crossref).toHaveBeenCalledTimes(1);
    expect(proposal.candidate.crossrefEditorial?.incoming).toEqual([{ kind: "retracted", doi: "10.1234/retraction" }]);
  });

  it("attributes later fills and refinements to Crossref while retaining the translator's own winning fields", async () => {
    const original = { itemType: "journalArticle", title: "Original work", DOI: "10.1234/work", issue: "2", publicationTitle: "Original Journal", ISSN: "0028-0836", abstractNote: "Abstract text" } as const;
    vi.spyOn(serviceRegistry, "hasConfiguredSemanticScholarAPI").mockReturnValue(false);
    vi.spyOn(IdentifiersTranslateService, "fetch").mockResolvedValue({ ...original, volume: "10", date: "2025", libraryCatalog: "Translator A" });
    vi.spyOn(CrossrefService, "fetch").mockResolvedValue({
      status: "ok",
      message: { DOI: original.DOI, title: [original.title], volume: "11", page: "e13", issued: { "date-parts": [[2025, 3, 1]] } },
    });
    const item = { id: 1, itemType: original.itemType, getField: () => "" } as unknown as Zotero.Item;
    const result = await inspectMetadata(item, { kind: "DOI", value: original.DOI, source: "item" }, original);
    expect(result.candidate).toMatchObject({ volume: "10", pages: "e13", date: "2025-03-01" });
    expect(result.fieldSources).toMatchObject({ volume: "Translator A", title: "Translator A", date: "Crossref", pages: "Crossref" });
  });

  it("continues DOI fallback when translator omits DOI and retries S2 after a transient fetch failure", async () => {
    vi.spyOn(IdentifiersTranslateService, "fetch").mockResolvedValue({
      itemType: "journalArticle",
      title: "Layered Crystals",
    });
    vi.spyOn(CrossrefService, "fetch").mockResolvedValue(undefined as any);
    vi.spyOn(serviceRegistry, "hasConfiguredSemanticScholarAPI").mockReturnValue(true);

    const s2 = serviceRegistry.services.find(s => s.id === "semantic-scholar-service")!;
    let s2Calls = 0;
    vi.spyOn(s2, "fetch").mockImplementation(async () => {
      s2Calls++;
      if (s2Calls === 1)
        throw new Error("transient network error");
      return {
        paperId: "s2-1",
        title: "Layered Crystals",
        externalIds: { DOI: "10.1234/layered" },
        journal: { name: "Journal of Crystals", volume: "12", pages: "10-20" },
        publicationDate: "2026-01-01",
      } as any;
    });

    const item = {
      id: 1,
      itemType: "journalArticle",
      getField: () => "",
      toJSON: () => ({ itemType: "journalArticle", title: "Layered Crystals", DOI: "10.1234/layered" }),
    } as unknown as Zotero.Item;

    const proposal = await inspectMetadata(
      item,
      { kind: "DOI", value: "10.1234/layered", source: "item" },
      { itemType: "journalArticle", title: "Layered Crystals", DOI: "10.1234/layered" },
    );

    expect(s2Calls).toBe(2);
    expect(proposal.unavailableSemanticScholarDOI).toBeUndefined();
    expect(proposal.blocked).toBe(false);
    expect(proposal.candidate.DOI).toBe("10.1234/layered");
    expect(proposal.candidate.publicationTitle).toBe("Journal of Crystals");
    expect(proposal.candidate.volume).toBe("12");
  });

  it("continues to Crossref when translator returns a title without DOI", async () => {
    vi.spyOn(IdentifiersTranslateService, "fetch").mockResolvedValue({
      itemType: "journalArticle",
      title: "Partial Title",
    });
    vi.spyOn(CrossrefService, "fetch").mockResolvedValue({
      message: {
        "DOI": "10.1234/partial",
        "title": ["Partial Title"],
        "abstract": "Complete abstract",
        "container-title": ["Applied Physics"],
        "ISSN": ["1234-5678"],
        "volume": "8",
        "issue": "2",
        "page": "100-105",
        "issued": { "date-parts": [[2026, 3, 1]] },
        "type": "journal-article",
      },
    } as any);
    vi.spyOn(serviceRegistry, "hasConfiguredSemanticScholarAPI").mockReturnValue(false);
    const s2 = serviceRegistry.services.find(s => s.id === "semantic-scholar-service")!;
    const s2Spy = vi.spyOn(s2, "fetch").mockResolvedValue(undefined);

    const item = {
      id: 2,
      itemType: "journalArticle",
      getField: () => "",
      toJSON: () => ({ itemType: "journalArticle", title: "Partial Title", DOI: "10.1234/partial" }),
    } as unknown as Zotero.Item;

    const proposal = await inspectMetadata(
      item,
      { kind: "DOI", value: "10.1234/partial", source: "item" },
      { itemType: "journalArticle", title: "Partial Title", DOI: "10.1234/partial" },
    );

    expect(proposal.blocked).toBe(false);
    expect(proposal.candidate.DOI).toBe("10.1234/partial");
    expect(proposal.candidate.publicationTitle).toBe("Applied Physics");
    expect(proposal.candidate.volume).toBe("8");
    expect(s2Spy).not.toHaveBeenCalled();
  });

  it("isolates Semantic Scholar fallback errors in inspectPreprint", async () => {
    vi.spyOn(CrossrefService, "fetch")
      .mockResolvedValueOnce({
        message: {
          relation: { "is-preprint-of": [{ "id": "10.1234/published", "id-type": "doi" }] },
        },
      } as any)
      .mockRejectedValueOnce(new Error("crossref down"));
    vi.spyOn(IdentifiersTranslateService, "fetch").mockRejectedValue(new Error("translator down"));
    const s2 = serviceRegistry.services.find(s => s.id === "semantic-scholar-service")!;
    vi.spyOn(s2, "fetch").mockRejectedValue(new Error("raw S2 socket failure"));

    const item = {
      id: 3,
      itemType: "preprint",
      getField: () => "",
      toJSON: () => ({ itemType: "preprint", title: "Preprint Title", DOI: "10.1101/2026.01.01" }),
    } as unknown as Zotero.Item;

    await expect(inspectPreprint(
      item,
      { kind: "DOI", value: "10.1101/2026.01.01", source: "item" },
      { itemType: "preprint", title: "Preprint Title", DOI: "10.1101/2026.01.01" },
    )).rejects.toThrow("review-no-data");
  });

  it("rejects non-HTTP(S) URLs in URLTranslateService", async () => {
    const processDocuments = vi.fn().mockResolvedValue([]);
    vi.stubGlobal("Zotero", {
      getMainWindow: () => ({ AbortController }),
      HTTP: { processDocuments },
      Translate: { Web: vi.fn() },
    });

    for (const url of ["file:///etc/passwd", "chrome://zotero/content/zoteroPane.xhtml", "javascript:alert(1)", "not-a-url"]) {
      expect(URLTranslateService.shouldApply({
        item: {} as Zotero.Item,
        identifiers: { URL: url },
        isPreprint: false,
        debug: () => {},
      })).toBe(false);
      await expect(URLTranslateService.fetch!({
        item: {} as Zotero.Item,
        identifiers: { URL: url },
        isPreprint: false,
        debug: () => {},
      })).resolves.toBeUndefined();
    }
    expect(processDocuments).not.toHaveBeenCalled();
    expect(URLTranslateService.shouldApply({
      item: {} as Zotero.Item,
      identifiers: { URL: "https://example.org/paper" },
      isPreprint: false,
      debug: () => {},
    })).toBe(true);
  });

  it("continues past an initials-only source in inspectMetadata to obtain full creator names from Crossref", async () => {
    vi.stubGlobal("Zotero", {
      getMainWindow: () => ({ AbortController }),
      HTTP: { processDocuments: vi.fn() },
      Prefs: { get: () => "full" },
      CreatorTypes: { getID: () => 1, isValidForItemType: () => true },
      ItemTypes: { getID: () => 1 },
      ItemFields: { getID: () => 1 },
      Utilities: {
        cleanAuthor: (name: string) => {
          const parts = name.split(/\s+/);
          const lastName = parts.pop() || "";
          return { firstName: parts.join(" "), lastName, creatorType: "author" };
        },
        trimInternal: (v: string) => v.trim(),
      },
    });
    vi.spyOn(serviceRegistry, "hasConfiguredSemanticScholarAPI").mockReturnValue(true);
    const s2 = serviceRegistry.services.find(s => s.id === "semantic-scholar-service")!;
    vi.spyOn(s2, "fetch").mockResolvedValue({
      paperId: "s2-initials",
      title: "Comparison to reversed- and normal-phase retentions",
      externalIds: { DOI: "10.1016/j.aca.2007.01.001" },
      authors: [{ name: "X. Subirats" }, { name: "M. Abraham" }, { name: "M. Rosés" }],
      journal: { name: "Analytica Chimica Acta", volume: "584", pages: "1-10" },
      publicationDate: "2007-02-01",
    } as any);
    vi.spyOn(IdentifiersTranslateService, "fetch").mockResolvedValue(undefined as any);
    vi.spyOn(CrossrefService, "fetch").mockResolvedValue({
      message: {
        "DOI": "10.1016/j.aca.2007.01.001",
        "title": ["Comparison to reversed- and normal-phase retentions"],
        "container-title": ["Analytica Chimica Acta"],
        "author": [
          { given: "Xavier", family: "Subirats" },
          { given: "Michael H.", family: "Abraham" },
          { given: "Martí", family: "Rosés" },
        ],
        "type": "journal-article",
      },
    } as any);

    const item = {
      id: 10,
      itemType: "journalArticle",
      getField: () => "",
      toJSON: () => ({ itemType: "journalArticle", title: "Comparison to reversed- and normal-phase retentions", DOI: "10.1016/j.aca.2007.01.001" }),
    } as unknown as Zotero.Item;

    const proposal = await inspectMetadata(
      item,
      { kind: "DOI", value: "10.1016/j.aca.2007.01.001", source: "item" },
      { itemType: "journalArticle", title: "Comparison to reversed- and normal-phase retentions", DOI: "10.1016/j.aca.2007.01.001" },
    );

    expect(proposal.candidate.creators).toEqual([
      { creatorType: "author", firstName: "Xavier", lastName: "Subirats" },
      { creatorType: "author", firstName: "Michael H.", lastName: "Abraham" },
      { creatorType: "author", firstName: "Martí", lastName: "Rosés" },
    ]);
  });
});
