import type { StoredTimelineEntry } from "../../services/publication-timeline/store";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dashboardData } from "../../services/publication-timeline/dashboard-data";
import { mountDashboard } from "./timeline-dashboard";
import { renderStagePanel } from "./timeline-stage-panel";

let stageAnalysisPref = true;
let mockStoreEntries: StoredTimelineEntry[] = [];

vi.mock("../../utils/locale", () => ({
  getString: (id: string) => {
    if (id === "quick-months-labels")
      return "1|2|3|4|5|6|7|8|9|10|11|12";
    if (id === "quick-weekdays-labels")
      return "1|2|3|4|5|6|7";
    return id;
  },
}));
vi.mock("../../services/preferences/prefs", () => ({
  getPref: (key: string, fallback?: unknown) => (key === "timeline.stageAnalysis" ? stageAnalysisPref : fallback),
}));
vi.mock("../../services/preferences/subsystems", () => ({ isSubsystemEnabled: () => false }));
vi.mock("../../services/publication-timeline/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/publication-timeline/store")>();
  return {
    ...actual,
    loadTimelineStore: vi.fn(async () => {}),
    getAllTimelineEntriesSync: () => mockStoreEntries,
    timelineReadOnly: () => false,
  };
});

class FakeNode {
  tagName: string;
  nodeType = 1;
  id = "";
  className = "";
  textContent = "";
  title = "";
  type = "";
  value = "";
  hidden = false;
  disabled = false;
  isConnected = true;
  parentNode: FakeNode | null = null;
  parentElement: FakeNode | null = null;
  ownerDocument: FakeDocument;
  children: FakeNode[] = [];
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  style: Record<string, any> = {
    setProperty(k: string, v: string) {
      this[k] = v;
    },
  };

  onclick: (() => void) | null = null;
  onchange: (() => void) | null = null;
  onkeydown: ((e: any) => void) | null = null;
  private listeners = new Map<string, Array<(e?: any) => void>>();
  constructor(tag: string, doc: FakeDocument) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = doc;
  }

  get selectedOptions() {
    return this.children.filter(c => c.value === this.value);
  }

  get classList() {
    return {
      add: (...names: string[]) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        for (const n of names) set.add(n);
        this.className = [...set].join(" ");
      },
      remove: (...names: string[]) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        for (const n of names) set.delete(n);
        this.className = [...set].join(" ");
      },
      toggle: (name: string) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        const has = set.has(name);
        if (has)
          set.delete(name);
        else
          set.add(name);
        this.className = [...set].join(" ");
        return !has;
      },
      contains: (name: string) => this.className.split(/\s+/).includes(name),
    };
  }

  attachShadow() { return this; }
  scrollTo() {}
  contains(node: FakeNode | null): boolean {
    if (!node)
      return false;
    if (node === this)
      return true;
    return this.children.some(c => c.contains(node));
  }

  append(...nodes: Array<FakeNode | string>) {
    for (const n of nodes) {
      if (typeof n === "string") {
        this.textContent += n;
      }
      else {
        n.parentNode = this;
        n.parentElement = this;
        this.children.push(n);
      }
    }
  }

  prepend(...nodes: Array<FakeNode | string>) {
    for (const n of [...nodes].reverse()) {
      if (typeof n === "string") {
        this.textContent = n + this.textContent;
      }
      else {
        n.parentNode = this;
        n.parentElement = this;
        this.children.unshift(n);
      }
    }
  }

  insertBefore(node: FakeNode, ref: FakeNode | null) {
    node.parentNode = this;
    node.parentElement = this;
    const idx = ref ? this.children.indexOf(ref) : -1;
    if (idx >= 0)
      this.children.splice(idx, 0, node);
    else
      this.children.push(node);
  }

  replaceChildren(...nodes: FakeNode[]) {
    for (const c of this.children) {
      c.parentNode = null;
      c.parentElement = null;
    }
    this.children = [];
    this.append(...nodes);
  }

  setAttribute(k: string, v: string) { this.attributes.set(k, v); }
  getAttribute(k: string) { return this.attributes.get(k) ?? null; }
  addEventListener(type: string, fn: (e?: any) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  querySelector(selector: string): FakeNode | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector: string): FakeNode[] {
    const out: FakeNode[] = [];
    const cls = selector.startsWith(".") ? selector.slice(1) : "";
    const walk = (n: FakeNode) => {
      for (const c of n.children) {
        if ((cls && c.classList.contains(cls)) || (!cls && c.tagName === selector.toUpperCase()))
          out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }

  async click() {
    if (this.disabled)
      return;
    await this.onclick?.();
    for (const fn of this.listeners.get("click") ?? [])
      await fn();
  }
}

class FakeDocument {
  createElementNS(_ns: string, tag: string) { return new FakeNode(tag, this); }
  createTextNode(text: string) {
    const node = new FakeNode("#text", this);
    node.nodeType = 3;
    node.textContent = text;
    return node;
  }
}

function walkAll(root: FakeNode, out: FakeNode[] = []): FakeNode[] {
  out.push(root);
  for (const c of root.children) walkAll(c, out);
  return out;
}

function paper(key: string, journal: string, dates: NonNullable<StoredTimelineEntry["manual"]>): StoredTimelineEntry {
  return { itemKey: key, key: `1:${key}`, libraryID: 1, journalTitle: journal, itemType: "journalArticle", manual: dates };
}

describe("timeline-stage-panel and dashboard toggle", () => {
  afterEach(() => {
    stageAnalysisPref = true;
    mockStoreEntries = [];
    vi.unstubAllGlobals();
  });

  const sampleEntries: StoredTimelineEntry[] = [
    paper("p1", "Nature", { updatedAt: 1, received: "2023-01-01", revisions: ["2023-01-21"], accepted: "2023-02-10", online: "2023-02-20", published: "2023-03-02" }),
    paper("p2", "Nature", { updatedAt: 1, received: "2024-01-01", accepted: "2024-01-31", online: "2024-02-10", published: "2024-03-01" }),
    paper("p3", "Nature", { updatedAt: 1, received: "2024-02-01", online: "2024-03-01" }),
    paper("p4", "Nature", { updatedAt: 1, received: "2024-05-01", accepted: "2024-04-01" }),
    paper("p5", "Science", { updatedAt: 1, received: "2023-01-01", accepted: "2023-03-02" }),
    paper("p6", "Science", { updatedAt: 1, received: "2024-01-01", accepted: "2024-02-20" }),
  ];

  it("renders overview annual trend, P25/50/75, missing/excluded drill-down, and exports all 6 stages to CSV", async () => {
    const putContentsAsync = vi.fn(async () => {});
    vi.stubGlobal("Zotero", { File: { putContentsAsync } });
    const owner = {
      document: new FakeDocument(),
      ChromeUtils: {
        importESModule: () => ({
          FilePicker: class {
            modeSave = 1;
            returnOK = 0;
            returnReplace = 2;
            file = "/tmp/intervals.csv";
            init() {}
            appendFilter() {}
            async show() { return 0; }
          },
        }),
      },
    } as unknown as Window;

    const model = dashboardData(sampleEntries, 1, "nature");
    const card = new FakeNode("section", owner.document as unknown as FakeDocument);
    const drilled: Array<{ keys: string[]; label: string }> = [];
    const opts = { stage: "cycle" as const, annual: true };
    renderStagePanel(card as unknown as HTMLElement, owner, model, null, "Nature", "Received", "All years", opts, (rows, label) => {
      drilled.push({ keys: rows.map(r => r.entry.itemKey), label });
    });

    const nodes = walkAll(card);
    const circles = nodes.filter(n => n.tagName === "CIRCLE");
    expect(circles).toHaveLength(2);
    await circles[0].click();
    expect(drilled[0].keys).toEqual(["p1"]);

    const missingBtn = nodes.find(n => n.classList.contains("is-warn"))!;
    const excludedBtn = nodes.find(n => n.classList.contains("is-bad"))!;
    await missingBtn.click();
    await excludedBtn.click();
    expect(drilled[1].keys).toEqual(["p3"]);
    expect(drilled[2].keys).toEqual(["p4"]);

    const csvBtn = nodes.find(n => n.textContent === "quick-stageCSV")!;
    await csvBtn.click();
    expect(putContentsAsync).toHaveBeenCalledTimes(1);
    const csvContent = String((putContentsAsync.mock.calls as any)[0][1]);
    expect(csvContent.startsWith("\uFEFF")).toBe(true);
    expect(csvContent.trim().split("\r\n")).toHaveLength(13);
    expect(csvBtn.textContent).toBe("quick-saved · 12");

    const select = nodes.find(n => n.tagName === "SELECT")!;
    select.value = "all";
    select.onchange?.();
    const annualBtn = nodes.find(n => n.textContent.includes("quick-stageAnnual"))!;
    await annualBtn.click();
    expect(card.querySelectorAll("tbody")[0].children).toHaveLength(6);
  });

  it("supports multi-journal comparison sorting and annual multi-journal trend", async () => {
    const doc = new FakeDocument();
    const owner = { document: doc } as unknown as Window;
    const model = dashboardData(sampleEntries, 1);
    const card = new FakeNode("section", doc);
    const drilled: string[][] = [];
    const picks = new Set(["nature", "science"]);
    renderStagePanel(card as unknown as HTMLElement, owner, model, picks, "Compare", "Received", "All years", { stage: "cycle", annual: false }, (rows) => {
      drilled.push(rows.map(r => r.entry.itemKey));
    });

    const tbody = card.querySelectorAll("tbody")[0];
    expect(tbody.children).toHaveLength(2);
    const p50Sort = walkAll(card).find(n => n.classList.contains("stage-sort") && n.textContent === "P50")!;
    await p50Sort.click();
    await p50Sort.click();
    expect(tbody.children[0].children[0].textContent).toBe("Science");

    const annualBtn = walkAll(card).find(n => n.textContent.includes("quick-stageAnnual"))!;
    await annualBtn.click();
    const circles = walkAll(card).filter(n => n.tagName === "CIRCLE");
    expect(circles).toHaveLength(4);
    await circles[0].click();
    expect(drilled[0].length).toBeGreaterThan(0);
  });

  it("separates long empty periods, keeps adjacent recent years and toggles calendar spacing", async () => {
    const doc = new FakeDocument();
    const card = new FakeNode("section", doc);
    const years = [1993, 2012, 2013, 2016, 2024, 2025, 2026];
    const data = dashboardData(years.map(y => paper(String(y), "Nature", {
      updatedAt: 1,
      received: `${y}-01-01`,
      accepted: `${y}-02-01`,
    })), 1);
    const drill = vi.fn();
    renderStagePanel(card as unknown as HTMLElement, { document: doc } as unknown as Window, data, null, "All", "Received", "All years", { stage: "cycle", annual: true }, drill);
    const plot = card.querySelector(".stage-plot")!;
    const compactWidth = Number.parseFloat(plot.style.minWidth);
    expect(card.querySelectorAll(".stage-gap").map(n => n.textContent)).toEqual(["1994–2011", "2014–2015", "2017–2023"]);
    expect(card.querySelectorAll(".stage-tick").slice(-3).map(n => n.textContent)).toEqual(["2024", "2025", "2026"]);
    const toggle = card.querySelector(".stage-compact")!;
    await toggle.click();
    expect(Number.parseFloat(plot.style.minWidth)).toBe(34 * 58);
    expect(Number.parseFloat(plot.style.minWidth)).toBeGreaterThan(compactWidth);
    await toggle.click();
    expect(Number.parseFloat(plot.style.minWidth)).toBe(compactWidth);
    expect(card.querySelectorAll("circle")).toHaveLength(years.length);
    await card.querySelectorAll("circle").at(-1)!.click();
    expect(drill.mock.calls[0][0][0].entry.itemKey).toBe("2026");
  });

  it("reads timeline.stageAnalysis pref (default true) and mountDashboard returns () => render(false) callback", async () => {
    mockStoreEntries = sampleEntries;
    const doc = new FakeDocument();
    const host = new FakeNode("div", doc);
    const owner = { document: doc, closed: false, setTimeout: vi.fn() } as unknown as Window;
    vi.stubGlobal("Zotero", {
      Libraries: { get: () => ({ name: "My Library" }) },
      Prefs: { get: () => "" },
    });

    stageAnalysisPref = true;
    const refreshView = mountDashboard(host as unknown as HTMLElement, owner, 1, "");
    expect(typeof refreshView).toBe("function");
    await new Promise(r => setTimeout(r, 10));
    expect(walkAll(host).some(n => n.textContent === "quick-stagePanel")).toBe(true);

    stageAnalysisPref = false;
    refreshView();
    expect(walkAll(host).some(n => n.textContent === "quick-stagePanel")).toBe(false);

    stageAnalysisPref = true;
    refreshView();
    expect(walkAll(host).some(n => n.textContent === "quick-stagePanel")).toBe(true);
  });
});
