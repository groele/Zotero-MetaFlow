import { describe, expect, it } from "vitest";
import { cleanTrackingUrl } from "./correct-url-clean";

describe("correct-url-clean", () => {
  it("strips tracking query parameters while keeping scientific query params and anchors", () => {
    expect(cleanTrackingUrl("https://www.nature.com/articles/s41586-024-00001-x?utm_source=twitter&utm_medium=social&fbclid=abc123"))
      .toBe("https://www.nature.com/articles/s41586-024-00001-x");
    expect(cleanTrackingUrl("https://pubmed.ncbi.nlm.nih.gov/12345678/?term=CRISPR&gclid=xyz#abstract"))
      .toBe("https://pubmed.ncbi.nlm.nih.gov/12345678/?term=CRISPR#abstract");
  });

  it("leaves clean URLs and non-HTTP schemes untouched", () => {
    expect(cleanTrackingUrl("https://arxiv.org/abs/2403.12345")).toBe("https://arxiv.org/abs/2403.12345");
    expect(cleanTrackingUrl("zotero://select/items/1_ABC")).toBe("zotero://select/items/1_ABC");
  });

  it("strips scholarly publisher campaign and newsletter tracking parameters", () => {
    expect(cleanTrackingUrl("https://link.springer.com/article/10.1007/s00000?wt_mc=alerts&dgcid=email&cmpid=123&elqTrackId=abc"))
      .toBe("https://link.springer.com/article/10.1007/s00000");
  });
});
