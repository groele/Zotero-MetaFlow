// autocorrect-disable
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildDiagnosticReportData,
  formatDiagnosticReportMarkdown,
  sanitizeDiagnosticText,
  sanitizeDiagnosticValue,
} from "./diagnostic-report";

const mocks = vi.hoisted(() => ({
  prefs: new Map<string, unknown>([
    ["easyscholar.secretKey", "es-secret-987654321"],
    ["metadata.semanticScholarApiKey", "s2-api-key-abcdef"],
    ["metadata.politeEmail", "researcher@university.edu"],
    ["cache.customDirectory", "C:\\Users\\alice\\Documents\\MetaFlowCache"],
    ["workflow.updateBibliographic", true],
    ["lint.numConcurrent", 2],
  ]),
}));

vi.mock("../../utils/prefs", () => ({
  getPref: (key: string) => mocks.prefs.get(key),
}));

vi.mock("../../utils/service-cache-storage", () => ({
  getServiceCacheStatus: vi.fn(async () => ({
    entries: 12,
    bytes: 4096,
    namespaces: { easyscholar: { entries: 5, bytes: 1024 }, crossref: { entries: 7, bytes: 3072 } },
  })),
}));

vi.mock("../../utils/cache-inventory", () => ({
  getDetailedCacheInventory: vi.fn(async () => ({
    directory: "C:\\Users\\alice\\Documents\\MetaFlowCache",
    api: { entries: 12, bytes: 4096, diskBytes: 4096, namespaces: {} },
    journalRankings: { entries: 40, diskBytes: 2048 },
    operationHistory: { runs: 3, maxRuns: 200, retentionDays: 30, diskBytes: 1024 },
    memory: { publicRequests: 1, serviceRequests: 2, lintFingerprints: 4, lintHits: 10, dataLoaderKeys: 3 },
    auditTrail: { events: 2, diskBytes: 512, recentEvents: [] },
    lastSweepAt: 0,
  })),
}));

vi.mock("../../utils/cache-audit", () => ({
  readCacheAuditEvents: vi.fn(async () => ({ version: 1, lastSweepAt: 0, events: [] })),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sanitized diagnostic report", () => {
  it("masks secret keys, emails, and user home directories", () => {
    expect(sanitizeDiagnosticValue("easyscholar.secretKey", "my-secret-value")).toBe("[redacted (len=15)]");
    expect(sanitizeDiagnosticValue("easyscholar.secretKey", "  ")).toBe("(unset)");
    expect(sanitizeDiagnosticValue("metadata.politeEmail", "alice@example.org")).toBe("a***@example.org");
    expect(sanitizeDiagnosticValue("cache.customDirectory", "C:\\Users\\alice\\MetaFlow")).toBe("C:\\Users\\[user]\\MetaFlow");
    expect(sanitizeDiagnosticValue("cache.customDirectory", "/Users/alice/MetaFlow")).toBe("/Users/[user]/MetaFlow");
    expect(sanitizeDiagnosticValue("lint.numConcurrent", 2)).toBe(2);
  });

  it("redacts raw secret strings and query parameters from text", () => {
    const raw = "GET https://example.com?secretKey=abc123&apiKey=xyz789 failed for abc123";
    const cleaned = sanitizeDiagnosticText(raw, ["abc123", "xyz789"]);
    expect(cleaned).not.toContain("abc123");
    expect(cleaned).not.toContain("xyz789");
    expect(cleaned).toContain("[redacted]");
  });

  it("builds and formats a sanitized report with zero secret leakage", async () => {
    vi.stubGlobal("Zotero", {
      version: "10.0.1",
      ItemTreeManager: { registerColumn: vi.fn() },
      ItemPaneManager: { registerSection: vi.fn(), registerInfoRow: vi.fn() },
      CollectionTreeRow: { prototype: { getName: vi.fn() } },
      PreferencePanes: { register: vi.fn() },
      ProgressWindowSet: { tile: vi.fn() },
    });
    vi.stubGlobal("addon", {
      data: {
        config: { addonName: "Zotero MetaFlow", addonID: "metaflow@groele" },
        lastCoreWorkflow: {
          command: "update",
          stages: ["update", "easyscholar"],
          lastResult: undefined,
        },
      },
      runner: {
        lastResult: { total: 5, saved: 3, unchanged: 1, failed: 0, warnings: 1, cancelled: false },
      },
    });
    (globalThis as any).addon.data.lastCoreWorkflow.lastResult = (globalThis as any).addon.runner.lastResult;

    const report = await buildDiagnosticReportData(null);
    const json = JSON.stringify(report);
    const md = formatDiagnosticReportMarkdown(report);

    for (const secret of ["es-secret-987654321", "s2-api-key-abcdef", "researcher@university.edu", "alice"]) {
      expect(json).not.toContain(secret);
      expect(md).not.toContain(secret);
    }

    expect(report.host.hostVersion).toBe("10.0.1");
    expect(report.config["easyscholar.secretKey"]).toBe("[redacted (len=19)]");
    expect(report.config["metadata.politeEmail"]).toBe("r***@university.edu");
    expect(md).toContain("# Zotero MetaFlow Diagnostic Report");
    expect(md).toContain("## Host Capabilities");
    expect(md).toContain("## Cache Summary");
    expect(md).toContain("## Sanitized Configuration");
    expect(md).toContain("## Last Batch Summary");
    expect(md).toContain("Command: update");
  });
});
