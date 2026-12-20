import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRequestCache } from "../../../services/network/http";
import { getEnabledOnlineEnrichmentRules, hasEnabledOnlineEnrichmentExtras } from "../../../workflows/execution/enrichment-extras";
import { ToolEnrichOAGrants } from "./tool-enrich-oa-grants";

function stubZoteroEnv(options: {
  prefs?: Record<string, unknown>;
  openAlexBody?: Record<string, unknown>;
}) {
  const prefs = options.prefs || {};
  const httpSpy = vi.fn(async (_method: string, url: string) => {
    if (url.includes("api.openalex.org")) {
      return {
        status: 200,
        responseText: JSON.stringify(options.openAlexBody || {}),
      };
    }
    return { status: 404, responseText: "{}" };
  });

  vi.stubGlobal("Zotero", {
    Prefs: {
      get: (key: string) => {
        const clean = key.replace(/^extensions\.zotero\.metaflow\./, "");
        return prefs[clean];
      },
    },
    HTTP: {
      request: httpSpy,
    },
  });

  vi.stubGlobal("addon", {
    data: {
      config: { addonRef: "metaref" },
      locale: {
        current: {
          formatMessagesSync: (reqs: Array<{ id: string; args?: Record<string, unknown> }>) =>
            reqs.map(({ id, args }) => ({
              value: `${id}:${JSON.stringify(args || {})}`,
            })),
        },
      },
    },
  });

  return { httpSpy };
}

function createMockItem(initial: {
  DOI?: string;
  publicationTitle?: string;
  ISSN?: string;
  extra?: string;
  creators?: Array<{ creatorType?: string; firstName?: string; lastName?: string; name?: string }>;
}) {
  const fields: Record<string, string> = {
    DOI: initial.DOI || "",
    publicationTitle: initial.publicationTitle || "",
    ISSN: initial.ISSN || "",
    extra: initial.extra || "",
  };
  const tags = new Set<string>();
  const setField = vi.fn((field: string, value: string) => {
    fields[field] = value;
  });
  const addTag = vi.fn((tag: string) => tags.add(tag));
  const item: any = {
    id: 501,
    itemType: "journalArticle",
    getField: (field: string) => fields[field] || "",
    setField,
    getCreators: () => initial.creators || [],
    hasTag: (tag: string) => tags.has(tag),
    addTag,
  };
  return { item, fields, tags, setField, addTag };
}

describe("toolEnrichOAGrants integrated OpenAlex vertical slice", () => {
  afterEach(() => {
    clearRequestCache();
    vi.unstubAllGlobals();
  });

  it("emits read-only localized journal entity and research reports from one OpenAlex request without new Zotero field writes", async () => {
    const doi = "10.1038/s41586-025-10001-1";
    const { httpSpy } = stubZoteroEnv({
      prefs: {
        "subsystem.enrichment": true,
        "metadata.oa.writeStatus": false,
        "metadata.grants.writeFunding": false,
      },
      openAlexBody: {
        id: "https://openalex.org/W999",
        doi: `https://doi.org/${doi}`,
        title: "Integrated Vertical Slice Study",
        open_access: { is_oa: true, oa_status: "gold", oa_url: "https://example.org/oa" },
        grants: [{ funder_display_name: "NSFC", award_id: "62400001" }],
        primary_location: {
          source: {
            id: "https://openalex.org/S137773608",
            display_name: "Nature",
            type: "journal",
            issn_l: "0028-0836",
            issn: ["0028-0836", "1476-4687"],
          },
        },
        authorships: [
          {
            author_position: "first",
            is_corresponding: false,
            author: { id: "https://openalex.org/A1", display_name: "Alice Smith" },
            institutions: [{ display_name: "MIT", country_code: "US" }],
          },
          {
            author_position: "middle",
            is_corresponding: true,
            author: { id: "https://openalex.org/A2", display_name: "Bo Chen" },
            institutions: [{ display_name: "Tsinghua University", country_code: "CN" }],
          },
          {
            author_position: "last",
            is_corresponding: true,
            author: { id: "https://openalex.org/A3", display_name: "Clara Diaz" },
            institutions: [{ display_name: "ETH Zurich", country_code: "CH" }],
          },
        ],
      },
    });

    const { item, setField, addTag } = createMockItem({
      DOI: doi,
      publicationTitle: "Nature",
      ISSN: "1476-4687",
      extra: "Manual note: keep",
      creators: [
        { creatorType: "author", firstName: "Alice", lastName: "Smith" },
        { creatorType: "author", firstName: "Bo", lastName: "Chen" },
        { creatorType: "author", firstName: "Clara", lastName: "Diaz" },
      ],
    });
    const reports: Array<{ level?: string; code?: string; message: string }> = [];

    await ToolEnrichOAGrants.apply({
      item,
      options: {},
      signal: new AbortController().signal,
      debug: () => {},
      report: info => reports.push(info),
    });

    // Exactly one OpenAlex request, zero writes to Zotero fields for journal/research info.
    expect(httpSpy).toHaveBeenCalledTimes(1);
    expect(setField).not.toHaveBeenCalled();
    expect(addTag).not.toHaveBeenCalled();

    const journalReport = reports.find(r => r.code === "journal-entity-standardized");
    expect(journalReport?.level).toBe("info");
    expect(journalReport?.message).toContain("metaref-journal-entity-report");
    expect(journalReport?.message).toContain("ISSN-L: 0028-0836");
    expect(journalReport?.message).toContain("Print/eISSN: 0028-0836, 1476-4687");

    const researchReport = reports.find(r => r.code === "research-metadata-summary");
    expect(researchReport?.level).toBe("info");
    expect(researchReport?.message).toContain("metaref-research-metadata-report");
    expect(researchReport?.message).toContain("Bo Chen (Tsinghua University)");
    expect(researchReport?.message).toContain("Clara Diaz (ETH Zurich)");
    expect(researchReport?.message).toContain("Alice Smith (MIT)");
  });

  it("warns on cross-journal mismatch and preserves existing ISSN and publicationTitle without overwriting", async () => {
    const doi = "10.1038/s41586-025-10002-2";
    stubZoteroEnv({
      prefs: {
        "subsystem.enrichment": true,
        "metadata.oa.writeStatus": false,
        "metadata.grants.writeFunding": false,
      },
      openAlexBody: {
        id: "https://openalex.org/W1000",
        doi: `https://doi.org/${doi}`,
        primary_location: {
          source: {
            display_name: "Nature",
            type: "journal",
            issn_l: "0028-0836",
            issn: ["0028-0836", "1476-4687"],
          },
        },
        authorships: [],
      },
    });

    const { item, fields, setField } = createMockItem({
      DOI: doi,
      publicationTitle: "Science",
      ISSN: "0036-8075",
    });
    const reports: Array<{ level?: string; code?: string; message: string }> = [];

    await ToolEnrichOAGrants.apply({
      item,
      options: {},
      signal: new AbortController().signal,
      debug: () => {},
      report: info => reports.push(info),
    });

    expect(setField).not.toHaveBeenCalled();
    expect(fields.ISSN).toBe("0036-8075");
    expect(fields.publicationTitle).toBe("Science");
    const mismatch = reports.find(r => r.code === "journal-entity-mismatch");
    expect(mismatch?.level).toBe("warning");
    expect(mismatch?.message).toContain("metaref-journal-entity-mismatch-report");
  });

  it("respects disabled switches with zero implicit network requests", async () => {
    const { httpSpy } = stubZoteroEnv({
      prefs: {
        "subsystem.enrichment": false,
        "workflow.enrichOAGrantsOnUpdate": false,
      },
    });

    expect(hasEnabledOnlineEnrichmentExtras()).toBe(false);
    expect(getEnabledOnlineEnrichmentRules()).toEqual([]);

    const { item, setField } = createMockItem({
      DOI: "10.1038/s41586-025-10003-3",
      publicationTitle: "Nature",
      creators: [{ creatorType: "author", firstName: "Alice", lastName: "Smith" }],
    });
    const reports: unknown[] = [];

    await ToolEnrichOAGrants.apply({
      item,
      options: {},
      signal: new AbortController().signal,
      debug: () => {},
      report: info => reports.push(info),
    });

    expect(httpSpy).not.toHaveBeenCalled();
    expect(setField).not.toHaveBeenCalled();
    expect(reports).toEqual([]);
  });
});
