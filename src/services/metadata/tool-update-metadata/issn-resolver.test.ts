import { afterEach, describe, expect, it, vi } from "vitest";
import * as http from "../../../utils/http";
import { CompleteMissingISSN } from "./complete-issn";
import { clearISSNResolutionAttempts, fetchISSNFromCrossref, fetchISSNFromOpenAlex, markISSNResolutionAttempted, normalizeISSN, resolveMissingISSN, wasISSNResolutionAttempted } from "./issn-resolver";

afterEach(() => {
  clearISSNResolutionAttempts();
  vi.restoreAllMocks();
});

describe("issn-resolver", () => {
  describe("normalizeISSN", () => {
    it("normalizes unhyphenated 8-digit ISSN", () => {
      expect(normalizeISSN("13596454")).toBe("1359-6454");
    });

    it("keeps already hyphenated valid ISSN", () => {
      expect(normalizeISSN("1359-6454")).toBe("1359-6454");
    });

    it("uppercases check character X", () => {
      expect(normalizeISSN("2434561x")).toBe("2434-561X");
      expect(normalizeISSN("2434-561x")).toBe("2434-561X");
    });

    it("handles surrounding whitespaces", () => {
      expect(normalizeISSN("  1359-6454  ")).toBe("1359-6454");
    });

    it("returns undefined for invalid ISSN values", () => {
      expect(normalizeISSN("")).toBeUndefined();
      expect(normalizeISSN(undefined)).toBeUndefined();
      expect(normalizeISSN(12345678 as any)).toBeUndefined();
      expect(normalizeISSN("1234")).toBeUndefined();
      expect(normalizeISSN("123456789")).toBeUndefined();
      expect(normalizeISSN("not-an-issn")).toBeUndefined();
    });
  });

  describe("aPI resolvers", () => {
    it("fetches ISSN from OpenAlex via DOI", async () => {
      vi.spyOn(http, "requestCachedGET").mockResolvedValueOnce({
        status: 200,
        response: JSON.stringify({
          doi: "https://doi.org/10.1016/j.actamat.2023.118944",
          primary_location: {
            source: {
              issn_l: "1359-6454",
              issn: ["1359-6454", "1873-2453"],
            },
          },
        }),
      } as any);

      const issn = await fetchISSNFromOpenAlex({ doi: "10.1016/j.actamat.2023.118944" });
      expect(issn).toBe("1359-6454");
      expect(http.requestCachedGET).toHaveBeenCalledWith(
        "https://api.openalex.org/works/https://doi.org/10.1016%2Fj.actamat.2023.118944",
        expect.anything(),
        undefined,
      );
    });

    it("skips duplicate ISSN network lookups in CompleteMissingISSN when inspectMetadata already attempted the same item and fields", async () => {
      expect(CompleteMissingISSN.id).toBe("tool-complete-issn");
      vi.stubGlobal("ztoolkit", { ExtraField: { getExtraField: () => "" } });
      vi.stubGlobal("addon", { data: { config: { addonRef: "metaref" } }, locale: { current: { "journal-issn-unresolved": "journal-issn-unresolved" } } });
      const item = {
        getField: (field: string) => field === "DOI" ? "10.1016/j.actamat.2023.118944" : field === "publicationTitle" ? "Acta Materialia" : "",
        setField: vi.fn(),
      } as unknown as Zotero.Item;
      markISSNResolutionAttempted(item, "10.1016/j.actamat.2023.118944", "Acta Materialia");
      expect(wasISSNResolutionAttempted(item, "10.1016/j.actamat.2023.118944", "Acta Materialia")).toBe(true);
      expect(wasISSNResolutionAttempted(item, "10.1016/j.actamat.2023.118944", "Different Journal")).toBe(false);

      const spyService = vi.spyOn(http, "requestServiceGET");
      const spyCached = vi.spyOn(http, "requestCachedGET");
      const report = vi.fn();
      await CompleteMissingISSN.apply({ item, options: undefined, report, debug: vi.fn() });
      expect(spyService).not.toHaveBeenCalled();
      expect(spyCached).not.toHaveBeenCalled();
      expect(report).toHaveBeenCalledWith(expect.objectContaining({ level: "warning", field: "ISSN", code: "issn-unresolved" }));
      vi.unstubAllGlobals();
    });

    it("fetches ISSN from OpenAlex via publicationTitle when DOI is absent", async () => {
      vi.spyOn(http, "requestCachedGET").mockResolvedValueOnce({
        status: 200,
        response: JSON.stringify({
          results: [
            {
              display_name: "Nature",
              issn_l: "0028-0836",
              issn: ["0028-0836", "1476-4687"],
            },
          ],
        }),
      } as any);

      const issn = await fetchISSNFromOpenAlex({ publicationTitle: "Nature" });
      expect(issn).toBe("0028-0836");
    });

    it("fetches ISSN from Crossref via DOI using shared crossref service cache", async () => {
      vi.spyOn(http, "requestServiceGET").mockResolvedValueOnce({
        status: 200,
        response: JSON.stringify({
          message: {
            DOI: "10.1016/j.actamat.2023.118944",
            ISSN: ["1359-6454"],
          },
        }),
      } as any);

      const issn = await fetchISSNFromCrossref({ doi: "10.1016/j.actamat.2023.118944" });
      expect(issn).toBe("1359-6454");
    });

    it("prefers Crossref DOI evidence and uses a valid singleton URL", async () => {
      const request = vi.spyOn(http, "requestServiceGET").mockResolvedValueOnce({ status: 200, response: JSON.stringify({ message: { DOI: "10.1038/nature12345", ISSN: ["0028-0836"] } }) } as any);
      expect(await resolveMissingISSN({ doi: "10.1038/nature12345" })).toEqual({ issn: "0028-0836", source: "Crossref" });
      expect(request).toHaveBeenLastCalledWith("crossref", expect.not.stringContaining("?select"), expect.anything(), undefined);
    });

    it.each([undefined, "10.1234/unrelated"])("rejects Crossref ISSN without matching DOI evidence: %s", async (doi) => {
      vi.spyOn(http, "requestServiceGET").mockResolvedValueOnce({ status: 200, response: JSON.stringify({ message: { DOI: doi, ISSN: ["0028-0836"] } }) } as any);
      expect(await fetchISSNFromCrossref({ doi: "10.1038/test" })).toBeUndefined();
    });

    it.each([undefined, "https://doi.org/10.1234/unrelated"])("rejects OpenAlex ISSN without matching DOI evidence: %s", async (doi) => {
      vi.spyOn(http, "requestCachedGET").mockResolvedValueOnce({ status: 200, response: JSON.stringify({ doi, primary_location: { source: { issn_l: "0028-0836" } } }) } as any);
      expect(await fetchISSNFromOpenAlex({ doi: "10.1038/test" })).toBeUndefined();
    });

    it("rejects an unrelated top journal search hit", async () => {
      vi.spyOn(http, "requestCachedGET").mockResolvedValueOnce({ status: 200, response: JSON.stringify({ message: { items: [{ "container-title": ["Nature Medicine"], "ISSN": ["0028-0836"] }] } }) } as any);
      expect(await fetchISSNFromCrossref({ publicationTitle: "Nature" })).toBeUndefined();
    });

    it("finds an exact container match after a similar journal", async () => {
      vi.spyOn(http, "requestCachedGET").mockResolvedValueOnce({ status: 200, response: JSON.stringify({ message: { items: [
        { "container-title": ["Nature Medicine"], "ISSN": ["0028-0836"] },
        { "container-title": ["Nature"], "ISSN": ["invalid", "0028-0836"] },
      ] } }) } as any);
      expect(await fetchISSNFromCrossref({ publicationTitle: "Nature" })).toBe("0028-0836");
    });

    it("propagates cancellation rather than falling back", async () => {
      const controller = new AbortController();
      vi.spyOn(http, "requestServiceGET").mockImplementationOnce(async () => {
        controller.abort();
        throw new Error("cancelled");
      });
      await expect(resolveMissingISSN({ doi: "10.1038/test", signal: controller.signal })).rejects.toThrow();
    });

    it("normalizes publicationTitle casing and whitespace when querying OpenAlex and Crossref", async () => {
      const spy = vi.spyOn(http, "requestCachedGET").mockResolvedValue({
        status: 200,
        response: JSON.stringify({
          results: [{ display_name: "Nature Communications", issn_l: "2041-1723" }],
          message: { items: [{ "container-title": ["Nature Communications"], "ISSN": ["2041-1723"] }] },
        }),
      } as any);

      expect(await fetchISSNFromOpenAlex({ publicationTitle: "  Nature   Communications  " })).toBe("2041-1723");
      expect(spy).toHaveBeenLastCalledWith(
        "https://api.openalex.org/sources?search=nature%20communications&per-page=5&select=display_name,issn_l,issn",
        expect.anything(),
        undefined,
      );

      expect(await fetchISSNFromCrossref({ publicationTitle: "  NATURE   COMMUNICATIONS  " })).toBe("2041-1723");
      expect(spy).toHaveBeenLastCalledWith(
        "https://api.crossref.org/works?query.container-title=nature%20communications&filter=type:journal-article&rows=5&select=container-title,ISSN,issn-type",
        expect.anything(),
        undefined,
      );
    });
  });
});
