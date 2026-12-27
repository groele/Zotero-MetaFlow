import type { StoredTimelineEntry } from "../../../services/publication-timeline/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appendJournalCycleSummary, cycleForJournal } from "./cycle-summary";

const state = vi.hoisted(() => ({ rows: [] as StoredTimelineEntry[], enabled: true, stats: true, emit: vi.fn() }));
vi.mock("../../../services/publication-timeline/store", async (original) => {
  const mod = await original<typeof import("../../../services/publication-timeline/store")>();
  return {
    ...mod,
    loadTimelineStore: async () => {},
    journalEntriesSync: () => state.rows,
    getTimelineEntrySync: () => state.rows[0],
  };
});
vi.mock("../../../services/preferences/prefs", () => ({ getPref: (key: string) => key === "timeline.showStats" ? state.stats : state.enabled }));
vi.mock("../../../services/preferences/subsystems", () => ({ isSubsystemEnabled: () => true }));
vi.mock("../../../utils/locale", () => ({ getString: (id: string, data?: { args: object }) => [id, ...Object.values(data?.args || {})].join(" ") }));

function entry(id: number, accepted = ""): StoredTimelineEntry {
  return {
    libraryID: 2,
    key: `2:KEY${id}`,
    itemKey: `KEY${id}`,
    itemType: "journalArticle",
    journalTitle: "Example Journal",
    doi: `10.1234/${id}`,
    manual: { received: "2024-01-01", accepted, updatedAt: 1 },
  };
}

class TestNode {
  className = "";
  textContent = "";
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  children: TestNode[] = [];
  isConnected = true;
  onclick?: () => void;
  onkeydown?: (e: Partial<KeyboardEvent>) => void;
  setAttribute(key: string, value: string) { this.attrs.set(key, value); }
  append(node: TestNode) { this.children.push(node); }
  insertBefore(node: TestNode) { this.children.unshift(node); }
  querySelector() { return null; }
  content(): string { return [this.textContent, ...this.children.map(c => c.content())].join(" "); }
}

async function render(current: () => boolean = () => true) {
  const target = new TestNode();
  const doc = { createElementNS: () => new TestNode() };
  const item = { itemType: "journalArticle", key: "KEY1", libraryID: 2, getField: () => "10.1234/1" };
  await appendJournalCycleSummary(doc as unknown as Document, target as unknown as HTMLElement, item as unknown as Zotero.Item, "Example Journal", current);
  return target.children[0];
}

beforeEach(() => {
  state.rows = [];
  state.stats = true;
  state.enabled = true;
  state.emit.mockReset();
  vi.stubGlobal("addon", { kernel: { bus: { emit: state.emit } } });
});
afterEach(() => vi.unstubAllGlobals());

describe("journal-level sidebar statistics", () => {
  it("caches only the same journal snapshot and keeps one article per DOI", () => {
    const one = entry(1, "2024-01-11");
    const rows = [one, { ...entry(2), doi: "https://doi.org/10.1234/1" }, entry(3), { ...entry(4), libraryID: 3 }];
    const cycle = cycleForJournal(rows, 2, "Example Journal");
    expect(cycle).toMatchObject({ n: 1, total: 2, median: 10 });
    expect(cycleForJournal(rows, 2, "EXAMPLE  Journal")).toBe(cycle);
    expect(cycleForJournal(rows, 3, "Example Journal")).toMatchObject({ n: 0, total: 1 });
    expect(cycleForJournal([...rows, entry(5, "2024-01-21")], 2, "Example Journal")).toMatchObject({ n: 2, total: 3, median: 15 });
  });

  it("does not fabricate a median and routes incomplete samples to this journal's audit", async () => {
    expect(await render()).toBeUndefined();
    state.rows = [entry(1)];
    const card = await render();
    expect(card.attrs.has("data-journal-cycle-median")).toBe(false);
    expect(card.content()).toContain("journal-summary-no-cycle");
    card.onclick!();
    expect(state.emit).toHaveBeenCalledWith("timeline:open-stats", expect.objectContaining({ libraryID: 2, journal: "Example Journal", tab: "audit", collectionID: null }));
  });

  it("shows a small-sample warning and does not let a stale keyboard handler open another journal", async () => {
    state.rows = [entry(1, "2024-01-01"), entry(2)];
    let current = true;
    const card = await render(() => current);
    expect(card.content()).toContain("journal-summary-coverage 1 2");
    expect(card.content()).toContain("journal-insights-cycle-value 0");
    expect(card.content()).toContain("journal-summary-small");
    expect(card.content()).not.toContain("journal-summary-spread");
    card.onkeydown!({ key: "Enter", preventDefault: vi.fn() });
    expect(state.emit).toHaveBeenCalledOnce();
    current = false;
    card.onclick!();
    expect(state.emit).toHaveBeenCalledOnce();
    expect(await render(() => false)).toBeUndefined();
    state.stats = false;
    expect((await render()).attrs.has("role")).toBe(false);
    state.enabled = false;
    expect(await render()).toBeUndefined();
  });

  it("compares the selected article with the median only for a sufficiently large sample", async () => {
    state.rows = [entry(1, "2024-01-11"), ...Array.from({ length: 9 }, (_, n) => entry(n + 2, "2024-01-21"))];
    const card = await render();
    expect(card.content()).toContain("journal-summary-shorter 10 10");
    expect(card.content()).toContain("journal-summary-spread 20 20");
    state.rows = [...state.rows.slice(1)];
    expect((await render()).content()).not.toContain("journal-summary-shorter");
  });
});
