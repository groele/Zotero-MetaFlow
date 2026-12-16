import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveCreatorCandidatesByProfile } from "./creator-disambiguation-api";

describe("creator-disambiguation-api", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("issues zero network requests in local-only profile", async () => {
    const requestSpy = vi.fn();
    vi.stubGlobal("Zotero", {
      Prefs: { get: () => "" },
      HTTP: { request: requestSpy },
    });
    const res = await resolveCreatorCandidatesByProfile(
      { doi: "10.1038/nature14539", title: "Deep learning", creators: [{ firstName: "Y.", lastName: "LeCun" }] },
      "local-only",
    );
    expect(res).toEqual([]);
    expect(requestSpy).not.toHaveBeenCalled();
  });

  it("routes crossref, openalex, orcid, and auto profiles to their respective APIs", async () => {
    const urls: string[] = [];
    vi.stubGlobal("Zotero", {
      Prefs: { get: () => "" },
      HTTP: {
        request: async (_method: string, url: string) => {
          urls.push(url);
          if (url.includes("api.crossref.org")) {
            return {
              status: 200,
              responseText: JSON.stringify({
                message: {
                  author: [
                    { given: "Y.", family: "LeCun", ORCID: "https://orcid.org/0000-0002-1111-2222" },
                  ],
                },
              }),
            };
          }
          if (url.includes("api.openalex.org")) {
            return {
              status: 200,
              responseText: JSON.stringify({
                authorships: [
                  { author: { display_name: "Yann LeCun", orcid: "https://orcid.org/0000-0002-1111-2222" } },
                ],
              }),
            };
          }
          if (url.includes("pub.orcid.org")) {
            return {
              status: 200,
              responseText: JSON.stringify({
                name: {
                  "given-names": { value: "Yann André" },
                  "family-name": { value: "LeCun" },
                },
              }),
            };
          }
          return { status: 404, responseText: "{}" };
        },
      },
    });

    const query = { doi: "10.1038/nature14539", title: "Deep learning", creators: [{ firstName: "Y.", lastName: "LeCun" }] };

    const crossref = await resolveCreatorCandidatesByProfile(query, "crossref");
    expect(crossref[0]).toMatchObject({ firstName: "Y.", lastName: "LeCun", source: "crossref", orcid: "0000-0002-1111-2222" });

    const openalex = await resolveCreatorCandidatesByProfile(query, "openalex");
    expect(openalex[0]).toMatchObject({ firstName: "Yann", lastName: "LeCun", source: "openalex", orcid: "0000-0002-1111-2222" });

    const orcid = await resolveCreatorCandidatesByProfile(query, "orcid");
    expect(orcid[0]).toMatchObject({ firstName: "Yann André", lastName: "LeCun", source: "orcid", orcid: "0000-0002-1111-2222" });

    const auto = await resolveCreatorCandidatesByProfile(query, "auto");
    expect(auto[0]).toMatchObject({ firstName: "Yann", lastName: "LeCun", source: "openalex", orcid: "0000-0002-1111-2222" });
    expect(urls.some(u => u.includes("pub.orcid.org"))).toBe(true);
  });
});
