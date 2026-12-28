// autocorrect-disable
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EASYSCHOLAR_FIELD_DEFINITIONS } from "../../services/journals/easyscholar";
import { journalNumericDisplayValue } from "../../services/journals/journal-column-sort";
import { resetJournalRankingIndex, saveJournalRankingIndex } from "../../services/journals/journal-ranking-index";
import { resetTimelineMemoryForTests, setManualTimelineOverride, undoManualTimelineOverride } from "../../services/publication-timeline/store";
import { registerEasyScholarColumns, registerExtraColumns, unregisterExtraColumns } from "./item-tree";

const mocks = vi.hoisted(() => ({ preferences: new Map<string, unknown>(), insights: vi.fn() }));
vi.mock("../../services/preferences/prefs", () => ({ getPref: (key: string, fallback: unknown) => mocks.preferences.get(key) ?? fallback }));
vi.mock("../../utils/locale", () => ({ getString: (key: string) => key }));
vi.mock("../../utils/logger", () => ({ logger: { error: vi.fn() }, createLogger: () => ({ error: vi.fn(), warn: vi.fn(), debug: vi.fn() }) }));
vi.mock("../../services/journals/journal-insights", () => ({ cachedJournalInsights: mocks.insights }));
const columns = new Map<string, any>();
beforeEach(() => {
  columns.clear();
  mocks.preferences.clear();
  mocks.insights.mockReset();
  vi.stubGlobal("addon", { data: { alive: true, config: { addonID: "test" } } });
  vi.stubGlobal("Zotero", { locale: "zh-CN", ItemTreeManager: {
    registerColumn: (column: any) => {
      columns.set(column.dataKey, column);
      return column.dataKey;
    },
    unregisterColumn: (key: string) => columns.delete(key),
    isCustomColumn: (key: string) => columns.has(key),
  } });
});
afterEach(() => {
  unregisterExtraColumns();
  resetJournalRankingIndex();
  resetTimelineMemoryForTests();
  vi.unstubAllGlobals();
});

it("makes all 61 ranking fields available without enabling writes or making API calls", () => {
  for (const field of EASYSCHOLAR_FIELD_DEFINITIONS)
    mocks.preferences.set(`easyscholar.fields.${field.key}`, true);
  registerExtraColumns();
  expect(columns.size).toBe(72);
  for (const field of EASYSCHOLAR_FIELD_DEFINITIONS)
    expect(columns.has(field.key === "esi" ? "esiDiscipline" : `easyScholar-${field.key}`), field.key).toBe(true);
  expect(columns.get("easyScholar-impactFactor").columnPickerSubMenu).toBe(false);
  mocks.preferences.set("easyscholar.fields.impactFactor", false);
  registerEasyScholarColumns();
  expect(columns.has("easyScholar-impactFactor")).toBe(false);
  mocks.preferences.set("easyscholar.fields.impactFactor", true);
  registerEasyScholarColumns();
  expect(columns.has("easyScholar-impactFactor")).toBe(true);
  expect(columns.get("easyScholar-impactFactor").columnPickerSubMenu).toBe(false);
});

it("treats the field switch as authoritative even with a saved value", () => {
  mocks.preferences.set("easyscholar.fields.jcr", true);
  registerExtraColumns();
  const provider = columns.get("easyScholar-jcr").dataProvider;
  const item = { itemType: "journalArticle", getField: () => "JCR 分区: Q1" } as unknown as Zotero.Item;
  expect(provider(item)).toBe("Q1");
  mocks.preferences.set("easyscholar.fields.jcr", false);
  registerExtraColumns();
  expect(columns.has("easyScholar-jcr")).toBe(false);
  expect(provider(item)).toBe("");
  expect(item.getField("extra")).toBe("JCR 分区: Q1");
  mocks.preferences.set("insights.natureEnabled", false);
  registerExtraColumns();
  expect(columns.has("natureIndex")).toBe(false);
  expect(columns.has("natureSource")).toBe(false);
});

it("matches pane values for canonical, legacy and fullwidth-colon Extra, and refreshes edits", () => {
  registerExtraColumns();
  let extra = "JCR分区: Q3\nJCR 分区：Q1\n影响因子：34.9\nSCI: 是";
  const item = { itemType: "journalArticle", getField: () => extra } as unknown as Zotero.Item;
  expect(columns.get("easyScholar-jcr").dataProvider(item)).toBe("Q1");
  expect(journalNumericDisplayValue(columns.get("easyScholar-impactFactor").dataProvider(item))).toBe("34.9");
  expect(columns.get("easyScholar-sci").dataProvider(item)).toBe("是");
  extra = "影响因子: 9.8";
  expect(journalNumericDisplayValue(columns.get("easyScholar-impactFactor").dataProvider(item))).toBe("9.8");
  expect(columns.get("easyScholar-jcr").dataProvider(item)).toBe("");
});

it("does not revive a removed SCI membership from Extra while preserving unrelated manual rankings", async () => {
  registerExtraColumns();
  const extra = "SCI: 是\nCCF: B\nManual note";
  const item = { itemType: "journalArticle", getField: (key: string) => key === "extra" ? extra : key === "publicationTitle" ? "Removed membership QA" : "" } as unknown as Zotero.Item;
  await saveJournalRankingIndex(item, { sci: "是" }, new Set(["sci"]));
  await saveJournalRankingIndex(item, { sci: "否" }, new Set(["sci"]));
  expect(columns.get("easyScholar-sci").dataProvider(item)).toBe("");
  expect(columns.get("easyScholar-ccf").dataProvider(item)).toBe("B");
  expect(item.getField("extra")).toBe(extra);
});

it("registers tldr (撷论) column and provides extracted TL;DR takeaway", () => {
  registerExtraColumns();
  expect(columns.has("tldr")).toBe(true);
  const tldrCol = columns.get("tldr");
  expect(tldrCol.label).toBe("field-tldr");
  expect(tldrCol.columnPickerSubMenu).toBeUndefined();
  const itemWithExtra = {
    isRegularItem: () => true,
    getField: (key: string) => key === "extra" ? "TLDR: Key insight discovered." : "",
  } as unknown as Zotero.Item;
  expect(tldrCol.dataProvider(itemWithExtra)).toBe("Key insight discovered.");

  const itemWithXielun = {
    isRegularItem: () => true,
    getField: (key: string) => key === "extra" ? "撷论：中文前缀核心论点" : "",
  } as unknown as Zotero.Item;
  expect(tldrCol.dataProvider(itemWithXielun)).toBe("中文前缀核心论点");

  const itemWithRemark = {
    isRegularItem: () => true,
    getField: (key: string) => key === "extra" ? "remark: 用户的个人简记" : "",
  } as unknown as Zotero.Item;
  // 撷论列只读取真正的 TLDR/撷论，绝不串扰用户的简记 (remark)
  expect(tldrCol.dataProvider(itemWithRemark)).toBe("");

  const itemWithBoth = {
    isRegularItem: () => true,
    getField: (key: string) => key === "extra" ? "remark: 用户的个人简记\nTLDR: 真正的文献核心论点" : "",
  } as unknown as Zotero.Item;
  expect(tldrCol.dataProvider(itemWithBoth)).toBe("真正的文献核心论点");
});

it("refreshes cached cycles after a manual edit, a format switch and undo", () => {
  mocks.preferences.set("timeline.showColumn", true);
  registerExtraColumns();
  const provider = columns.get("publicationTimelineCycle").dataProvider;
  const item = { libraryID: 1, key: "QATIME01", isRegularItem: () => true };
  setManualTimelineOverride(1, item.key, { received: "2025-01-01", online: "2025-01-11" });
  const value = provider(item);
  expect(value).toMatch(/::pub$/);
  expect(provider(item)).toBe(value);
  mocks.preferences.set("timeline.fallbackColumnFormat", "hide");
  expect(provider(item)).toBe("");
  mocks.preferences.set("timeline.fallbackColumnFormat", "plain");
  expect(provider(item)).toBe(value);
  setManualTimelineOverride(1, item.key, { received: "2025-01-01", accepted: "2025-01-08" });
  expect(journalNumericDisplayValue(provider(item))).toBe("7");
  undoManualTimelineOverride(1, item.key);
  expect(provider(item)).toBe("");
});

it("registers O(1) metaHealth column with severity sort keys and WeakMap caching", () => {
  const summarizeHealth = vi.fn((item: any) => item.__health);
  vi.stubGlobal("addon", {
    data: { alive: true, config: { addonID: "test" } },
    kernel: { ports: { get: (id: string) => id === "lint-engine" ? { summarizeHealth } : undefined } },
  });
  registerExtraColumns();
  expect(columns.has("metaHealth")).toBe(true);
  const col = columns.get("metaHealth");
  expect(col.columnPickerSubMenu).toBe(true);

  const retracted = {
    version: 10,
    isRegularItem: () => true,
    deleted: false,
    __health: { status: "retracted", errorCount: 1, warningCount: 0, suggestionCount: 0, total: 1, sortKey: "0|998|998" },
  } as unknown as Zotero.Item;
  const healthy = {
    version: 11,
    isRegularItem: () => true,
    deleted: false,
    __health: { status: "healthy", errorCount: 0, warningCount: 0, suggestionCount: 0, total: 0, sortKey: "9|999|999" },
  } as unknown as Zotero.Item;

  const v1 = col.dataProvider(retracted);
  const v2 = col.dataProvider(retracted);
  const vHealthy = col.dataProvider(healthy);
  expect(v1).toBe(v2);
  expect(summarizeHealth).toHaveBeenCalledTimes(2);
  expect(v1.localeCompare(vHealthy)).toBeLessThan(0);
  expect(v1).toContain("⛔");
  expect(vHealthy).toContain("✓");
});
