import type { StoredTimelineEntry } from "../../services/publication-timeline/store";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dashboardData } from "../../services/publication-timeline/dashboard-data";
import { FakeDocument, FakeNode } from "./journal-period-fixtures";
import { mountDashboard } from "./timeline-dashboard";
import { renderStagePanel } from "./timeline-stage-panel";
import { renderTrendChart } from "./trend-chart";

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

  it("renders overview annual trend, P25/50/75, missing/excluded drill-down, and exports all 7 stages to CSV", async () => {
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
    expect(csvContent).toContain("quick-toOnline");
    expect(csvContent.trim().split("\r\n")).toHaveLength(15);
    expect(csvBtn.textContent).toBe("quick-saved · 14");

    const select = nodes.find(n => n.tagName === "SELECT")!;
    select.value = "all";
    select.onchange?.();
    const annualBtn = nodes.find(n => n.textContent.includes("quick-stageAnnual"))!;
    await annualBtn.click();
    expect(card.querySelectorAll("tbody")[0].children).toHaveLength(7);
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

  it("retains the selected stage and denominator from the overview into the audit, then returns to that journal", async () => {
    mockStoreEntries = sampleEntries;
    const doc = new FakeDocument();
    const host = new FakeNode("div", doc);
    vi.stubGlobal("Zotero", {
      Libraries: { get: () => ({ name: "My Library" }) },
      Prefs: { get: () => "" },
      Items: { getByLibraryAndKey: () => null },
    });
    mountDashboard(host as unknown as HTMLElement, { document: doc, closed: false, setTimeout: vi.fn() } as unknown as Window, 1, "Nature");
    await vi.waitFor(() => expect(host.querySelector(".journal-period-stage")).toBeTruthy());
    const metric = (key: string) => walkAll(host).find(node => node.dataset.stage === key)!;
    expect(metric("cycle").querySelector(".n-meta")?.textContent).toBe("2/4*");
    expect(metric("toOnline").querySelector(".n-meta")?.textContent).toBe("3/4*");
    await metric("toOnline").click();
    expect(host.querySelector("main")!.dataset.view).toBe("audit");
    expect(host.querySelectorAll(".sample-dates").map(node => node.textContent)).toContain("2024-02-01 → 2024-03-01");
    expect(host.querySelectorAll(".sample-badge").map(node => node.textContent)).toContain("29 quick-unit");
    expect(host.querySelectorAll(".sample-item")).toHaveLength(3);
    await host.querySelector(".reset-samples")!.click();
    expect(host.querySelector("main")!.dataset.view).toBe("overview");
    expect(metric("toOnline").querySelector(".n-meta")?.textContent).toBe("3/4*");
  });

  it("keeps small-sample years clickable but shows change only when both adjacent years have ten valid spans", async () => {
    const doc = new FakeDocument();
    const card = new FakeNode("section", doc);
    const data = [10, 9, 10, 10].map((n, i) => ({ name: String(2022 + i), n, total: 14, median: 35 + i }));
    const select = vi.fn();
    renderTrendChart(doc as unknown as Document, card as unknown as HTMLElement, data, () => false, select);
    expect(card.querySelectorAll(".annual-change").map(node => node.textContent)).toEqual(["+1 quick-unit"]);
    const small = card.querySelectorAll(".year-point").find(node => node.getAttribute("aria-label")?.includes("quick-limited"));
    await small!.click();
    expect(select).toHaveBeenCalledWith("2023");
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
