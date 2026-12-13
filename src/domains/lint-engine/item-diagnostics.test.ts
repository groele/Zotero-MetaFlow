import { describe, expect, it, vi } from "vitest";
import { inspectItemDefects, summarizeItemHealth } from "./item-diagnostics";

vi.mock("../../utils/locale", () => ({
  getString: (id: string, options?: { args?: Record<string, string | number> }) => {
    if (!options?.args)
      return id;
    return `${id}:${JSON.stringify(options.args)}`;
  },
}));

describe("inspectItemDefects", () => {
  it("detects missing DOI, placeholder creators, and contaminated title on journal articles", () => {
    const fields: Record<string, string> = {
      title: "Constructing slip stacking diversity in van der waals homobilayers - chen - 2024 - advanced materials - wiley online library",
      DOI: "",
      publicationTitle: "Advanced Materials",
      date: "2024",
      pages: "2404734",
    };

    const mockItem = {
      isRegularItem: () => true,
      deleted: false,
      itemType: "journalArticle",
      getField: (f: string) => fields[f] || "",
      getCreators: () => [{ lastName: "(姓)", firstName: "(名)", creatorType: "author" }],
    } as unknown as Zotero.Item;

    const defects = inspectItemDefects(mockItem);
    const codes = defects.map(d => d.code);

    expect(codes).toContain("missing-doi");
    expect(codes).toContain("placeholder-creators");
    expect(codes).toContain("contaminated-title");
    expect(codes).toContain("missing-pagination");
    expect(codes).toContain("missing-abstract");
  });

  it("does not flag issue-less electronic journals that already have volume and pages, and renders localized field names", () => {
    const mockElec = {
      isRegularItem: () => true,
      deleted: false,
      itemType: "journalArticle",
      getField: (f: string) => ({
        title: "Quantum Spin Hall States in Monolayer Crystals",
        DOI: "10.1038/s41467-024-00001-1",
        publicationTitle: "Nature Communications",
        date: "2024",
        volume: "15",
        pages: "4123",
        abstractNote: "Abstract present.",
      }[f] || ""),
      getCreators: () => [{ lastName: "Lin", firstName: "Wei", creatorType: "author" }],
    } as unknown as Zotero.Item;
    expect(inspectItemDefects(mockElec)).toHaveLength(0);

    const mockMissingVol = {
      ...mockElec,
      getField: (f: string) => (f === "volume" ? "" : (mockElec as any).getField(f)),
    } as unknown as Zotero.Item;
    const pagination = inspectItemDefects(mockMissingVol).find(d => d.code === "missing-pagination");
    expect(pagination?.message).toContain("\"fields\"");
  });

  it("reports extractable DOI from URL when DOI field is empty", () => {
    const fields: Record<string, string> = {
      title: "Ferroelectricity in ReS2",
      DOI: "",
      url: "https://advanced.onlinelibrary.wiley.com/doi/abs/10.1002/adma.202404734",
      publicationTitle: "Advanced Materials",
      date: "2024",
      volume: "36",
      issue: "40",
      pages: "2404734",
      abstractNote: "Abstract",
    };
    const mockItem = {
      isRegularItem: () => true,
      deleted: false,
      itemType: "journalArticle",
      getField: (f: string) => fields[f] || "",
      getCreators: () => [{ lastName: "Chen", firstName: "Yun", creatorType: "author" }],
    } as unknown as Zotero.Item;
    const defects = inspectItemDefects(mockItem);
    expect(defects).toHaveLength(1);
    expect(defects[0].code).toBe("missing-doi");
    expect(defects[0].message).toContain("10.1002/adma.202404734");
  });

  it("returns no critical defects on a complete, clean item", () => {
    const fields: Record<string, string> = {
      title: "Constructing Slip Stacking Diversity in Van der Waals Homobilayers",
      DOI: "10.1002/adma.202404734",
      publicationTitle: "Advanced Materials",
      date: "2024-07-28",
      volume: "36",
      issue: "40",
      pages: "2404734",
      abstractNote: "A comprehensive study on vdW homobilayers.",
    };

    const mockItem = {
      isRegularItem: () => true,
      deleted: false,
      itemType: "journalArticle",
      getField: (f: string) => fields[f] || "",
      getCreators: () => [{ lastName: "Chen", firstName: "Yun", creatorType: "author" }],
    } as unknown as Zotero.Item;

    const defects = inspectItemDefects(mockItem);
    expect(defects).toHaveLength(0);
  });

  it("uses Fluent localization keys instead of hardcoded defect messages", () => {
    const fields: Record<string, string> = {
      title: "Trailing dot title.",
      DOI: "https://doi.org/10.1000/test",
    };

    const mockItem = {
      isRegularItem: () => true,
      deleted: false,
      itemType: "journalArticle",
      getField: (f: string) => fields[f] || "",
      getCreators: () => [],
    } as unknown as Zotero.Item;

    const defects = inspectItemDefects(mockItem);
    const byCode = Object.fromEntries(defects.map(defect => [defect.code, defect.message]));
    expect(byCode["non-standard-doi"]).toBe("diag-non-standard-doi");
    expect(byCode["missing-creators"]).toBe("diag-missing-creators");
    expect(byCode["trailing-dot-title"]).toBe("diag-trailing-dot-title");
    expect(byCode["missing-publication"]).toBe("diag-missing-publication");
    expect(byCode["missing-date"]).toBe("diag-missing-date");
    expect(byCode["missing-pagination"]).toContain("diag-missing-pagination");
    expect(byCode["missing-pagination"]).toContain("diag-field-volume");
    expect(byCode["missing-pagination"]).toContain("diag-field-issue");
    expect(byCode["missing-pagination"]).toContain("diag-field-pages");
    expect(byCode["missing-abstract"]).toBe("diag-missing-abstract");
    for (const defect of defects) {
      expect(defect.message).not.toMatch(/[\u4E00-\u9FFF]/);
    }
  });

  it("detects retracted notice, unconverted preprint, invalid ISSN, tracking URL, all-caps title, and ranks health sort keys", () => {
    const retractedItem = {
      isRegularItem: () => true,
      deleted: false,
      itemType: "journalArticle",
      getField: (f: string) => ({
        title: "DEEP LEARNING FOR QUANTUM MATERIALS",
        DOI: "10.1000/retracted",
        publicationTitle: "Journal of Tests",
        ISSN: "1234-5670",
        url: "https://example.org/paper?utm_source=x&dgcid=y",
        date: "2024",
        volume: "1",
        pages: "1-5",
        abstractNote: "Abstract",
        extra: "Editorial Notice: Retracted (10.1000/retraction)",
      }[f] || ""),
      getCreators: () => [{ lastName: "Lin", firstName: "Wei", creatorType: "author" }],
    } as unknown as Zotero.Item;

    const defects = inspectItemDefects(retractedItem);
    const codes = defects.map(d => d.code);
    expect(codes).toContain("editorial-retracted");
    expect(codes).toContain("all-caps-title");
    expect(codes).toContain("invalid-issn");
    expect(codes).toContain("tracking-url");

    const preprintItem = {
      isRegularItem: () => true,
      deleted: false,
      itemType: "preprint",
      getField: (f: string) => ({
        title: "Preprint Study",
        DOI: "10.48550/arXiv.2501.12345",
        url: "https://arxiv.org/abs/2501.12345",
        date: "2025",
        abstractNote: "Summary",
      }[f] || ""),
      getCreators: () => [{ lastName: "Lin", firstName: "Wei", creatorType: "author" }],
    } as unknown as Zotero.Item;
    const preprintDefect = inspectItemDefects(preprintItem).find(d => d.code === "unconverted-preprint");
    expect(preprintDefect?.fixAction).toBe("preprint");

    const cleanItem = {
      isRegularItem: () => true,
      deleted: false,
      itemType: "journalArticle",
      getField: (f: string) => ({
        title: "Clean Paper Title",
        DOI: "10.1038/s41586-024-00001-1",
        publicationTitle: "Nature",
        ISSN: "0028-0836",
        date: "2024",
        volume: "1",
        pages: "1-10",
        abstractNote: "Abstract",
      }[f] || ""),
      getCreators: () => [{ lastName: "Lin", firstName: "Wei", creatorType: "author" }],
    } as unknown as Zotero.Item;

    const sRetracted = summarizeItemHealth(retractedItem);
    const sPreprint = summarizeItemHealth(preprintItem);
    const sClean = summarizeItemHealth(cleanItem);
    expect(sRetracted.status).toBe("retracted");
    expect(sPreprint.status).toBe("warning");
    expect(sClean.status).toBe("healthy");
    expect(sRetracted.sortKey < sPreprint.sortKey).toBe(true);
    expect(sPreprint.sortKey < sClean.sortKey).toBe(true);
  });

  it("flags partially incomplete creators and glued English title words while sparing chemical formulas", () => {
    const defectiveItem = {
      isRegularItem: () => true,
      deleted: false,
      itemType: "journalArticle",
      getField: (f: string) => ({
        title: "Domain-wall-MediatedUltralow-barrier sliding andPinning in ferroelectric moiré superlattices revealed by MachineLearning",
        DOI: "10.1021/jacs.6c00001",
        publicationTitle: "Journal of the American Chemical Society",
        date: "2026-10-14",
        volume: "148",
        pages: "100-110",
        abstractNote: "Abstract",
      }[f] || ""),
      getCreators: () => [
        { lastName: "Li", firstName: "Jia-Wen", creatorType: "author", fieldMode: 0 },
        { lastName: "Zhang", firstName: "", creatorType: "author", fieldMode: 0 },
      ],
    } as unknown as Zotero.Item;

    const codes = inspectItemDefects(defectiveItem).map(d => d.code);
    expect(codes).toContain("incomplete-creators");
    expect(codes).toContain("glued-title");

    const chemicalTitleItem = {
      isRegularItem: () => true,
      deleted: false,
      itemType: "journalArticle",
      getField: (f: string) => ({
        title: "Ultrafast Peierls dynamics in 1T'-ReS2 and MoS2/WSe2 using PyTorch on arXiv",
        DOI: "10.1103/PhysRevLett.136.090001",
        publicationTitle: "Physical Review Letters",
        date: "2026-03-02",
        volume: "136",
        pages: "090001",
        abstractNote: "Abstract",
      }[f] || ""),
      getCreators: () => [{ lastName: "Liu", firstName: "Jingchao", creatorType: "author", fieldMode: 0 }],
    } as unknown as Zotero.Item;

    expect(inspectItemDefects(chemicalTitleItem).map(d => d.code)).not.toContain("glued-title");
    expect(inspectItemDefects(chemicalTitleItem).map(d => d.code)).not.toContain("incomplete-creators");
  });
});
