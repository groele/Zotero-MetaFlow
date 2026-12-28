import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as attribution from "../../services/authors/author-attribution";
import { extractResearchMetadataFromOpenAlex } from "../../services/metadata/research-metadata";
import * as works from "./author-works";
import { appendItemAuthorCard } from "./item-author-card";

const prefs = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../../utils/locale", () => ({ getString: (key: string) => key }));
vi.mock("../../services/preferences/subsystems", () => ({ isSubsystemEnabled: () => prefs.get("authors") !== false }));
vi.mock("../../services/preferences/prefs", () => ({ getPref: (key: string, fallback: unknown) => prefs.get(key) ?? fallback }));

class TestNode {
  children: TestNode[] = [];
  className = "";
  classList = { add: (name: string) => { this.className += ` ${name}`; } };
  querySelector() { return null; }
  textContent = "";
  open = false;
  isConnected = true;
  ownerDocument = { createElementNS: () => new TestNode() };
  handlers = new Map<string, () => Promise<void>>();
  onclick = vi.fn();
  setAttribute = vi.fn();
  append(child: TestNode) { this.children.push(child); }
  addEventListener(event: string, cb: () => Promise<void>) { this.handlers.set(event, cb); }
  replaceChildren() { this.children = []; }
  all(): TestNode[] { return [this, ...this.children.flatMap(c => c.all())]; }
  find(text: string) { return this.all().find(n => n.textContent === text); }
  async expand() {
    this.open = true;
    await this.handlers.get("toggle")!();
  }
}

const doi = "10.1000/test";
const creators = [{ firstName: "Wei", lastName: "Wang", creatorType: "author" }, { firstName: "Lin", lastName: "Chen", creatorType: "author" }];
function makeItem(byline = creators) {
  return { itemType: "journalArticle", getCreators: () => byline, getField: () => doi, dateModified: "2026" } as unknown as Zotero.Item;
}
const cacheData = {
  ...extractResearchMetadataFromOpenAlex({
    doi,
    authorships: [
      { author: { display_name: "Wei Wang", id: "A1", orcid: "0000-0002-1825-0097" }, institutions: [{ display_name: "University A" }], is_corresponding: true },
      { author: { display_name: "Lin Chen", id: "A2" } },
    ],
  }, { expectedDOI: doi, creators })!,
  cacheExpiresAt: Date.now() + 360000,
};
const launchURL = vi.fn();
const request = vi.fn();
function attach(item = makeItem(), signal?: AbortSignal) {
  const parent = new TestNode();
  appendItemAuthorCard(parent as unknown as Element, item, signal);
  return parent.children[0];
}

describe("item author card", () => {
  beforeEach(() => {
    prefs.clear();
    vi.stubGlobal("Zotero", { launchURL, HTTP: { request } });
  });
  afterEach(() => {
    expect(request).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("shows only a one-line summary until expanded and opens external records only on click", async () => {
    const lookup = vi.spyOn(attribution, "readCachedOpenAlexResearchByDOI").mockResolvedValue(cacheData);
    const card = attach();
    expect(card.open).toBe(false);
    expect(card.find("Wei Wang")).toBeDefined();
    expect(card.find("Lin Chen")).toBeUndefined();
    expect(lookup).not.toHaveBeenCalled();
    await card.expand();
    expect(card.find("University A")).toBeDefined();
    expect(card.find("author-profile-cache-until")).toBeDefined();
    expect(card.find("Lin Chen")).toBeDefined();
    expect(launchURL).not.toHaveBeenCalled();
    card.find("author-profile-only-corresponding")!.onclick();
    expect(card.find("Lin Chen")).toBeUndefined();
    card.find("ORCID 0000-0002-1825-0097")!.onclick();
    expect(launchURL).toHaveBeenCalledWith("https://orcid.org/0000-0002-1825-0097");
    card.find("author-profile-all")!.onclick();
    expect(card.find("Lin Chen")).toBeDefined();
    await card.expand();
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it("opens only the chosen author with their verified identifier and the current paper", async () => {
    vi.spyOn(attribution, "readCachedOpenAlexResearchByDOI").mockResolvedValue(cacheData);
    const show = vi.spyOn(works, "appendAuthorWorks").mockImplementation(() => {});
    const item = Object.assign(makeItem(), { libraryID: 1, key: "TEST0001" });
    const card = attach(item);
    await card.expand();
    card.all().find(node => node.className.includes("mf-byline-works"))!.onclick();
    expect(show).toHaveBeenCalledTimes(1);
    const [, author, evidence] = show.mock.calls[0];
    expect(author).toMatchObject({
      displayName: "Wei Wang",
      totalPapers: 1,
      itemKeys: [item.key],
      verifiedOrcid: "0000-0002-1825-0097",
    });
    expect(evidence.get(item.key)?.authors.find(person => person.key === author.key)?.displayName).toBe(author.displayName);
  });

  it("suppresses the card when disabled, cancelled or missing usable names", () => {
    expect(attach(makeItem([]))).toBeUndefined();
    const controller = new AbortController();
    controller.abort();
    expect(attach(makeItem(), controller.signal)).toBeUndefined();
    for (const key of ["authors", "authors.showItemCard"]) {
      prefs.set(key, false);
      expect(attach()).toBeUndefined();
      prefs.clear();
    }
  });

  it("separates conflicting names, unmatched bylines and corroborated names, with a review filter", async () => {
    const people = [...creators, { firstName: "Yue", lastName: "Li", creatorType: "author" }];
    const research = extractResearchMetadataFromOpenAlex({
      doi,
      authorships: [
        { author: { display_name: "Wang, Wei", id: "A1" } },
        { author: { display_name: "Lin Chen", id: "A2" }, raw_author_name: "Another Person", is_corresponding: true },
      ],
    }, { expectedDOI: doi, creators: people });
    vi.spyOn(attribution, "readCachedOpenAlexResearchByDOI").mockResolvedValue(research);
    const card = attach(makeItem(people));
    await card.expand();
    expect(card.find("author-profile-method-reversed")).toBeDefined();
    expect(card.find("author-profile-local-only")).toBeDefined();
    expect(card.find("author-profile-issue-conflict")).toBeDefined();
    expect(card.find("author-profile-corresponding")).toBeUndefined();
    expect(card.find("OpenAlex A2")).toBeUndefined();
    card.find("author-profile-only-flagged")!.onclick();
    expect(card.find("Lin Chen")).toBeDefined();
    expect(card.find("Yue Li")).toBeUndefined();
    expect(card.find("2")).toBeDefined();
  });

  it("paginates long bylines while retaining the original positions", async () => {
    vi.spyOn(attribution, "readCachedOpenAlexResearchByDOI").mockResolvedValue(null);
    const card = attach(makeItem(Array.from({ length: 22 }, (_, i) => ({ ...creators[0], firstName: `Wei${i}` }))));
    await card.expand();
    expect(card.find("Wei8 Wang")).toBeUndefined();
    card.find("author-profile-more")!.onclick();
    expect(card.find("Wei21 Wang")).toBeDefined();
    expect(card.find("22")).toBeDefined();
    expect(card.find("author-profile-more")).toBeUndefined();
  });

  it.each(["abort", "changed", "removed"])("ignores delayed evidence when the record is %s", async (why) => {
    let resolve!: (data: typeof cacheData) => void;
    vi.spyOn(attribution, "readCachedOpenAlexResearchByDOI").mockReturnValue(new Promise(done => (resolve = done)));
    const controller = new AbortController();
    const item = makeItem();
    const card = attach(item, controller.signal);
    const loading = card.expand();
    if (why === "abort")
      controller.abort();
    if (why === "changed")
      item.dateModified = "2027";
    if (why === "removed")
      card.isConnected = false;
    resolve(cacheData);
    await loading;
    expect(card.find("University A")).toBeUndefined();
    expect(card.find("author-profile-local")).toBeDefined();
  });
});
