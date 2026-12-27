import { afterEach, describe, expect, it, vi } from "vitest";
import { checkIntegrityCoverage } from "./integrity-coverage";
import * as grants from "./open-access-grants";

const doi = "10.1234/a";
const other = "10.1234/b";
function mocks() {
  const oa = vi.spyOn(grants, "fetchOpenAlexMetadataByDOI").mockResolvedValue(null);
  const cr = vi.spyOn(grants, "fetchCrossrefWorkByDOI").mockResolvedValue(null);
  return { oa, cr };
}

afterEach(() => vi.restoreAllMocks());

describe("article integrity coverage", () => {
  it("does not send missing or invalid identifiers or turn failed searches into negative findings", async () => {
    const { oa, cr } = mocks();
    expect(grants.assessIntegrityRisk({}).level).toBe("unchecked");
    expect(await checkIntegrityCoverage("invalid")).toMatchObject({ coverage: "no-doi", assessment: { level: "unchecked" } });
    expect((await checkIntegrityCoverage(`${doi};10.1234/b`)).coverage).toBe("no-doi");
    expect((await checkIntegrityCoverage(`see ${doi}`)).coverage).toBe("no-doi");
    expect(oa).not.toHaveBeenCalled();
    expect(cr).not.toHaveBeenCalled();
    expect(await checkIntegrityCoverage(doi)).toMatchObject({ coverage: "unavailable", missing: ["openalex", "crossref"], assessment: { level: "unchecked" } });
  });

  it("requires a matching DOI and an explicit OpenAlex retraction flag", async () => {
    const { oa, cr } = mocks();
    oa.mockResolvedValueOnce({ doi, id: "W1" }).mockResolvedValueOnce({ is_retracted: true, doi: other });
    cr.mockResolvedValueOnce({ DOI: other }).mockResolvedValueOnce({ title: ["Wrong paper"] });
    for (let i = 0; i < 2; i++) {
      const result = await checkIntegrityCoverage(doi);
      expect(result.coverage).toBe("unavailable");
      expect(result.assessment.level).toBe("unchecked");
    }
  });

  it("retries the one missing source only and invalidates evidence after a DOI change", async () => {
    const { oa, cr } = mocks();
    oa.mockResolvedValue({ doi: "https://doi.org/10.1234/A", is_retracted: false });
    const partial = await checkIntegrityCoverage(doi);
    expect(partial).toMatchObject({ coverage: "partial", missing: ["crossref"], assessment: { level: "unchecked" } });
    cr.mockResolvedValue({ DOI: doi });
    const complete = await checkIntegrityCoverage("doi: 10.1234/A", undefined, partial);
    expect(complete).toMatchObject({ coverage: "complete", missing: [], assessment: { level: "clean" } });
    expect(oa).toHaveBeenCalledTimes(1);
    expect(cr).toHaveBeenCalledTimes(2);
    expect((await checkIntegrityCoverage(other, undefined, complete)).coverage).toBe("unavailable");
    expect(oa).toHaveBeenCalledTimes(2);
    expect(cr).toHaveBeenCalledTimes(3);
  });

  it("uses prefetch successes and failures without another Crossref request and keeps distinct notice types", async () => {
    const { oa, cr } = mocks();
    oa.mockResolvedValue({ doi, is_retracted: true });
    const partial = await checkIntegrityCoverage(doi, undefined, undefined, { crossref: null });
    expect(partial).toMatchObject({ coverage: "partial", assessment: { level: "retracted" } });
    const complete = await checkIntegrityCoverage(doi, undefined, partial, { crossref: {
      "DOI": doi,
      "updated-by": [{ DOI: other, type: "correction" }],
      "update-to": [{ DOI: "10.1234/original", type: "retraction" }],
    } });
    expect(complete.assessment.notices).toEqual([{ kind: "retracted" }, { kind: "correction", doi: other }]);
    expect(complete.assessment.relatedDOIs).toEqual([other]);
    expect(oa).toHaveBeenCalledTimes(1);
    expect(cr).not.toHaveBeenCalled();
  });

  it("propagates cancellation even if both requests resolved to null", async () => {
    const { oa } = mocks();
    const controller = new AbortController();
    oa.mockImplementation(async () => {
      controller.abort();
      return null;
    });
    await expect(checkIntegrityCoverage(doi, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });
});
