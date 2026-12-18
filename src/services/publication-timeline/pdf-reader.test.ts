import { afterEach, describe, expect, it, vi } from "vitest";
import { parsePublicationTimelineText } from "./parser";
import { readAttachmentTailText } from "./pdf-reader";
import { mergeTimeline } from "./priority";

describe("readAttachmentTailText", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the true tail of large Zotero fulltext cache files via byte offset", async () => {
    const tailText = "References\n1. Foo et al. DOI: 10.1038/s41586-020-00001-0\nAuthor Information\nReceived: January 10, 2022\nAccepted: March 25, 2022\n";
    const read = vi.fn().mockResolvedValue(new TextEncoder().encode(tailText));
    vi.stubGlobal("Zotero", {
      FullText: { getItemCacheFile: () => ({ path: "/cache/fulltext.txt" }) },
    });
    vi.stubGlobal("IOUtils", {
      exists: vi.fn().mockResolvedValue(true),
      stat: vi.fn().mockResolvedValue({ size: 240_000 }),
      read,
    });

    const tail = await readAttachmentTailText({ id: 7 } as any);
    expect(read).toHaveBeenCalledWith("/cache/fulltext.txt", { offset: 240_000 - 120_000, maxBytes: 120_000 });
    expect(tail?.source).toBe("fulltext");
    expect(tail?.text).toContain("Received: January 10, 2022");

    const front = parsePublicationTimelineText({
      text: "ACS Nano\nDOI: 10.1021/acsnano.2c00001\nPublished: April 5, 2022",
      expectedDOI: "10.1021/acsnano.2c00001",
      source: "pdf",
    });
    const back = parsePublicationTimelineText({ text: tail!.text, source: tail!.source });
    const merged = mergeTimeline(front, back);
    expect(merged.status).toBe("complete");
    expect(merged.received?.date).toBe("2022-01-10");
    expect(merged.accepted?.date).toBe("2022-03-25");
    expect(merged.published?.date).toBe("2022-04-05");
    expect(merged.metrics.receivedToAcceptedDays).toBe(74);
  });

  it("falls back to PDFWorker full text when no fulltext cache file exists", async () => {
    const getFullText = vi.fn().mockResolvedValue({
      text: `${"body ".repeat(8000)}Received: February 1, 2024\nAccepted: May 1, 2024`,
    });
    vi.stubGlobal("Zotero", {
      PDFWorker: { getFullText },
    });
    const tail = await readAttachmentTailText({ id: 9 } as any);
    expect(getFullText).toHaveBeenCalledWith(9);
    expect(tail?.source).toBe("pdf");
    expect(tail?.text).toContain("Received: February 1, 2024");
  });
});
