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
    "extensions.zotero.metaref.metadata.creators.nameStyle": style,
    "extensions.zotero.metaref.metadata.creators.protectFullNames": true,
    "extensions.zotero.metaref.metadata.creators.allowInitialsFallback": true,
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

  it("keeps initials when the user accepts them and formats full names to initials", async () => {
    stubNameStyle("initials");
    const item = createItem();
    services.push(response("semantic-scholar", { DOI: "10.1234/original", creators: initialsAuthors }));
    await run(item);
    expect(item.getCreators()).toEqual(initialsAuthors);

    const itemFromFull = createItem();
    services.splice(0, services.length, response("crossref", { DOI: "10.1234/original", creators: fullAuthors }));
    await run(itemFromFull);
    expect(itemFromFull.getCreators()).toEqual([
      { creatorType: "author", firstName: "X.", lastName: "Subirats" },
      { creatorType: "author", firstName: "M. H.", lastName: "Abraham" },
    ]);
  });

  it("preserves other fields from an initials source and falls back to initials when item had no authors", async () => {
    stubNameStyle("full");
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
    stubNameStyle("full", { "extensions.zotero.metaref.metadata.creators.allowInitialsFallback": false });
    const item = createItem();
    services.push(response("semantic-scholar", { DOI: "10.1234/original", creators: initialsAuthors, abstractNote: "Only from S2" }));
    await run(item);
    expect(item.getCreators()).toEqual([]);
    expect(item.getField("abstractNote")).toBe("Only from S2");
  });

  it("allows initials overwrite when protectFullNames is disabled", async () => {
    stubNameStyle("full", { "extensions.zotero.metaref.metadata.creators.protectFullNames": false });
    const item = createItem();
    item.setCreators(fullAuthors);
    services.push(response("semantic-scholar", { DOI: "10.1234/original", creators: initialsAuthors }));
    await run(item);
    expect(item.getCreators()).toEqual(initialsAuthors);
  });
});
