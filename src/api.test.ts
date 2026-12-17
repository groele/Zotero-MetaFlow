import { afterEach, describe, expect, it, vi } from "vitest";

import api from "./api";

const { mockGetJournalInsights } = vi.hoisted(() => ({
  mockGetJournalInsights: vi.fn().mockResolvedValue({
    categories: [],
    esi: "",
    natureIndex: undefined,
    esiSource: "builtin",
    natureSource: "builtin",
  }),
}));

vi.mock("./services/journals/journal-insights", () => ({
  getJournalInsights: mockGetJournalInsights,
}));

describe("public addon API surface and network boundary", () => {
  afterEach(() => {
    delete (globalThis as any).addon;
    delete (globalThis as any).Zotero;
  });

  it("forces journals.getInsights to local-only unless queryAPI: true is explicitly passed and drops legacy flat aliases", async () => {
    const item = { itemType: "journalArticle", getField: () => "" } as unknown as Zotero.Item;
    await api.journals.getInsights(item);
    expect(mockGetJournalInsights).toHaveBeenLastCalledWith(item, { queryAPI: false });

    await api.journals.getInsights(item, { queryAPI: false });
    expect(mockGetJournalInsights).toHaveBeenLastCalledWith(item, { queryAPI: false });

    await api.journals.getInsights(item, { queryAPI: true });
    expect(mockGetJournalInsights).toHaveBeenLastCalledWith(item, { queryAPI: true });

    expect("review" in api).toBe(false);
    expect("getJournalInsights" in api).toBe(false);
    expect("runtimeData" in api).toBe(false);
    expect("cacheAudit" in api).toBe(false);
  });

  it("exposes capabilities, rule catalog, and routes domain APIs through lint-engine port", async () => {
    const runBatch = vi.fn().mockResolvedValue({ total: 1, saved: 1 });
    const stopAll = vi.fn().mockResolvedValue(undefined);
    const execute = vi.fn().mockResolvedValue("cmd-ok");
    const clearByTarget = vi.fn().mockResolvedValue(undefined);

    const mockItem = { id: 42, itemType: "journalArticle", getField: () => "Test" } as unknown as Zotero.Item;
    (globalThis as any).Zotero = {
      Items: {
        getAsync: vi.fn(async (id: number) => (id === 42 ? mockItem : undefined)),
      },
      Prefs: {
        get: vi.fn(() => true),
        set: vi.fn(),
        clear: vi.fn(),
      },
    };
    (globalThis as any).addon = {
      data: { config: { prefsPrefix: "extensions.zotero.metaflow" } },
      kernel: {
        ports: {
          get: (id: string) => (id === "lint-engine" ? { runBatch, stopAll } : undefined),
        },
        commands: {
          listIds: () => ["metaflow:check", "metaflow:audit-attachments"],
          has: (id: string) => id === "metaflow:check",
          execute,
        },
      },
      services: {
        cache: {
          clearByTarget,
        },
      },
    };

    const caps = api.capabilities();
    expect(caps.namespaces).toEqual(expect.arrayContaining([
      "workflows",
      "normalization",
      "enrichment",
      "journals",
      "duplicates",
      "timeline",
      "tools",
      "subsystems",
      "prefs",
      "cache",
      "diagnostics",
      "commands",
    ]));
    expect(caps.ruleCount).toBeGreaterThan(60);
    expect(caps.commandIds).toContain("metaflow:audit-attachments");

    // Numeric itemID target resolution
    await api.duplicates.auditAttachments(42);
    expect(runBatch).toHaveBeenLastCalledWith("tool-audit-attachment-hygiene", [mockItem], undefined);

    // Direct item target routing across namespaces
    await api.enrichment.downloadSupplementary(mockItem);
    expect(runBatch).toHaveBeenLastCalledWith("tool-download-supplementary", [mockItem], undefined);

    await api.timeline.extract([mockItem]);
    expect(runBatch).toHaveBeenLastCalledWith("tool-extract-publication-timeline", [mockItem], undefined);

    await api.tools.cleanExtra(mockItem);
    expect(runBatch).toHaveBeenLastCalledWith("tool-clean-extra", [mockItem], undefined);

    await api.workflows.check(mockItem);
    expect(runBatch).toHaveBeenLastCalledWith("standard", [mockItem], { core: true });

    await api.workflows.stop();
    expect(stopAll).toHaveBeenCalledTimes(1);

    await api.cache.clear("memory");
    expect(clearByTarget).toHaveBeenCalledWith("memory");

    const cmdResult = await api.commands.execute("metaflow:check", [mockItem]);
    expect(cmdResult).toBe("cmd-ok");
    expect(execute).toHaveBeenCalledWith("metaflow:check", [mockItem]);
  });

  it("filters registered rules by subsystem and category", () => {
    const timelineRules = api.workflows.listRules({ subsystem: "timeline" });
    expect(timelineRules.map(r => r.id)).toContain("tool-extract-publication-timeline");

    const toolsOnly = api.workflows.listRules({ category: "tool" });
    expect(toolsOnly.length).toBeGreaterThan(15);
    expect(toolsOnly.every(r => r.category === "tool")).toBe(true);
  });
});
