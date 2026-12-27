import type { ScopedAuthorPaper } from "../../services/authors/author-scope-loader";
import type { ResearchMetadataExtraction } from "../../services/metadata/research-metadata";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareAuthorIdentities } from "../../services/authors/analysis-identities";
import { computeAuthorStats } from "../../services/publication-timeline/author-stats";
import { matchLibraryWorks, renderLibraryWorks } from "./author-library-works";
import { FakeDocument, FakeNode } from "./journal-period-fixtures";

const cached = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<ResearchMetadataExtraction | null>>());
vi.mock("../../services/authors/author-attribution", async (original) => {
  const actual = await original<typeof import("../../services/authors/author-attribution")>();
  return { ...actual, readCachedOpenAlexResearchByDOI: cached };
});
vi.mock("../../services/preferences/prefs", () => ({ getPref: (_: string, fallback: unknown) => fallback }));
vi.mock("../../utils/locale", () => ({ getString: (key: string) => key }));

function paper(itemKey: string, authorID = "", firstName = "Wei", year = "2025"): ScopedAuthorPaper {
  const name = `${firstName} Zhang`;
  const doi = authorID ? `10.1000/${itemKey.toLowerCase()}` : undefined;
  const metadata: ResearchMetadataExtraction | null = doi
    ? {
        doi,
        source: "OpenAlex",
        verifiedAuthorCount: 1,
        totalOpenAlexAuthors: 1,
        correspondingAuthors: [],
        authors: [{
          name,
          matchedCreator: name,
          matchedCreatorIndex: 0,
          openAlexID: authorID,
          position: 0,
          authorCount: 1,
          isCorresponding: false,
          explicitCorresponding: false,
          affiliations: [],
        }],
      }
    : null;
  return {
    itemKey,
    libraryID: 3,
    doi,
    title: `Title ${itemKey}`,
    journal: "Nature",
    year,
    yearSource: "item-date",
    span: null,
    hasTimeline: false,
    creators: [{ firstName, lastName: "Zhang" }],
    researchMetadata: metadata,
  };
}

function preparedScope(papers: ScopedAuthorPaper[]) {
  const prepared = prepareAuthorIdentities(papers);
  const author = computeAuthorStats(papers, undefined, prepared).authors[0];
  return { author, evidence: new Map(prepared.map(row => [row.paper.itemKey, row])) };
}

function mount(papers: ScopedAuthorPaper[], full = papers) {
  const { author, evidence } = preparedScope(papers);
  const items = full.map((data, index) => ({
    libraryID: data.libraryID,
    key: data.itemKey,
    id: index + 1,
    itemType: "journalArticle",
    getCreators: () => data.creators,
    getField: (field: string) => ({
      title: data.title || "Recovered title",
      DOI: data.doi,
      date: data.year,
      publicationTitle: data.journal,
    } as Record<string, string | undefined>)[field] || "",
  }));
  const getAll = vi.fn(async () => items);
  const selectItem = vi.fn();
  const getByLibraryAndKey = vi.fn((libraryID: number, key: string) => items.find(item => item.libraryID === libraryID && item.key === key));
  const getByLibraryAndKeyAsync = vi.fn(async (libraryID: number, key: string) => getByLibraryAndKey(libraryID, key));
  vi.stubGlobal("Zotero", {
    Items: { getAll, getByLibraryAndKey, getByLibraryAndKeyAsync },
    getMainWindow: () => ({ ZoteroPane: { selectItem }, Zotero_Tabs: { select: vi.fn() } }),
  });
  cached.mockImplementation(async doi => full.find(item => item.doi === doi)?.researchMetadata || null);
  const body = new FakeNode("div", new FakeDocument());
  const drill = vi.fn();
  const controller = new AbortController();
  renderLibraryWorks(body as unknown as HTMLElement, author, evidence, drill, controller.signal);
  const find = (cls: string) => body.querySelector(`.author-library-${cls}`)!;
  const rows = () => body.querySelectorAll(".author-library-row");
  return { getAll, selectItem, getByLibraryAndKeyAsync, body, drill, controller, find, rows, items };
}

describe("local author works", () => {
  afterEach(() => {
    cached.mockReset();
    vi.unstubAllGlobals();
  });

  it("uses a stable ID across filters, separates namesakes and rejects contradictory or duplicate identifiers", () => {
    const seed = paper("One", "A10");
    const { author, evidence } = preparedScope([seed]);
    const matches = matchLibraryWorks(author, evidence, prepareAuthorIdentities([
      seed,
      paper("Same", "A10", "W."),
      paper("Same", "A10", "W."),
      paper("Other", "A11"),
      paper("Unknown"),
    ]));
    expect(matches.map(work => [work.paper.itemKey, work.kind])).toEqual([["One", "current"], ["Same", "linked"], ["Unknown", "candidate"]]);
    const conflicts = matchLibraryWorks(author, evidence, prepareAuthorIdentities([seed, paper("Wrong", "A10", "Alan")]));
    expect(conflicts.map(work => work.paper.itemKey)).toEqual(["One"]);
  });

  it("does not upgrade a name-only group when another collection contains an ID for that name", () => {
    const seed = paper("Local");
    const { author, evidence } = preparedScope([seed]);
    const expanded = matchLibraryWorks(author, evidence, prepareAuthorIdentities([seed, paper("Remote", "A21")]));
    expect(expanded.map(work => work.kind)).toEqual(["current", "candidate"]);
  });

  it("does not trust a key from another library or a newly assigned DOI as the old record", async () => {
    const seed = paper("Local");
    const { author, evidence } = preparedScope([seed]);
    const changed = paper("Local", "A21");
    expect(matchLibraryWorks(author, evidence, prepareAuthorIdentities([changed])).map(work => work.kind)).toEqual(["candidate"]);
    const otherLibrary = { ...seed, libraryID: 8 };
    expect(matchLibraryWorks(author, evidence, prepareAuthorIdentities([otherLibrary]))).toEqual([]);
    const { find, selectItem } = mount([seed], [changed]);
    await find("title").click();
    await vi.waitFor(() => expect(find("count").textContent).toBe("author-library-stale"));
    expect(selectItem).not.toHaveBeenCalled();
  });

  it("matches a pasted DOI resolver URL and typographic title without widening the selected scope", () => {
    const seed = paper("Seed", "A12");
    seed.title = "García · ReS₂ under in‑plane strain";
    const { body, rows, getAll } = mount([seed, paper("SeedExtra", "A12")]);
    const search = body.querySelector("input")!;
    search.value = "https://doi.org/10.1000/SEED";
    search.oninput!();
    expect(rows()).toHaveLength(1);
    search.value = "https://doi.org/10.1000/SEED Garcia ReS2 in-plane";
    search.oninput!();
    expect(rows()).toHaveLength(1);
    expect(getAll).not.toHaveBeenCalled();
  });

  it("keeps the initial page local and supports pagination, year filtering, recovered titles and scoped drill", async () => {
    const data = Array.from({ length: 23 }, (_, i) => paper(`K${i}`, "", "Wei", i ? "2025" : ""));
    data[0].title = "";
    const { body, find, rows, drill, getAll } = mount(data);
    expect(rows()).toHaveLength(20);
    expect(getAll).not.toHaveBeenCalled();
    expect(cached).not.toHaveBeenCalled();
    await find("more").click();
    expect(rows()).toHaveLength(23);
    expect(find("more").hidden).toBe(true);
    const search = body.querySelector("input")!;
    search.value = "Recovered";
    search.oninput!();
    expect(rows()).toHaveLength(1);
    expect(find("title").textContent).toBe("Recovered title");
    search.value = "";
    find("year").value = "?";
    find("year").onchange!();
    await find("inspect").click();
    expect(drill.mock.calls[0][0]).toEqual(["K0"]);
    expect(getAll).not.toHaveBeenCalled();
  });

  it("loads the library only on request, excludes foreign libraries and locates out-of-scope items directly", async () => {
    const seed = paper("A", "A11");
    const foreign = { ...paper("D", "A11"), libraryID: 7 };
    const { find, rows, drill, getAll, selectItem } = mount([seed], [seed, paper("B", "A11", "Wei", "2026"), paper("C"), foreign]);
    await find("whole").click();
    await vi.waitFor(() => expect(find("whole").getAttribute("aria-pressed")).toBe("true"));
    expect(getAll).toHaveBeenCalledWith(3, true, false, true);
    expect(rows().map(row => row.dataset.kind)).toEqual(["linked", "current"]);
    expect(find("inspect").hidden).toBe(true);
    await find("title").click();
    expect(selectItem).toHaveBeenCalledWith(2);
    expect(drill).not.toHaveBeenCalled();
    await find("candidates").click();
    expect(rows().map(row => row.dataset.kind)).toEqual(["candidate"]);
    expect(find("note").textContent).toBe("author-library-caution");
    await find("current").click();
    await find("whole").click();
    expect(getAll).toHaveBeenCalledOnce();
    expect(cached).toHaveBeenCalledTimes(2);
  });

  it("drops late library loads after scope changes and late navigation after the profile closes", async () => {
    const { find, rows, getAll, controller, getByLibraryAndKeyAsync, selectItem, items } = mount([paper("A")]);
    let resolve!: (loaded: typeof items) => void;
    getAll.mockImplementationOnce(() => new Promise((done) => {
      resolve = done;
    }));
    await find("whole").click();
    await find("current").click();
    resolve(items);
    await new Promise(done => setTimeout(done, 0));
    expect(find("current").getAttribute("aria-pressed")).toBe("true");
    expect(rows()).toHaveLength(1);
    let finish!: (item: typeof items[number]) => void;
    getByLibraryAndKeyAsync.mockImplementationOnce(() => new Promise((done) => {
      finish = done;
    }));
    await find("title").click();
    controller.abort();
    finish(items[0]);
    await new Promise(done => setTimeout(done, 0));
    expect(selectItem).not.toHaveBeenCalled();
  });

  it("does not guess a common library for scans or batch drills when libraries differ", async () => {
    const foreign = { ...paper("B"), libraryID: 8 };
    const { find, getAll, drill } = mount([paper("A"), foreign]);
    await find("whole").click();
    expect(find("whole").disabled).toBe(true);
    expect(getAll).not.toHaveBeenCalled();
    expect(find("inspect").hidden).toBe(true);
    await find("inspect").click();
    expect(drill).not.toHaveBeenCalled();
  });

  it("keeps year choices separate between scopes and cancels a late title lookup when the filter changes", async () => {
    const { find, items, getByLibraryAndKeyAsync, selectItem } = mount([paper("A")]);
    find("year").value = "2025";
    find("year").onchange!();
    await find("whole").click();
    await vi.waitFor(() => expect(find("whole").getAttribute("aria-pressed")).toBe("true"));
    expect(find("year").value).toBe("");
    await find("current").click();
    expect(find("year").value).toBe("2025");
    let finish!: (item: typeof items[number]) => void;
    getByLibraryAndKeyAsync.mockImplementationOnce(() => new Promise((done) => {
      finish = done;
    }));
    await find("title").click();
    find("year").value = "";
    find("year").onchange!();
    finish(items[0]);
    await new Promise(done => setTimeout(done, 0));
    expect(selectItem).not.toHaveBeenCalled();
  });

  it("stops before reading local caches when the library panel is hidden during a scan", async () => {
    const { find, body, items, getAll } = mount([paper("A", "A10")]);
    let finish!: (loaded: typeof items) => void;
    getAll.mockImplementationOnce(() => new Promise((done) => {
      finish = done;
    }));
    await find("whole").click();
    body.hidden = true;
    finish(items);
    await vi.waitFor(() => expect(find("whole").disabled).toBe(false));
    body.hidden = false;
    expect(find("current").getAttribute("aria-pressed")).toBe("true");
    expect(cached).not.toHaveBeenCalled();
  });

  it("recovers from a failed scan and refuses to open a record whose DOI changed", async () => {
    const { find, getAll, items, selectItem } = mount([paper("A", "A10")]);
    getAll.mockRejectedValueOnce(new Error("local read failure"));
    await find("whole").click();
    await vi.waitFor(() => expect(find("count").textContent).toBe("author-library-failed"));
    expect(find("whole").disabled).toBe(false);
    items[0].getField = () => "10.9999/replaced";
    await find("title").click();
    await vi.waitFor(() => expect(find("count").textContent).toBe("author-library-stale"));
    expect(selectItem).not.toHaveBeenCalled();
  });
});
