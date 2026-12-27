import type { ResearchMetadataExtraction } from "../../services/metadata/research-metadata";
import type { AuthorPaperInput } from "../../services/publication-timeline/author-stats-types";
import type { StoredTimelineEntry } from "../../services/publication-timeline/store";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractResearchMetadataFromOpenAlex } from "../../services/metadata/research-metadata";
import { computeAuthorStats } from "../../services/publication-timeline/author-stats";
import { dashboardData } from "../../services/publication-timeline/dashboard-data";
import { renderResearchTeam } from "./timeline-dashboard-author-team";
import { renderAuthorsSection } from "./timeline-dashboard-authors";

const prefValues = new Map<string, unknown>();
vi.mock("../../utils/locale", () => ({ getString: (id: string) => id }));
vi.mock("../../services/preferences/prefs", () => ({
  getPref: (key: string, fallback?: unknown) => (prefValues.has(key) ? prefValues.get(key) : fallback),
}));
vi.mock("../../services/authors/author-attribution", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/authors/author-attribution")>();
  return { ...actual, readCachedOpenAlexResearchByDOI: vi.fn(async () => null) };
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
  open = false;
  isConnected = true;
  parentNode: FakeNode | null = null;
  ownerDocument: FakeDocument;
  children: FakeNode[] = [];
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  style: Record<string, any> = { setProperty(k: string, v: string) { this[k] = v; } };
  onclick: (() => void | Promise<void>) | null = null;
  oninput: (() => void) | null = null;
  onchange: (() => void) | null = null;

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

  setAttribute(k: string, v: string) { this.attributes.set(k, v); }
  removeAttribute(k: string) { this.attributes.delete(k); }
  addEventListener() {}
  click() {
    if (!this.disabled)
      return this.onclick?.();
  }
}

class FakeDocument {
  defaultView: any = null;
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

function deepText(node: FakeNode): string {
  return collectNodes(node).map(n => n.textContent).join(" ");
}

describe("timeline-dashboard-author-team", () => {
  afterEach(() => {
    prefValues.clear();
    vi.unstubAllGlobals();
  });

  it("reads authors.team.enabled defaulting to true, hides panel when false, and makes zero network requests", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const creators = [{ firstName: "Wei", lastName: "Zhang" }, { firstName: "Lin", lastName: "Chen" }];
    vi.stubGlobal("Zotero", {
      HTTP: { request: fetchSpy },
      Items: {
        getByLibraryAndKey: (_lib: number, key: string) => ({
          itemType: "journalArticle",
          deleted: false,
          getCreators: () => creators,
          getField: (f: string) => (f === "title" ? `Perovskite battery ${key}` : f === "DOI" ? `10.1000/${key.toLowerCase()}` : ""),
        }),
      },
      launchURL: vi.fn(),
    });
    const entries: StoredTimelineEntry[] = [
      { libraryID: 1, key: "1:K1", itemKey: "K1", journalTitle: "Nature", itemType: "journalArticle", doi: "10.1000/k1", manual: { received: "2024-01-01", accepted: "2024-02-01", updatedAt: 1 } },
      { libraryID: 1, key: "1:K2", itemKey: "K2", journalTitle: "Science", itemType: "journalArticle", doi: "10.1000/k2", manual: { received: "2025-01-01", accepted: "2025-02-01", updatedAt: 1 } },
    ];
    const model = dashboardData(entries, 1);

    // Default (pref unset -> true): team panel renders when author detail is opened
    const doc1 = new FakeDocument();
    const body1 = new FakeNode("div", doc1);
    renderAuthorsSection(body1 as unknown as HTMLElement, 1, model.rows, v => `${v ?? "—"}`, vi.fn(), undefined, new Map());
    collectNodes(body1).find(n => n.className.includes("author-bar-row"))!.click();
    const openNodes = collectNodes(body1);
    expect(openNodes.some(n => n.className.includes("author-team-box"))).toBe(true);
    expect(openNodes.some(n => n.textContent.includes("perovskite"))).toBe(true);
    expect(openNodes.some(n => n.textContent === "quick-teamNameOnlyWarn")).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Explicitly disabled -> team panel omitted while author detail card still renders
    prefValues.set("authors.team.enabled", false);
    const doc2 = new FakeDocument();
    const body2 = new FakeNode("div", doc2);
    renderAuthorsSection(body2 as unknown as HTMLElement, 1, model.rows, v => `${v ?? "—"}`, vi.fn(), undefined, new Map());
    collectNodes(body2).find(n => n.className.includes("author-bar-row"))!.click();
    const disabledNodes = collectNodes(body2);
    expect(disabledNodes.some(n => n.className === "author-detail-name")).toBe(true);
    expect(disabledNodes.some(n => n.className.includes("author-team-box"))).toBe(false);
  });

  it("renders disambiguated identity groups collapsed on conflict, drills down on clicks, supports pagination, CSV export, and Markdown copy", async () => {
    const c1 = [{ firstName: "Wei", lastName: "Wang" }, { firstName: "Lin", lastName: "Chen" }];
    const c2 = [{ firstName: "Wei", lastName: "Wang" }, ...Array.from({ length: 9 }, (_, i) => ({ firstName: `Peer${i + 1}`, lastName: "Lab" }))];
    const r1: ResearchMetadataExtraction = extractResearchMetadataFromOpenAlex({
      id: "https://openalex.org/W1",
      doi: "https://doi.org/10.1000/w1",
      authorships: [
        { author_position: "first", is_corresponding: false, author: { id: "A1", display_name: "Wei Wang", orcid: "0000-0002-1825-0097" }, institutions: [{ display_name: "PKU" }] },
        { author_position: "last", is_corresponding: false, author: { id: "A2", display_name: "Lin Chen", orcid: "0000-0002-1694-233X" }, institutions: [{ display_name: "PKU" }] },
      ],
    }, { expectedDOI: "10.1000/w1", creators: c1 })!;
    const r2: ResearchMetadataExtraction = extractResearchMetadataFromOpenAlex({
      id: "https://openalex.org/W2",
      doi: "https://doi.org/10.1000/w2",
      authorships: [
        { author_position: "first", is_corresponding: false, author: { id: "A9", display_name: "Wei Wang", orcid: "0000-0001-5109-3700" }, institutions: [{ display_name: "MIT" }] },
      ],
    }, { expectedDOI: "10.1000/w2", creators: c2 })!;

    const inputs: AuthorPaperInput[] = [
      { itemKey: "P1", title: "Quantum optics cavity", journal: "PRL", year: "2023", span: 40, creators: c1, researchMetadata: r1 },
      { itemKey: "P2", title: "Quantum optics waveguide", journal: "PRL", year: "2024", span: 45, creators: c1, researchMetadata: r1 },
      { itemKey: "P3", title: "Marine coral reef", journal: "Nature", year: "", span: null, creators: c2, researchMetadata: r2 },
    ];
    const summary = computeAuthorStats(inputs);
    const rows = summary.authors.filter(a => a.displayName.startsWith("Wei Wang · "));
    expect(rows.map(a => a.itemKeys)).toEqual([["P1", "P2"], ["P3"]]);
    // A legacy unsplit selection still needs the conflict and export safeguards.
    const wang = { ...rows[0], key: rows[0].key.split("##")[0], displayName: "Wei Wang", verifiedOrcid: null, itemKeys: ["P1", "P2", "P3"] };

    const written: Array<{ file: string; content: string }> = [];
    const copied: string[] = [];
    vi.stubGlobal("Zotero", {
      File: { putContentsAsync: vi.fn(async (file: string, content: string) => { written.push({ file, content }); }) },
    });

    let pickerResult = 0;
    let pickerShouldFail = false;
    class FakeFilePicker {
      modeSave = 1;
      returnOK = 0;
      returnReplace = 2;
      returnCancel = 1;
      file = "/tmp/team.csv";
      defaultString = "";
      init() {}
      appendFilter() {}
      async show() {
        if (pickerShouldFail)
          throw new Error("disk-error");
        return pickerResult;
      }
    }

    const doc = new FakeDocument();
    doc.defaultView = {
      ChromeUtils: { importESModule: () => ({ FilePicker: FakeFilePicker }) },
      navigator: { clipboard: { writeText: async (text: string) => { copied.push(text); } } },
    };
    const parent = new FakeNode("div", doc);
    const drilled: Array<{ keys: string[]; label: string }> = [];

    const detail = new FakeNode("div", doc);
    renderResearchTeam(detail as unknown as HTMLElement, rows[0], inputs, false, () => {});
    expect(deepText(detail)).toContain("Lin Chen");
    expect(deepText(detail)).not.toContain("Peer1 Lab");
    renderResearchTeam(parent as unknown as HTMLElement, wang, inputs, false, (keys, label) => drilled.push({ keys, label }));

    const nodes = collectNodes(parent);
    expect(nodes.some(n => n.textContent === "quick-teamConflict")).toBe(true);
    const details = nodes.filter(n => n.tagName === "DETAILS");
    expect(details).toHaveLength(2);
    expect(details.every(d => d.open === false)).toBe(true);

    // Click collaborator row (Lin Chen) -> drills to P1 & P2
    const peerBtn = nodes.find(n => n.className === "author-team-row" && deepText(n).includes("Lin Chen"))!;
    peerBtn.click();
    expect(drilled[0].keys).toEqual(["P1", "P2"]);

    // Click annual row (2024) -> drills to P2
    const yearBtn = nodes.find(n => n.className === "author-team-row" && n.children[0]?.children[0]?.textContent === "2024")!;
    yearBtn.click();
    expect(drilled[1].keys).toEqual(["P2"]);

    // Click undated row -> drills to P3
    const undatedBtn = nodes.find(n => n.className === "author-team-row" && n.children[0]?.children[0]?.textContent === "quick-teamUndated")!;
    undatedBtn.click();
    expect(drilled[2].keys).toEqual(["P3"]);

    // Collaborator pagination (> 8 peers in second group)
    const moreBtn = nodes.find(n => n.textContent.includes("quick-more (8 / 9)"))!;
    moreBtn.click();
    expect(collectNodes(parent).some(n => n.textContent.includes("Peer9 Lab"))).toBe(true);

    // Copy Markdown summary
    const copyBtn = nodes.find(n => n.textContent === "quick-teamCopy")!;
    await copyBtn.click();
    expect(copyBtn.textContent).toBe("quick-teamCopied");
    expect(copied[0]).toContain("Disambiguation alert: 2 distinct verified identities");

    // Export CSV: cancel does not write
    const exportBtn = nodes.find(n => n.textContent === "quick-teamExport")!;
    pickerResult = 1;
    await exportBtn.click();
    expect(written).toHaveLength(0);
    expect(exportBtn.textContent).toBe("quick-teamExport");

    // Export CSV: failure shows retry label
    pickerShouldFail = true;
    await exportBtn.click();
    expect(exportBtn.textContent).toBe("quick-teamError");

    // Export CSV: success writes BOM + CSV
    pickerShouldFail = false;
    pickerResult = 0;
    await exportBtn.click();
    expect(written).toHaveLength(1);
    expect(written[0].content.startsWith("\uFEFFAuthor,IdentityKind")).toBe(true);
    expect(written[0].content).toContain("0000-0002-1825-0097");
    expect(written[0].content).toContain("0000-0001-5109-3700");
    expect(exportBtn.textContent).toBe("quick-saved");
  });
});
