import type { ResearchMetadataExtraction } from "../../services/metadata/research-metadata";
import type { StoredTimelineEntry } from "../../services/publication-timeline/store";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractResearchMetadataFromOpenAlex } from "../../services/metadata/research-metadata";
import { dashboardData } from "../../services/publication-timeline/dashboard-data";
import { renderAuthorsSection } from "./timeline-dashboard-authors";

vi.mock("../../utils/locale", () => ({ getString: (id: string) => id }));
vi.mock("../../services/preferences/prefs", () => ({ getPref: (_key: string, fallback?: unknown) => fallback }));

const readCachedResearchSpy = vi.fn<(...args: any[]) => Promise<ResearchMetadataExtraction | null>>(async () => null);
vi.mock("../../services/authors/author-attribution", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/authors/author-attribution")>();
  return { ...actual, readCachedOpenAlexResearchByDOI: (...args: any[]) => readCachedResearchSpy(...args) };
});

class FakeNode {
  tagName: string;
  nodeType = 1;
  className = "";
  textContent = "";
  title = "";
  type = "";
  value = "";
  placeholder = "";
  hidden = false;
  disabled = false;
  isConnected = true;
  parentNode: FakeNode | null = null;
  ownerDocument: FakeDocument;
  children: FakeNode[] = [];
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  selectionStart: number | null = null;
  selectionEnd: number | null = null;
  style: Record<string, any> = { setProperty(k: string, v: string) { this[k] = v; } };
  onclick: (() => void) | null = null;
  oninput: (() => void) | null = null;
  onchange: (() => void) | null = null;
  private listeners = new Map<string, Array<(e?: any) => void>>();

  constructor(tag: string, doc: FakeDocument) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = doc;
  }

  append(...nodes: Array<FakeNode | string>) {
    for (const n of nodes) {
      if (typeof n === "string") {
        this.textContent += n;
      }
      else {
        n.parentNode = this;
        this.children.push(n);
      }
    }
  }

  replaceChildren(...nodes: FakeNode[]) {
    for (const child of this.children) child.parentNode = null;
    this.children = [];
    this.append(...nodes);
  }

  focus() { this.ownerDocument.activeElement = this; }
  setSelectionRange(start: number, end: number) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }

  setAttribute(k: string, v: string) { this.attributes.set(k, v); }
  removeAttribute(k: string) { this.attributes.delete(k); }
  addEventListener(type: string, fn: (e?: any) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  click() {
    if (this.disabled)
      return;
    this.onclick?.();
    for (const fn of this.listeners.get("click") ?? []) fn();
  }
}

class FakeDocument {
  activeElement: FakeNode | null = null;
  createElementNS(_ns: string, tag: string) { return new FakeNode(tag, this); }
  createTextNode(text: string) {
    const node = new FakeNode("#text", this);
    node.nodeType = 3;
    node.textContent = text;
    return node;
  }
}

function collectNodes(root: FakeNode, out: FakeNode[] = []): FakeNode[] {
  out.push(root);
  for (const child of root.children) collectNodes(child, out);
  return out;
}

describe("timeline-dashboard-authors", () => {
  afterEach(() => {
    readCachedResearchSpy.mockReset();
    readCachedResearchSpy.mockResolvedValue(null);
    vi.unstubAllGlobals();
  });

  it("opens in group-comparison mode with no initial author details, supports heatmap/role/team drill-down, on-demand institution/journal panels, and explicit detail toggle preserving filters", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const creatorsByKey: Record<string, Array<{ firstName?: string; lastName?: string; creatorType?: string }>> = {
      K1: [{ firstName: "Wei", lastName: "Zhang", creatorType: "author" }, { firstName: "Lin", lastName: "Chen", creatorType: "author" }, { firstName: "Alice", lastName: "Smith", creatorType: "author" }],
      K2: [{ firstName: "Wei", lastName: "Zhang", creatorType: "author" }, { firstName: "Lin", lastName: "Chen", creatorType: "author" }],
      K3: [{ firstName: "Wei", lastName: "Zhang", creatorType: "author" }],
      K4: [],
    };
    vi.stubGlobal("Zotero", {
      HTTP: { request: fetchSpy },
      Items: {
        getByLibraryAndKey: (_libID: number, key: string) => ({
          itemType: "journalArticle",
          deleted: false,
          getCreators: () => creatorsByKey[key] ?? [],
          getField: (field: string) => (field === "DOI" ? `10.1000/${key.toLowerCase()}` : ""),
        }),
      },
      launchURL: vi.fn(),
    });
    const entries: StoredTimelineEntry[] = [
      { libraryID: 1, key: "1:K1", itemKey: "K1", journalTitle: "Nature", itemType: "journalArticle", doi: "10.1000/k1", manual: { received: "2024-01-01", accepted: "2024-02-10", updatedAt: 1 } },
      { libraryID: 1, key: "1:K2", itemKey: "K2", journalTitle: "Science", itemType: "journalArticle", doi: "10.1000/k2", manual: { received: "2025-01-01", accepted: "2025-03-02", updatedAt: 1 } },
      { libraryID: 1, key: "1:K3", itemKey: "K3", journalTitle: "Small", itemType: "journalArticle", doi: "10.1000/k3", manual: { received: "2025-02-01", online: "2025-06-01", updatedAt: 1 } },
      { libraryID: 1, key: "1:K4", itemKey: "K4", journalTitle: "", itemType: "journalArticle", doi: "10.1000/k4", manual: { received: "2025-03-01", accepted: "2025-04-01", updatedAt: 1 } },
    ];
    const model = dashboardData(entries, 1);
    const k1Research = extractResearchMetadataFromOpenAlex({
      id: "https://openalex.org/W1",
      doi: "https://doi.org/10.1000/k1",
      authorships: [
        { author_position: "first", is_corresponding: false, author: { id: "A1", display_name: "Wei Zhang" }, institutions: [{ display_name: "Peking University", country_code: "CN" }] },
        { author_position: "middle", is_corresponding: true, author: { id: "A2", display_name: "Lin Chen", orcid: "https://orcid.org/0000-0002-1825-0097" }, institutions: [{ display_name: "Peking University", country_code: "CN" }] },
        { author_position: "last", is_corresponding: false, author: { id: "A3", display_name: "Alice Smith" }, institutions: [{ display_name: "MIT", country_code: "US" }] },
      ],
    }, { expectedDOI: "10.1000/k1", creators: creatorsByKey.K1 })!;
    const doc = new FakeDocument();
    const body = new FakeNode("div", doc);
    const drilled: Array<{ keys: string[]; label: string }> = [];

    const k2Research = { ...k1Research, authors: k1Research.authors.slice(0, 2).map(author => ({ ...author, affiliations: [], explicitCorresponding: false })) };
    renderAuthorsSection(body as unknown as HTMLElement, 1, model.rows, v => (v === null ? "—" : `${v} d`), (items, label) => drilled.push({ keys: items.map(i => i.entry.itemKey), label }), undefined, new Map([["K1", k1Research], ["K2", k2Research]]));
    expect(fetchSpy).not.toHaveBeenCalled();

    const initial = collectNodes(body);
    // No individual author detail open by default
    expect(initial.find(n => n.className.includes("author-detail-drawer"))?.hidden).toBe(true);
    expect(initial.find(n => n.className === "author-detail-name")).toBeUndefined();
    // Deduplicated year totals (2024 has 1 unique paper K1, 2025 has 2 unique papers K2+K3 among authors)
    const yearTotalBtns = initial.filter(n => n.className === "author-heat-total-btn");
    expect(yearTotalBtns.map(b => b.textContent)).toEqual(["1", "2"]);
    // Heatmap cell click drills down to exact papers (Wei Zhang 2024 -> K1)
    const heatCell = initial.find(n => n.className === "author-heat-cell" && n.title.startsWith("Wei Zhang · A1 · 2024"))!;
    heatCell.click();
    expect(drilled[0].keys).toEqual(["K1"]);
    // Repeated inferred team card drills down to shared papers (K1, K2)
    const teamCard = initial.find(n => n.className === "coauthor-cluster")!;
    teamCard.click();
    expect(drilled[1].keys.sort()).toEqual(["K1", "K2"]);

    // Filter + search, then explicitly click Lin Chen to open detail, then collapse preserving search & filter
    const searchInput = initial.find(n => n.tagName === "INPUT")!;
    searchInput.value = "Lin";
    searchInput.oninput?.();
    initial.find(n => n.textContent === "quick-authorRoleCorr")!.click();
    const afterFilter = collectNodes(body);
    expect(afterFilter.find(n => n.className === "author-detail-name")).toBeUndefined();
    afterFilter.find(n => n.className.includes("author-bar-row"))!.click();
    const afterOpen = collectNodes(body);
    expect(afterOpen.find(n => n.className === "author-detail-name")?.textContent).toBe("Lin Chen");
    expect(afterOpen.some(n => n.textContent.includes("ORCID 0000-0002-1825-0097"))).toBe(true);
    expect(afterOpen.find(n => n.tagName === "INPUT")?.value).toBe("Lin");
    afterOpen.find(n => n.className === "author-evidence-record" && n.textContent === "Peking University")!.click();
    expect(drilled.at(-1)?.keys).toEqual(["K1"]);
    // Explicit close collapses detail and keeps search + filter active
    afterOpen.find(n => n.className.includes("author-detail-close"))!.click();
    const afterClose = collectNodes(body);
    expect(afterClose.find(n => n.className === "author-detail-name")).toBeUndefined();
    expect(afterClose.find(n => n.tagName === "INPUT")?.value).toBe("Lin");
    expect(afterClose.find(n => n.textContent === "quick-authorRoleCorr")?.attributes.get("aria-pressed")).toBe("true");

    // Reset search and open on-demand Institutions & Journals panels
    searchInput.value = "";
    searchInput.oninput?.();
    initial.find(n => n.textContent === "quick-authorPanelInstitutions")!.click();
    const instText = collectNodes(body).map(n => n.textContent).join(" ");
    expect(instText).toContain("Peking University");
    expect(instText).toContain("1 / 4 (25%)");
    initial.find(n => n.textContent === "quick-authorPanelJournals")!.click();
    const journalText = collectNodes(body).map(n => n.textContent).join(" ");
    expect(journalText).toContain("Nature");
    expect(journalText).toContain("3 / 4 (75%)");
  });

  it("includes regular library papers without timelines via async host API, drills down to them, and guards stale async/export results", async () => {
    let resolveIds: ((ids: number[]) => void) | null = null;
    const hostItems = new Map<number, any>([
      [1, { id: 1, key: "T1", itemType: "journalArticle", deleted: false, isRegularItem: () => true, getCreators: () => [{ firstName: "Wei", lastName: "Zhang" }], getField: (f: string) => (f === "publicationTitle" ? "Nature" : f === "date" ? "2024" : "") }],
      [2, { id: 2, key: "R1", itemType: "journalArticle", deleted: false, isRegularItem: () => true, getCreators: () => [{ firstName: "No", lastName: "Timeline" }], getField: (f: string) => (f === "publicationTitle" ? "Science" : f === "date" ? "2025" : "") }],
    ]);
    vi.stubGlobal("Zotero", {
      Libraries: { get: () => ({ name: "Main Lib" }) },
      Items: {
        getAll: vi.fn(() => new Promise<number[]>(r => (resolveIds = r))),
        getAsync: vi.fn(async (ids: number[]) => ids.map(id => hostItems.get(id)).filter(Boolean)),
      },
      launchURL: vi.fn(),
    });
    const doc = new FakeDocument();
    const body = new FakeNode("div", doc);
    const drilled: Array<{ keys: string[]; label: string }> = [];
    const onExportReady = vi.fn();

    renderAuthorsSection(body as unknown as HTMLElement, 1, [], v => (v === null ? "—" : `${v} d`), (items, label) => drilled.push({ keys: items.map(i => i.entry.itemKey), label }), onExportReady);
    // Export cleared while async scope load is pending
    expect(onExportReady).toHaveBeenCalledWith(null);
    resolveIds!([1, 2]);
    await new Promise(r => setTimeout(r, 20));

    const nodes = collectNodes(body);
    const text = nodes.map(n => n.textContent).join(" ");
    expect(text).toContain("Main Lib");
    expect(text).toContain("quick-authorScopeNoTimeline 2");
    expect(text).toContain("No Timeline");
    // Drill-down works even for regular papers with no timeline
    const cell = nodes.find(n => n.className === "author-heat-cell" && n.title.startsWith("No Timeline · 2025"))!;
    cell.click();
    expect(drilled[0].keys).toEqual(["R1"]);

    // Now test stale guard when tab switches before async host load completes
    const staleBody = new FakeNode("div", doc);
    const staleExport = vi.fn();
    let resolveStale: ((ids: number[]) => void) | null = null;
    (Zotero.Items.getAll as any).mockImplementationOnce(() => new Promise<number[]>(r => (resolveStale = r)));
    renderAuthorsSection(staleBody as unknown as HTMLElement, 1, [], v => (v === null ? "—" : `${v} d`), vi.fn(), staleExport);
    const otherTab = new FakeNode("section", doc);
    otherTab.textContent = "Overview Tab";
    staleBody.replaceChildren(otherTab);
    resolveStale!([1, 2]);
    await new Promise(r => setTimeout(r, 20));
    expect(staleBody.children).toEqual([otherTab]);
    expect(staleExport).toHaveBeenCalledTimes(1);
    expect(staleExport).toHaveBeenCalledWith(null);
  });

  it("keeps export disabled until cached identities are resolved for the selected library", async () => {
    const creators = [{ firstName: "Lin", lastName: "Chen", creatorType: "author" }];
    const item = { key: "P1", itemType: "journalArticle", getCreators: () => creators, getField: (f: string) => f === "DOI" ? "10.1000/p1" : "" };
    vi.stubGlobal("Zotero", { Items: { getAll: async () => [item] } });
    let finish!: (data: ResearchMetadataExtraction | null) => void;
    readCachedResearchSpy.mockImplementation(() => new Promise((resolve) => {
      finish = resolve;
    }));
    const body = new FakeNode("div", new FakeDocument());
    const ready = vi.fn();
    renderAuthorsSection(body as unknown as HTMLElement, 1, [], String, vi.fn(), ready);
    await vi.waitFor(() => expect(readCachedResearchSpy).toHaveBeenCalledTimes(1));
    expect(ready.mock.calls).toEqual([[null]]);
    finish(null);
    await vi.waitFor(() => expect(ready.mock.calls.at(-1)?.[0]?.rows[0]?.itemKeys).toEqual(["P1"]));
  });

  it("stops obsolete chunked cache hydration after tab switch and preserves filters across hydration", async () => {
    const creatorsByKey: Record<string, Array<{ firstName: string; lastName: string; creatorType: string }>> = {};
    const entries: StoredTimelineEntry[] = [];
    for (let i = 1; i <= 10; i++) {
      const key = `P${i}`;
      creatorsByKey[key] = i <= 2 ? [{ firstName: "Lin", lastName: "Chen", creatorType: "author" }] : [{ firstName: "Lin", lastName: `Author${i}`, creatorType: "author" }];
      entries.push({ libraryID: 1, key: `1:${key}`, itemKey: key, journalTitle: "Nature", itemType: "journalArticle", doi: `10.1000/${key.toLowerCase()}`, manual: { received: "2025-01-01", accepted: "2025-02-01", updatedAt: 1 } });
    }
    vi.stubGlobal("Zotero", {
      Items: { getByLibraryAndKey: (_libID: number, key: string) => ({ itemType: "journalArticle", deleted: false, getCreators: () => creatorsByKey[key] ?? [], getField: (f: string) => (f === "DOI" ? `10.1000/${key.toLowerCase()}` : "") }) },
      launchURL: vi.fn(),
    });
    const firstResearch = extractResearchMetadataFromOpenAlex({
      id: "https://openalex.org/WP1",
      doi: "https://doi.org/10.1000/p1",
      authorships: [{ author_position: "first", is_corresponding: true, author: { id: "A1", display_name: "Lin Chen", orcid: "https://orcid.org/0000-0002-1825-0097" } }],
    }, { expectedDOI: "10.1000/p1", creators: creatorsByKey.P1 })!;
    const model = dashboardData(entries, 1);
    const doc = new FakeDocument();
    const deferreds: Array<(v: ResearchMetadataExtraction | null) => void> = [];
    readCachedResearchSpy.mockImplementation(() => deferreds.length < 8 ? new Promise(r => deferreds.push(r)) : Promise.resolve(null));

    const body = new FakeNode("div", doc);
    const onExportReady = vi.fn();
    renderAuthorsSection(body as unknown as HTMLElement, 1, model.rows, v => (v === null ? "—" : `${v} d`), vi.fn(), onExportReady);
    expect(readCachedResearchSpy).toHaveBeenCalledTimes(8);
    const initialNodes = collectNodes(body);
    initialNodes.find(n => n.textContent === "quick-authorRoleCorr")!.click();
    initialNodes.find(n => n.textContent === "quick-authorMin2")!.click();
    const initialSearch = initialNodes.find(n => n.tagName === "INPUT")!;
    initialSearch.focus();
    initialSearch.value = "Lin";
    initialSearch.setSelectionRange(3, 3);
    initialSearch.oninput?.();

    deferreds.forEach((resolve, idx) => resolve(idx === 0 ? firstResearch : null));
    await new Promise(r => setTimeout(r, 25));
    expect(readCachedResearchSpy).toHaveBeenCalledTimes(10);
    const hydrated = collectNodes(body);
    expect(hydrated.find(n => n.tagName === "INPUT")?.value).toBe("Lin");
    expect(doc.activeElement).toBe(hydrated.find(n => n.tagName === "INPUT"));
    expect(hydrated.find(n => n.textContent === "quick-authorRoleCorr")?.attributes.get("aria-pressed")).toBe("true");
    expect(hydrated.find(n => n.className === "author-detail-name")).toBeUndefined();
    expect(onExportReady.mock.calls.at(-1)?.[0]?.rows).toEqual([]);
    hydrated.find(n => n.textContent === "quick-authorMin1")!.click();
    expect(onExportReady.mock.calls.at(-1)?.[0]?.rows.map((r: any) => r.itemKeys)).toEqual([["P1"]]);
  });

  it("keeps export disabled after the collection disappears and widens only on user choice", async () => {
    const getAll = vi.fn(async () => []);
    vi.stubGlobal("Zotero", { Items: { getAll }, Collections: { get: () => null } });
    const body = new FakeNode("div", new FakeDocument());
    const onExport = vi.fn();
    const change = vi.fn();
    renderAuthorsSection(body as unknown as HTMLElement, 1, [], String, vi.fn(), onExport, undefined, { collectionID: 101, onCollectionChange: change });
    const find = (name: string) => collectNodes(body).find(n => n.textContent === name);
    await vi.waitFor(() => expect(find("quick-retry")).toBeDefined());
    expect(onExport).toHaveBeenLastCalledWith(null);
    expect(getAll).not.toHaveBeenCalled();
    find("quick-authorScopeEntireLibrary")!.click();
    expect(change).toHaveBeenCalledWith(null);
    await vi.waitFor(() => expect(getAll).toHaveBeenCalledTimes(1));
  });
});
