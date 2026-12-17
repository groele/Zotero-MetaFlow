import { describe, expect, it } from "vitest";
import {
  classifyHygieneAttachment,
  detectAttachmentFormatTag,
  formatHygieneAttachmentTitle,
  formatHygieneFilename,
  resolveHygieneTags,
  stripExistingRolePrefix,
} from "./attachment-hygiene-roles";

describe("attachment-hygiene-roles", () => {
  const parentMeta = {
    title: "Strain engineering the spin-valley coupling",
    firstAuthorLastName: "Ma",
    year: "2024",
    doi: "10.1038/s41524-024-00001-x",
    publicationTitle: "npj Computational Materials",
  };

  it("classifies manuscript PDF, submitted version fallback, SI PDF, non-PDF SI, and HTML snapshot", () => {
    const mainPdf = classifyHygieneAttachment({
      filename: "submitted.pdf",
      title: "已提交版本",
      contentType: "application/pdf",
      headText: "",
      parentMeta,
      isSoleNonSupplementPdf: true,
    });
    expect(mainPdf.role).toBe("main_pdf");

    const siPdf = classifyHygieneAttachment({
      filename: "41524_2024_MOESM1_ESM.pdf",
      title: "MOESM1",
      contentType: "application/pdf",
      headText: "Supplementary Information: Figure S1",
      parentMeta,
    });
    expect(siPdf.role).toBe("supplement");

    const customSi = classifyHygieneAttachment({
      filename: "data_pack.pdf",
      title: "实验附录 A",
      contentType: "application/pdf",
      headText: "",
      parentMeta,
      customSupplementKeywords: "附录，支撑",
    });
    expect(customSi.role).toBe("supplement");
    expect(customSi.evidence[0]).toBe("custom-keyword:附录");

    const excelSi = classifyHygieneAttachment({
      filename: "table_s1.xlsx",
      title: "Table S1",
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      headText: "",
      parentMeta,
    });
    expect(excelSi.role).toBe("supplement");

    const snapshot = classifyHygieneAttachment({
      filename: "index.html",
      title: "APS Snapshot",
      contentType: "text/html",
      headText: "",
      parentMeta,
    });
    expect(snapshot.role).toBe("snapshot");

    const multiPdfWithSubscript = classifyHygieneAttachment({
      filename: "Ouyang 等 - 2025 - Brightening interlayer excitons by electric-field-driven hole transfer in bilayer WSe2.pdf",
      title: "Ouyang 等 - 2025 - Brightening interlayer excitons",
      contentType: "application/pdf",
      headText: "",
      parentMeta: {
        title: "Brightening interlayer excitons by electric-field-driven hole transfer in bilayer WSe₂",
      },
      isSoleNonSupplementPdf: false,
    });
    expect(multiPdfWithSubscript.role).toBe("main_pdf");
  });

  it("formats titles with custom labels and avoids prefix compounding", () => {
    const labels = { mainLabel: "正文", supplementLabel: "支撑材料", snapshotLabel: "快照" };
    expect(stripExistingRolePrefix("[正文] [Main] Paper Title", ["正文"])).toBe("Paper Title");

    expect(formatHygieneAttachmentTitle("[正文] Old Title", parentMeta.title, "main_pdf", 1, labels))
      .toBe("[正文] Strain engineering the spin-valley coupling");
    expect(formatHygieneAttachmentTitle("Supplementary Data 1", parentMeta.title, "supplement", 2, labels))
      .toBe("[支撑材料 2] Supplementary Data 1");
    expect(formatHygieneAttachmentTitle("APS Snapshot", parentMeta.title, "snapshot", 1, labels))
      .toBe("[快照] APS Snapshot");
  });

  it("formats filenames preserving non-PDF extensions and skipping snapshots", () => {
    expect(formatHygieneFilename(parentMeta, "main_pdf", 1, "{author}_{year}_{role}", "raw.pdf"))
      .toBe("Ma_2024_Main.pdf");
    expect(formatHygieneFilename(parentMeta, "supplement", 2, "{author}_{year}_{role}", "table_s2.xlsx"))
      .toBe("Ma_2024_Supplement__2.xlsx");
    expect(formatHygieneFilename(parentMeta, "snapshot", 1, "{author}_{year}_{role}", "index.html"))
      .toBeNull();
  });

  it("resolves role and optional format tags cleanly", () => {
    expect(detectAttachmentFormatTag("paper.pdf", "application/pdf")).toBe("PDF");
    expect(detectAttachmentFormatTag("data.xlsx", "")).toBe("XLSX");
    expect(detectAttachmentFormatTag("page.htm", "")).toBe("HTML");

    expect(resolveHygieneTags("supplement", "XLSX", {
      addRoleTags: true,
      addFormatTag: true,
      mainLabel: "正文",
      supplementLabel: "支撑材料",
      snapshotLabel: "快照",
    })).toEqual(["支撑材料", "XLSX"]);

    expect(resolveHygieneTags("main_pdf", "PDF", {
      addRoleTags: false,
      addFormatTag: true,
      mainLabel: "正文",
      supplementLabel: "支撑材料",
      snapshotLabel: "快照",
    })).toEqual([]);
  });
});
