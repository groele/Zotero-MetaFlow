import { afterEach, expect, it, vi } from "vitest";
import { registerAuthorColumns, unregisterAuthorColumns } from "./author-columns";

vi.mock("../../kernel/pref-service", () => ({ observeHostPrefs: () => vi.fn() }));
vi.mock("../../utils/locale", () => ({ getString: (key: string) => key }));
vi.mock("../../utils/item-value-refresh", () => ({ redrawItemValues: vi.fn() }));
vi.mock("../../services/preferences/prefs", () => ({ getPref: (_key: string, fallback: unknown) => fallback }));
vi.mock("../../services/preferences/subsystems", () => ({ isSubsystemEnabled: () => true }));

afterEach(() => {
  unregisterAuthorColumns();
  vi.unstubAllGlobals();
});

it("refreshes cached column values on local role edits without an item version change", () => {
  interface Column { dataKey: string; dataProvider: (item: Zotero.Item) => string }
  const columns = new Map<string, Column>();
  vi.stubGlobal("addon", { data: { alive: true, config: { addonID: "test" } } });
  vi.stubGlobal("Zotero", {
    CreatorTypes: { getName: (id: number) => id === 1 ? "author" : "editor" },
    ItemTreeManager: {
      registerColumn(column: Column) {
        columns.set(column.dataKey, column);
        return column.dataKey;
      },
      unregisterColumn: (id: string) => columns.delete(id),
    },
  });
  const creators = [
    { name: "Writer A", creatorTypeID: 1 },
    { name: "Writer B", creatorTypeID: 2 },
    { name: "Writer C", creatorTypeID: 1 },
  ];
  const item = { itemType: "journalArticle", isRegularItem: () => true, getCreators: () => creators } as unknown as Zotero.Item;
  registerAuthorColumns();
  const read = () => ["firstAuthor", "lastAuthor", "authorCount"].map(key => columns.get(key)!.dataProvider(item));
  expect(read()).toEqual(["Writer A", "Writer C", "2"]);
  creators[0].name = "Writer D";
  expect(read()).toEqual(["Writer D", "Writer C", "2"]);
  creators[0].creatorTypeID = 2;
  expect(read()).toEqual(["Writer C", "", "1"]);
  creators[2].creatorTypeID = 2;
  expect(read()).toEqual(["", "", ""]);
});
