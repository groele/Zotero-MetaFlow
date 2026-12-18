import { afterEach, describe, expect, it, vi } from "vitest";
import {
  analyzeItemAttachmentHygiene,
  computeBytesSha256Hex,
  isUntitledIncompleteItem,
  readLocalFileAuditMeta,
} from "./attachment-hygiene";

describe("attachment-hygiene (offline duplicate PDF, broken links, incomplete items)", () => {
  it("detects identical-hash duplicate attachments and preserves the one with most annotations", () => {
    const report = analyzeItemAttachmentHygiene(
      { title: "Valid Paper", creatorsCount: 2, doi: "10.1000/test" },
      [
        {
          id: 10,
          title: "paper.pdf",
          contentType: "application/pdf",
          linkMode: 0,
          exists: true,
          sha256: "abc123",
          annotationCount: 0,
          dateModifiedMs: 1000,
        },
        {
          id: 11,
          title: "paper_copy.pdf",
          contentType: "application/pdf",
          linkMode: 0,
          exists: true,
          sha256: "abc123",
          annotationCount: 5,
          dateModifiedMs: 2000,
        },
        {
          id: 12,
          title: "missing.pdf",
          contentType: "application/pdf",
          linkMode: 2,
          exists: false,
          annotationCount: 0,
          dateModifiedMs: 500,
        },
        {
          id: 13,
          title: "Web link",
          contentType: "text/html",
          linkMode: 3,
          exists: false,
          annotationCount: 0,
          dateModifiedMs: 500,
        },
      ],
    );

    expect(report.isUntitledIncomplete).toBe(false);
    expect(report.duplicateGroups).toHaveLength(1);
    expect(report.duplicateGroups[0].keep.id).toBe(11);
    expect(report.duplicateGroups[0].redundant.map(r => r.id)).toEqual([10]);
    expect(report.brokenAttachments.map(b => b.id)).toEqual([12]);
  });

  it("identifies untitled incomplete items accurately and computes deterministic SHA-256 hashes", async () => {
    expect(isUntitledIncompleteItem({ title: "", creatorsCount: 0 })).toBe(true);
    expect(isUntitledIncompleteItem({ title: "Untitled", creatorsCount: 0 })).toBe(true);
    expect(isUntitledIncompleteItem({ title: "", creatorsCount: 1 })).toBe(false);

    const h1 = await computeBytesSha256Hex(new TextEncoder().encode("same-pdf-bytes"));
    const h2 = await computeBytesSha256Hex(new TextEncoder().encode("same-pdf-bytes"));
    const h3 = await computeBytesSha256Hex(new TextEncoder().encode("different-bytes"));
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});

describe("native attachment verification", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it("distinguishes missing files from denied reads and avoids unnecessary hashing", async () => {
    const computeHexDigest = vi.fn().mockRejectedValueOnce(new Error("denied")).mockResolvedValue("a".repeat(64));
    vi.stubGlobal("IOUtils", { exists: async (path: string) => path !== "missing", computeHexDigest });
    expect(await readLocalFileAuditMeta("missing")).toEqual({ exists: false });
    expect(await readLocalFileAuditMeta("exists", false)).toEqual({ exists: true });
    expect(computeHexDigest).not.toHaveBeenCalled();
    expect(await readLocalFileAuditMeta("denied")).toMatchObject({ unverified: true });
    expect(await readLocalFileAuditMeta("ok")).toMatchObject({ sha256: "a".repeat(64) });
    expect(computeHexDigest).toHaveBeenLastCalledWith("ok", "sha256");
  });
});
