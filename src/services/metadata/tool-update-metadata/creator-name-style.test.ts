import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToolUpdateMetadata } from "./index";
import { services } from "./services";

vi.mock("./issn-resolver", () => ({ resolveMissingISSN: vi.fn() }));
vi.mock("./services", () => ({ services: [] }));
vi.mock("./identifiers", async importOriginal => ({ ...await importOriginal<typeof import("./identifiers")>(), extractIdentifiers: (item: any) => ({ DOI: item.getField("DOI") }), isPreprint: () => false }));
vi.mock("../../../utils/locale", () => ({ getString: (id: string) => id }));
vi.mock("../../../utils/zotero", () => ({ isFieldValidForItemType: () => true }));

const initialsAuthors = [
  { creatorType: "author", firstName: "X.", lastName: "Subirats" },
  { creatorType: "author", firstName: "M.", lastName: "Abraham" },
];
const fullAuthors = [
  { creatorType: "author", firstName: "Xavier", lastName: "Subirats" },
  { creatorType: "author", firstName: "Michael H.", lastName: "Abraham" },
];

function createItem() {
  const fields: Record<string, any> = { itemType: "journalArticle", title: "Original title", DOI: "10.1234/original", creators: [] };
  return {
    itemType: "journalArticle",
    itemTypeID: 1,
    getField: (field: string) => fields[field] || "",
    setField: vi.fn((field: string, value: string) => { fields[field] = value; }),
    getCreators: () => fields.creators,
    setCreators: vi.fn((creators: unknown[]) => { fields.creators = creators; }),
    setType: vi.fn(),
    toJSON: () => structuredClone(fields),
  };
}

function response(name: string, data: Record<string, any>) {
  return {
    id: name,
    name,
    lookup: "identifier" as const,
    cooldown: 0,
    shouldApply: () => true,
    fetch: async () => data,
    transform: (data: any) => data,
  };
}

function run(item: ReturnType<typeof createItem>) {
  return ToolUpdateMetadata.apply({
    item: item as unknown as Zotero.Item,
    options: { mode: "all", allowTypeChanged: false },
    debug: vi.fn(),
    report: vi.fn(),
  });
}

beforeEach(() => {
  services.splice(0);
});

afterEach(() => vi.unstubAllGlobals());

function stubNameStyle(
  style: "full" | "initials",
  overrides: Record<string, unknown> = {},
) {
  const prefs: Record<string, unknown> = {
    "extensions.zotero.metaflow.metadata.creators.nameStyle": style,
    "extensions.zotero.metaflow.metadata.creators.protectFullNames": true,
    "extensions.zotero.metaflow.metadata.creators.allowInitialsFallback": false,
    ...overrides,
  };
  vi.stubGlobal("Zotero", {
    CreatorTypes: { getID: () => 1, isValidForItemType: () => true },
    ItemTypes: { getID: () => 1 },
    ItemFields: { getID: () => 1 },
    Utilities: { trimInternal: (value: string) => String(value || "").replace(/\s+/g, " ").trim() },
    Date: { dateToSQL: (value: Date) => value.toISOString() },
    Prefs: { get: (key: string) => prefs[key] ?? style },
  });
}

describe("creator name style preference", () => {
  it("skips initials-only sources so a later full-name source wins by default", async () => {
    stubNameStyle("full");
    const item = createItem();
    services.push(
      response("semantic-scholar", { DOI: "10.1234/original", creators: initialsAuthors, title: "Server title" }),
      response("crossref", { DOI: "10.1234/original", creators: fullAuthors, date: "2026" }),
    );
    await run(item);
    expect(item.getCreators()).toEqual(fullAuthors);
  });

  it("never abbreviates full names even if a legacy preference is set to initials", async () => {
    stubNameStyle("initials");
    const itemFromFull = createItem();
    services.splice(0, services.length, response("crossref", { DOI: "10.1234/original", creators: fullAuthors }));
    await run(itemFromFull);
    expect(itemFromFull.getCreators()).toEqual(fullAuthors);
  });

  it("preserves other fields from an initials source and falls back to initials only when explicitly enabled", async () => {
    stubNameStyle("full", { "extensions.zotero.metaflow.metadata.creators.allowInitialsFallback": true });
    const item = createItem();
    services.push(response("semantic-scholar", { DOI: "10.1234/original", creators: initialsAuthors, abstractNote: "Only from S2" }));
    await run(item);
    expect(item.getCreators()).toEqual(initialsAuthors);
    expect(item.getField("abstractNote")).toBe("Only from S2");
  });

  it("never downgrades existing full-name creators to initials when only an initials source responds", async () => {
    stubNameStyle("full");
    const item = createItem();
    item.setCreators(fullAuthors);
    services.push(response("semantic-scholar", { DOI: "10.1234/original", creators: initialsAuthors, abstractNote: "Only from S2" }));
    await run(item);
    expect(item.getCreators()).toEqual(fullAuthors);
    expect(item.getField("abstractNote")).toBe("Only from S2");
  });

  it("continues past a complete-biblio initials source to fetch full names even in mode=all without repairCreators", async () => {
    stubNameStyle("full");
    const item = createItem();
    item.setCreators(initialsAuthors);
    services.push(
      response("semantic-scholar", {
        DOI: "10.1234/original",
        title: "Original title",
        date: "2026",
        publicationTitle: "Analytica Chimica Acta",
        volume: "100",
        issue: "1",
        pages: "1-10",
        ISSN: "0003-2670",
        creators: initialsAuthors,
      }),
      response("crossref", { DOI: "10.1234/original", creators: fullAuthors }),
    );
    await run(item);
    expect(item.getCreators()).toEqual(fullAuthors);
  });

  it("accepts full names when no initials source is present", async () => {
    stubNameStyle("full");
    const item = createItem();
    services.push(response("crossref", { DOI: "10.1234/original", creators: fullAuthors }));
    await run(item);
    expect(item.getCreators()).toEqual(fullAuthors);
  });

  it("skips initials fallback for authorless items when allowInitialsFallback is false", async () => {
    stubNameStyle("full", { "extensions.zotero.metaflow.metadata.creators.allowInitialsFallback": false });
    const item = createItem();
    services.push(response("semantic-scholar", { DOI: "10.1234/original", creators: initialsAuthors, abstractNote: "Only from S2" }));
    await run(item);
    expect(item.getCreators()).toEqual([]);
    expect(item.getField("abstractNote")).toBe("Only from S2");
  });

  it("continues querying later authoritative sources when an earlier source still has middle initials", async () => {
    stubNameStyle("full");
    const middleInitialAuthors = [
      { creatorType: "author", firstName: "Jack N.", lastName: "Engdahl" },
      { creatorType: "author", firstName: "Harley D.", lastName: "Scammell" },
    ];
    const completelySpelledAuthors = [
      { creatorType: "author", firstName: "Jack Nicholas", lastName: "Engdahl" },
      { creatorType: "author", firstName: "Harley David", lastName: "Scammell" },
    ];
    const item = createItem();
    services.push(
      response("crossref", {
        DOI: "10.1234/original",
        title: "Original title",
        date: "2025-01-15",
        publicationTitle: "Physical Review B",
        volume: "111",
        issue: "1",
        pages: "1-10",
        ISSN: "2469-9950",
        creators: middleInitialAuthors,
      }),
      response("openalex", { DOI: "10.1234/original", creators: completelySpelledAuthors }),
    );
    await run(item);
    expect(item.getCreators()).toEqual(completelySpelledAuthors);
  });

  it("never downgrades existing completely spelled-out authors to middle-initial or abbreviated forms", async () => {
    stubNameStyle("full", { "extensions.zotero.metaflow.metadata.creators.protectFullNames": false });
    const completelySpelledAuthors = [
      { creatorType: "author", firstName: "Jack Nicholas", lastName: "Engdahl" },
      { creatorType: "author", firstName: "Harley David", lastName: "Scammell" },
    ];
    const middleInitialAuthors = [
      { creatorType: "author", firstName: "Jack N.", lastName: "Engdahl" },
      { creatorType: "author", firstName: "Harley D.", lastName: "Scammell" },
    ];
    const item = createItem();
    item.setCreators(completelySpelledAuthors);
    services.push(response("crossref", { DOI: "10.1234/original", creators: middleInitialAuthors }));
    await run(item);
    expect(item.getCreators()).toEqual(completelySpelledAuthors);
  });

  it("always protects full-name creators from initials overwrite even if legacy protectFullNames is disabled", async () => {
    stubNameStyle("full", { "extensions.zotero.metaflow.metadata.creators.protectFullNames": false });
    const item = createItem();
    item.setCreators(fullAuthors);
    services.push(response("semantic-scholar", { DOI: "10.1234/original", creators: initialsAuthors }));
    await run(item);
    expect(item.getCreators()).toEqual(fullAuthors);
  });
});
