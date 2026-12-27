import type { AuthorStatRow } from "../../services/publication-timeline/author-stats-types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computeAuthorStats } from "../../services/publication-timeline/author-stats";
import { dashboardData } from "../../services/publication-timeline/dashboard-data";
import { bylineLabel, filterAuthors, identityStatus, renderByline } from "./author-filter";
import { FakeDocument, FakeNode } from "./journal-period-fixtures";
import { drillScopedKeys, syncFallbackScope } from "./timeline-dashboard-author-panels";
import { renderAuthorsSection } from "./timeline-dashboard-authors";

vi.mock("../../utils/locale", () => ({ getString: (key: string) => key }));
vi.mock("../../services/preferences/prefs", () => ({ getPref: (_key: string, fallback: unknown) => fallback }));

function people() {
  const row = computeAuthorStats([{
    itemKey: "K1",
    journal: "Materials Letters",
    year: "2024",
    span: null,
    creators: [{ firstName: "José", lastName: "Núñez" }],
  }]).authors[0];
  const verified: AuthorStatRow = {
    ...row,
    key: "jose nunez##A12345",
    displayName: "José Núñez · A12345",
    affiliations: ["Universität Zürich"],
    identityEvidence: {
      status: "verified",
      orcid: "0000-0002-1825-0097",
      openAlexId: "A12345",
      aliases: ["José Núñez", "J. Nunez"],
      reasons: [],
      linkedPapers: 1,
    },
  };
  const name: AuthorStatRow = { ...row, key: "local", displayName: "Eva James", identityEvidence: undefined };
  const review: AuthorStatRow = {
    ...row,
    key: "jose nunez##?",
    displayName: "José Núñez · ?",
    identityEvidence: { status: "review", orcid: null, openAlexId: null, aliases: ["José Núñez"], reasons: ["unresolved"], linkedPapers: 0 },
  };
  return [verified, name, review];
}

const entries = ["K1", "K2"].map(itemKey => ({
  itemKey,
  libraryID: 1,
  journalTitle: "Nature",
  key: `1:${itemKey}`,
  itemType: "journalArticle",
  manual: { received: "2024-01-01", accepted: "2024-01-16", updatedAt: 1 },
}));

function host() {
  vi.stubGlobal("Zotero", {
    Libraries: { get: () => ({ name: "Library" }) },
    Items: {
      getByLibraryAndKey: (libraryID: number, key: string) => ({
        libraryID,
        key,
        itemType: "journalArticle",
        getField: () => "",
        getCreators: () => [key === "K1" ? { firstName: "José", lastName: "Núñez" } : { firstName: "Eva", lastName: "James" }],
      }),
    },
  });
}

describe("author evidence filters", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("counts after search and role constraints but before the evidence facet, without merging namesakes", () => {
    const authors = people();
    expect(filterAuthors(authors, "", "all", 1, "all").counts).toEqual({ all: 3, verified: 1, name: 1, review: 1 });
    const result = filterAuthors(authors, "jose nunez", "solo", 1, "review");
    expect(result.counts).toEqual({ all: 2, verified: 1, name: 0, review: 1 });
    expect(result.filtered).toEqual([authors[2]]);
    expect(filterAuthors(authors, "", "corresponding", 1, "all").counts.all).toBe(0);
    expect(filterAuthors(authors, "", "all", 2, "all").counts.all).toBe(0);
    expect(identityStatus(authors[1])).toBe("name");
    expect(identityStatus({ ...authors[2], identityEvidence: undefined })).toBe("review");
  });

  it("matches aliases, accents, institutions, journal titles, bare IDs and canonical URLs locally", () => {
    const authors = people();
    for (const term of ["J. Nunez", "José Zürich", "univerSITAT zurich", "OpenAlex A12345", "https://openalex.org/A12345", "https://orcid.org/0000-0002-1825-0097", "0000000218250097", "0000 0002 1825 0097", "Materials Zurich"]) {
      expect(filterAuthors(authors, term, "all", 1, "all").filtered, term).toEqual([authors[0]]);
    }
    expect(filterAuthors(authors, "ORCID", "all", 1, "name").filtered).toEqual([]);
  });

  it("labels the byline once and keeps alternate identifiers, names and affiliations available", () => {
    const [verified, , review] = people();
    const element = new FakeNode("span", new FakeDocument());
    renderByline(element as unknown as HTMLElement, verified);
    expect(element.querySelector(".author-filter-name")?.textContent).toBe("José Núñez");
    expect(element.querySelector(".author-filter-evidence")?.textContent).toBe("ORCID 0000-0002-1825-0097");
    expect(element.querySelector(".author-filter-byline")?.title).toContain("OpenAlex A12345");
    expect(element.querySelector(".author-filter-byline")?.title).toContain("Universität Zürich");
    expect(bylineLabel(review)).toMatchObject({ name: "José Núñez", compact: "José Núñez · author-filter-review" });
  });

  it("does not bring stale timeline evidence into an author drill after a DOI or library mismatch", () => {
    host();
    const rows = dashboardData(entries, 1).rows;
    const scope = syncFallbackScope(1, rows);
    const [first, second] = scope.papers;
    const stale = { ...first, hasTimeline: false };
    const otherLibrary = { ...rows[1], entry: { ...rows[1].entry, libraryID: 2 } };
    const drill = vi.fn();
    drillScopedKeys(["K1", "K2", "K1", "out"], "sample", new Map([["K1", rows[0]], ["K2", otherLibrary], ["out", rows[0]]]), new Map([["K1", stale], ["K2", second]]), drill);
    const matched = drill.mock.calls[0][0] as typeof rows;
    expect(matched.map(row => [row.entry.libraryID, row.entry.itemKey, row.span, row.source])).toEqual([
      [1, "K1", null, "unknown"],
      [1, "K2", null, "unknown"],
    ]);
  });

  it("isolates panel searches, suppresses mismatched exports, and keeps the author reset reachable", async () => {
    host();
    const body = new FakeNode("div", new FakeDocument());
    const exported = vi.fn();
    renderAuthorsSection(body as unknown as HTMLElement, 1, dashboardData(entries, 1).rows, String, vi.fn(), exported, new Map());
    const input = body.querySelector("input")!;
    const button = (key: string) => body.querySelectorAll("button").find(node => node.textContent === `quick-${key}`)!;
    input.value = "jose";
    input.oninput!();
    expect(exported.mock.calls.at(-1)?.[0].rows).toHaveLength(1);
    const name = body.querySelectorAll(".author-filter-option").find(node => node.dataset.identity === "name")!;
    expect(name.querySelector("strong")?.textContent).toBe("1");
    await name.click();
    expect(name.getAttribute("aria-pressed")).toBe("true");
    await button("authorPanelJournals").click();
    expect(exported).toHaveBeenLastCalledWith(null);
    expect(body.querySelector(".author-filter-row")?.hidden).toBe(true);
    expect(input.value).toBe("");
    input.value = "Nature";
    input.oninput!();
    await button("authorPanelAuthors").click();
    expect(input.value).toBe("jose");
    expect(body.querySelector(".author-filter-row")?.hidden).toBe(false);
    expect(name.getAttribute("aria-pressed")).toBe("true");
    input.value = "none";
    input.oninput!();
    expect(body.querySelector(".author-empty-box")?.hidden).toBe(false);
    expect(body.querySelector(".author-vis-grid")?.hidden).toBe(true);
    await button("authorResetFilters").click();
    expect(exported.mock.calls.at(-1)?.[0].rows).toHaveLength(2);
    expect(body.ownerDocument.activeElement).toBe(input);
    const sort = body.querySelector(".author-filter-sort")!;
    expect(sort.tagName).toBe("BUTTON");
    expect(sort.parentElement?.getAttribute("aria-sort")).toBe("descending");
    await sort.click();
    expect(sort.parentElement?.getAttribute("aria-sort")).toBe("ascending");
  });
});
