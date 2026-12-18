import { afterEach, describe, expect, it, vi } from "vitest";
import { applyAudit } from "../../../services/duplicates/attachment-audit";
import { identifyPdfRoles } from "../../../services/duplicates/attachment-hygiene-runner";
import { ToolAuditAttachmentHygiene } from "./tool-audit-attachment-hygiene";

const prefStore = new Map<string, unknown>();

vi.mock("../../../services/preferences/prefs", () => ({
  getPref: (key: string, fallback?: unknown) => (prefStore.has(key) ? prefStore.get(key) : fallback),
}));

vi.mock("../../../utils/locale", () => ({
  getString: (key: string, opts?: { args?: Record<string, unknown> }) =>
    opts?.args ? `${key}:${JSON.stringify(opts.args)}` : key,
}));

vi.mock("../../../services/duplicates/attachment-hygiene", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../services/duplicates/attachment-hygiene")>();
  return {
    ...actual,
    readLocalFileAuditMeta: vi.fn(async (filePath: string) => ({
      exists: true,
      fileSize: 1024,
      sha256: `hash-${filePath}`,
    })),
  };
});

function createMockAttachment(opts: {
  id: number;
  title: string;
  filename: string;
  contentType: string;
  filePath: string;
  linkMode?: number;
}) {
  const tags = new Set<string>();
  let currentTitle = opts.title;
  const renameAttachmentFile = vi.fn(async () => true);
  const saveTx = vi.fn(async () => {});
  return {
    parentItemID: 1,
    id: opts.id,
    key: `ATT${opts.id}`,
    deleted: false,
    inTrash: false,
    attachmentLinkMode: opts.linkMode ?? 0,
    attachmentContentType: opts.contentType,
    attachmentFilename: opts.filename,
    dateModified: "2024-05-01T00:00:00Z",
    isEditable: () => true,
    getFilePathAsync: async () => opts.filePath,
    getAnnotations: () => [],
    getField: (field: string) => (field === "title" ? currentTitle : ""),
    setField: (field: string, value: string) => {
      if (field === "title")
        currentTitle = value;
    },
    hasTag: (t: string) => tags.has(t),
    addTag: (t: string) => tags.add(t),
    getTagsSet: () => [...tags],
    renameAttachmentFile,
    saveTx,
  };
}

describe("tool-audit-attachment-hygiene role recognition, renaming, and tagging", () => {
  it("selects one manuscript across linked and stored versions and rejects wrong DOI", async () => {
    const title = "Twist-angle-controlled built-in field reversal enables photodetection";
    const item: any = { getField: (k: string) => k === "title" ? title : k === "DOI" ? "10.1234/abc" : "" };
    const files = [1, 2, 3].map(id => createMockAttachment({
      id,
      filename: `${id}.pdf`,
      contentType: "application/pdf",
      filePath: `${id}.pdf`,
      title,
      linkMode: id === 1 ? 2 : 0,
    }));
    vi.stubGlobal("Zotero", { PDFWorker: { getFullText: async (id: number) =>
      ({ text: `${title} DOI: 10.1234/${id === 3 ? "xyz" : "abc"}` }) } });
    try {
      const roles = await identifyPdfRoles(item, files as any);
      expect([...roles.values()].map(r => r.role)).toEqual(["alternate", "main_pdf", "foreign"]);
      files[0].attachmentFilename = "paper.pdf";
      files[1].attachmentFilename = "paper_1.pdf";
      const copies = await identifyPdfRoles(item, files as any);
      expect(copies.get(1)?.role).toBe("main_pdf");
      expect(copies.get(2)?.role).toBe("alternate");
      expect(files.every(f => !f.saveTx.mock.calls.length && !f.renameAttachmentFile.mock.calls.length)).toBe(true);
    }
    finally {
      vi.unstubAllGlobals();
    }
  });

  afterEach(() => {
    prefStore.clear();
    delete (globalThis as any).Zotero;
  });

  it("classifies manuscript, SI, and snapshot with customizable labels, optional rename, and tag target", async () => {
    prefStore.set("duplicates.hygiene.classifyRoles", true);
    prefStore.set("duplicates.hygiene.classifyRoles.syncTitlePrefix", true);
    prefStore.set("duplicates.hygiene.autoApply", false);
    prefStore.set("duplicates.hygiene.classifyRoles.renameFiles", true);
    prefStore.set("duplicates.hygiene.classifyRoles.filenameTemplate", "{author}_{year}_{role}");
    prefStore.set("duplicates.hygiene.classifyRoles.addRoleTags", true);
    prefStore.set("duplicates.hygiene.classifyRoles.addFormatTag", true);
    prefStore.set("duplicates.hygiene.classifyRoles.tagTarget", "both");
    prefStore.set("duplicates.hygiene.classifyRoles.mainLabel", "正文");
    prefStore.set("duplicates.hygiene.classifyRoles.supplementLabel", "支撑材料");
    prefStore.set("duplicates.hygiene.classifyRoles.snapshotLabel", "快照");

    const attMain = createMockAttachment({
      id: 101,
      title: "已提交版本",
      filename: "paper_raw.pdf",
      contentType: "application/pdf",
      filePath: "C:/zotero/paper_raw.pdf",
      linkMode: 2, // Attanger LINK_MODE_LINKED_FILE
    });
    const attSi = createMockAttachment({
      id: 102,
      title: "Supporting Information",
      filename: "si_tables.xlsx",
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      filePath: "C:/zotero/si_tables.xlsx",
    });
    const attSnap = createMockAttachment({
      id: 103,
      title: "APS Snapshot",
      filename: "index.html",
      contentType: "text/html",
      filePath: "C:/zotero/index.html",
    });

    const attMap = new Map<number, any>([[101, attMain], [102, attSi], [103, attSnap]]);
    (globalThis as any).Zotero = {
      Items: {
        getAsync: async (id: number) => attMap.get(id),
      },
      PDFWorker: {
        getFullText: async () => ({ text: "" }),
      },
    };

    const parentTags = new Set<string>();
    const parentSaveTx = vi.fn(async () => {});
    const item: any = {
      id: 1,
      deleted: false,
      isEditable: () => true,
      getAttachments: () => [101, 102, 103],
      getField: (field: string) => {
        if (field === "title")
          return "Ferroelectric switching";
        if (field === "date")
          return "2024-05-10";
        if (field === "DOI")
          return "10.1000/test";
        return "";
      },
      getCreators: () => [{ lastName: "Ma", firstName: "Jiayu" }],
      hasTag: (t: string) => parentTags.has(t),
      addTag: (t: string) => parentTags.add(t),
      saveTx: parentSaveTx,
    };

    const reports: any[] = [];
    await ToolAuditAttachmentHygiene.apply({
      item,
      report: (entry: any) => reports.push(entry),
      debug: () => {},
    } as any);

    expect(attMain.renameAttachmentFile).not.toHaveBeenCalled();
    expect(attMain.getField("title")).toBe("已提交版本");
    expect(attSi.saveTx).not.toHaveBeenCalled();
    expect(parentSaveTx).not.toHaveBeenCalled();
    const rows = reports[0].audit;
    const keys = new Set<string>(rows.flatMap((row: any) => row.changes.map((c: any) => `${row.id}:${c.kind}`)));
    expect(await applyAudit(item, rows, keys)).toEqual([]);
    expect(attMain.getField("title")).toBe("[正文] Ferroelectric switching");
    expect(attMain.renameAttachmentFile).not.toHaveBeenCalled();
    expect(attMain.getTagsSet()).toEqual(["正文", "PDF"]);

    expect(attSi.getField("title")).toBe("[支撑材料] Supporting Information");
    expect(attSi.renameAttachmentFile).toHaveBeenCalledWith("Ma_2024_Supplement.xlsx");
    expect(attSi.getTagsSet()).toEqual(["支撑材料", "XLSX"]);

    expect(attSnap.getField("title")).toBe("[快照] APS Snapshot");
    expect(attSnap.renameAttachmentFile).not.toHaveBeenCalled();
    expect(attSnap.getTagsSet()).toEqual(["快照", "HTML"]);

    expect([...parentTags]).toEqual(expect.arrayContaining(["正文", "PDF", "支撑材料", "XLSX", "快照", "HTML"]));
    expect(parentSaveTx).toHaveBeenCalled();
    expect(reports).toHaveLength(1);
    expect(reports[0].audit).toHaveLength(3);
  });

  it("respects renameFiles=false and addRoleTags=false when disabled in settings", async () => {
    prefStore.set("duplicates.hygiene.classifyRoles", true);
    prefStore.set("duplicates.hygiene.classifyRoles.syncTitlePrefix", true);
    prefStore.set("duplicates.hygiene.classifyRoles.renameFiles", false);
    prefStore.set("duplicates.hygiene.classifyRoles.addRoleTags", false);

    const attMain = createMockAttachment({
      id: 201,
      title: "Full Text PDF",
      filename: "original_name.pdf",
      contentType: "application/pdf",
      filePath: "C:/zotero/original_name.pdf",
    });

    (globalThis as any).Zotero = {
      Items: { getAsync: async () => attMain },
      PDFWorker: { getFullText: async () => ({ text: "" }) },
    };

    const item: any = {
      id: 2,
      deleted: false,
      isEditable: () => true,
      getAttachments: () => [201],
      getField: (f: string) => (f === "title" ? "Sample WSe<sub>2</sub>" : ""),
      getCreators: () => [{ lastName: "Chen" }],
      hasTag: () => false,
      addTag: vi.fn(),
      saveTx: vi.fn(),
    };

    const reports: any[] = [];
    await ToolAuditAttachmentHygiene.apply({
      item,
      report: (entry: any) => reports.push(entry),
      debug: () => {},
    } as any);

    expect(attMain.saveTx).not.toHaveBeenCalled();
    expect(reports[0].message).toContain("quick-stale");
    attMain.parentItemID = item.id;
    await ToolAuditAttachmentHygiene.apply({
      item,
      report: (entry: any) => reports.push(entry),
      debug: () => {},
    } as any);
    expect(attMain.getField("title")).toBe("[正文] Sample WSe2");
    expect(reports[1].audit[0].changes).toEqual([]);
    expect(attMain.renameAttachmentFile).not.toHaveBeenCalled();
    expect(attMain.getTagsSet()).toEqual([]);
    expect(item.addTag).not.toHaveBeenCalled();
    expect(reports[0]?.code).toBeUndefined();
  });
});
