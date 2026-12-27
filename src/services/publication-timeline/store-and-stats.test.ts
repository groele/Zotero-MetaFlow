import { afterEach, describe, expect, it, vi } from "vitest";
import { parsePublicationTimelineText } from "./parser";
import { buildTimelineAuditCSV, computeJournalCycleStats, excluded } from "./stats";
import {
  clearAutoTimelineCache,
  flushTimelineStore,
  getAllTimelineEntriesSync,
  journalEntriesSync,
  loadTimelineStore,
  resetTimelineMemoryForTests,
  resolveTimelineStorageFilePath,
  resolveTimelineView,
  saveAutoTimelineResult,
  setManualTimelineOverride,
  timelineReadOnly,
  undoManualTimelineOverride,
} from "./store";

describe("publication-timeline 3-layer store & journal stats", () => {
  afterEach(() => {
    resetTimelineMemoryForTests();
    vi.unstubAllGlobals();
  });

  it("indexes journals by library and refreshes after manual, automatic and cache changes", () => {
    for (const libraryID of [1, 2])
      saveAutoTimelineResult({ libraryID, itemKey: "A", journalTitle: "ACS Nano", status: "complete" });
    const records = journalEntriesSync(1, "  ACS  Nano ");
    expect(records).toHaveLength(1);
    expect(journalEntriesSync(1, "acs nano")).toBe(records);
    setManualTimelineOverride(1, "A", { received: "2024-01-01" });
    expect(journalEntriesSync(1, "acs nano")[0].manual?.received).toBe("2024-01-01");
    expect(journalEntriesSync(2, "acs nano")[0].manual).toBeUndefined();
    undoManualTimelineOverride(1, "A");
    expect(journalEntriesSync(1, "acs nano")[0].manual).toBeUndefined();
    clearAutoTimelineCache();
    expect(journalEntriesSync(1, "acs nano")).toHaveLength(0);
  });

  it("preserves manual overrides across auto re-extraction and cache clearing, and supports undo", () => {
    const parsed = parsePublicationTimelineText({
      text: "Received 17 April 2023; Accepted 18 July 2023",
    });
    saveAutoTimelineResult({
      libraryID: 1,
      itemKey: "ITEM1",
      journalTitle: "Materials Today Nano",
      doi: "10.1016/j.mtnano.2023.100357",
      status: "complete",
      parsed,
    });

    setManualTimelineOverride(1, "ITEM1", { received: "2023-04-10", accepted: "2023-07-18" });
    const withManual = resolveTimelineView(getAllTimelineEntriesSync()[0]);
    expect(withManual.hasManualOverride).toBe(true);
    expect(withManual.hasCandidateConflict).toBe(true);
    expect(withManual.metrics.receivedToAcceptedDays).toBe(99);

    const cleared = clearAutoTimelineCache();
    expect(cleared.clearedAuto).toBe(1);
    expect(cleared.preservedManual).toBe(1);
    expect(getAllTimelineEntriesSync()).toHaveLength(1);
    expect(getAllTimelineEntriesSync()[0].manual?.received).toBe("2023-04-10");

    // Re-extracting preserves manual override
    saveAutoTimelineResult({
      libraryID: 1,
      itemKey: "ITEM1",
      journalTitle: "Materials Today Nano",
      status: "complete",
      parsed,
    });
    expect(resolveTimelineView(getAllTimelineEntriesSync()[0]).received?.date).toBe("2023-04-10");

    // Undo restores automatic extraction
    undoManualTimelineOverride(1, "ITEM1");
    expect(resolveTimelineView(getAllTimelineEntriesSync()[0]).received?.date).toBe("2023-04-17");
    expect(resolveTimelineView(getAllTimelineEntriesSync()[0]).metrics.receivedToAcceptedDays).toBe(92);
  });

  it("deduplicates by DOI, computes median/quartiles, flags small samples, and exports auditable CSV without raw snippets", () => {
    const addSample = (key: string, doi: string, rec: string, acc: string) => {
      const parsed = parsePublicationTimelineText({ text: `Received ${rec}; Accepted ${acc}` });
      saveAutoTimelineResult({ libraryID: 1, itemKey: key, journalTitle: "Nature Comm", doi, itemType: "journalArticle", status: "complete", parsed });
    };
    addSample("A", "10.1038/1", "2024-01-01", "2024-02-01"); // 31d
    addSample("A_DUP", "doi:10.1038/1", "2024-01-01", "2024-02-01"); // duplicate DOI with doi: prefix
    addSample("B", "10.1038/2", "2024-01-01", "2024-03-01"); // 60d (2024 leap)
    addSample("C", "10.1038/3", "2024-01-01", "2024-04-01"); // 91d

    const stats = computeJournalCycleStats(getAllTimelineEntriesSync(), "received");
    expect(stats).toHaveLength(1);
    expect(stats[0].totalItems).toBe(3);
    expect(stats[0].validReceivedToAccepted).toBe(3);
    expect(stats[0].medianDays).toBe(60);
    expect(stats[0].smallSample).toBe(true);

    const csv = buildTimelineAuditCSV(getAllTimelineEntriesSync());
    expect(csv.split("\n")).toHaveLength(4); // header + 3 deduplicated items
    expect(csv).toContain("10.1038/2");
    expect(csv).not.toContain("Received 2024"); // raw snippet excluded
  });

  function mockDisk(readJSON: () => Promise<unknown>) {
    vi.stubGlobal("PathUtils", { join: (...parts: string[]) => parts.join("/") });
    vi.stubGlobal("Zotero", { Profile: { dir: "/profile" } });
    const io = {
      exists: async (path: string) => !path.endsWith(".bak"),
      readJSON: vi.fn(readJSON),
      writeJSON: vi.fn(),
      stat: async () => ({ type: "regular", size: 42, lastModified: 1 }),
      copy: vi.fn(async () => {}),
      computeHexDigest: vi.fn(async (_path: string) => "abc"),
    };
    vi.stubGlobal("IOUtils", io);
    return io;
  }

  it.each([null, { version: 2, entries: {} }, { version: 1, entries: [] }, { version: 1, entries: { "1:A": { libraryID: 2, itemKey: "A", key: "1:A" } } }, { version: 1, entries: { "1:A": { libraryID: 1, itemKey: "A", key: "1:A", manual: { updatedAt: 1, received: "2025-02-29" } } } }])("protects invalid or future cache documents", async (doc) => {
    const io = mockDisk(async () => doc);
    await loadTimelineStore();
    expect(timelineReadOnly()).toBe(true);
    expect(() => clearAutoTimelineCache()).toThrow();
    expect(() => saveAutoTimelineResult({ libraryID: 1, itemKey: "B", status: "partial" })).toThrow();
    expect(io.writeJSON).not.toHaveBeenCalled();
  });
  it("never overwrites an unreadable file on a pending flush", async () => {
    const io = mockDisk(async () => {
      throw new Error("read error");
    });
    saveAutoTimelineResult({ libraryID: 1, itemKey: "B", status: "partial" });
    await expect(flushTimelineStore()).rejects.toThrow();
    expect(io.writeJSON).not.toHaveBeenCalled();
  });
  it("joins concurrent loads and retries failed writes without losing manual edits", async () => {
    const io = mockDisk(async () => ({ version: 1, entries: { "1:A": {
      key: "1:A",
      libraryID: 1,
      itemKey: "A",
      manual: { updatedAt: 2, received: "2024-02-29" },
    } } }));
    await Promise.all([loadTimelineStore(), loadTimelineStore()]);
    expect(io.readJSON).toHaveBeenCalledTimes(1);
    saveAutoTimelineResult({ libraryID: 1, itemKey: "A", status: "partial" });
    io.writeJSON.mockRejectedValueOnce(new Error("disk full"));
    await expect(flushTimelineStore()).rejects.toThrow();
    await flushTimelineStore();
    expect(io.writeJSON.mock.calls[1][1].entries["1:A"].manual.received).toBe("2024-02-29");
  });

  it("blocks migration when the v1 backup cannot be verified", async () => {
    const io = mockDisk(async () => ({ version: 1, entries: {} }));
    io.computeHexDigest.mockImplementation(async path => path.endsWith(".bak") ? "bad" : "abc");
    await loadTimelineStore();
    saveAutoTimelineResult({ libraryID: 1, itemKey: "B", status: "partial" });
    await expect(flushTimelineStore()).rejects.toThrow("backup verification");
    expect(io.copy).toHaveBeenCalledWith(expect.any(String), expect.stringContaining(".v1-abc.bak"), { noOverwrite: true });
    expect(io.writeJSON).not.toHaveBeenCalled();
  });

  it("detects external edits even at identical size and modification time", async () => {
    const io = mockDisk(async () => ({ version: 1, entries: {} }));
    await loadTimelineStore();
    io.computeHexDigest.mockResolvedValue("changed");
    saveAutoTimelineResult({ libraryID: 1, itemKey: "B", status: "partial" });
    await expect(flushTimelineStore()).rejects.toThrow("changed externally");
    expect(io.writeJSON).not.toHaveBeenCalled();
  });

  it("preserves external edits made after the initial read", async () => {
    const io = mockDisk(async () => ({ version: 1, entries: {} }));
    let lastModified = 1;
    Object.assign(io, { stat: async () => ({ type: "regular", size: 12, lastModified }) });
    await loadTimelineStore();
    lastModified++;
    saveAutoTimelineResult({ libraryID: 1, itemKey: "B", status: "partial" });
    await expect(flushTimelineStore()).rejects.toThrow();
    expect(timelineReadOnly()).toBe(true);
    expect(io.writeJSON).not.toHaveBeenCalled();
  });

  it("persists atomically to custom cache.customDirectory via writeJSON with tmpPath", async () => {
    const written = new Map<string, { data: any; tmpPath?: string }>();
    vi.stubGlobal("PathUtils", { join: (...parts: string[]) => parts.join("/") });
    vi.stubGlobal("Zotero", {
      Profile: { dir: "/profile" },
      Prefs: { get: () => "/custom-metaflow-cache" },
    });
    vi.stubGlobal("IOUtils", {
      exists: async (p: string) => written.has(p),
      makeDirectory: vi.fn(async () => {}),
      writeJSON: vi.fn(async (p: string, data: any, opts?: { tmpPath?: string }) => {
        written.set(p, { data, tmpPath: opts?.tmpPath });
      }),
      readJSON: vi.fn(async (p: string) => written.get(p)?.data),
    });

    expect(resolveTimelineStorageFilePath()).toBe("/custom-metaflow-cache/publication-timeline.json");
    saveAutoTimelineResult({ libraryID: 1, itemKey: "K1", status: "no-pdf" });
    await flushTimelineStore();

    const saved = written.get("/custom-metaflow-cache/publication-timeline.json");
    expect(saved).toBeDefined();
    expect(saved?.tmpPath).toBe("/custom-metaflow-cache/publication-timeline.json.tmp");
    expect(saved?.data.version).toBe(2);
    expect(saved?.data.recordCount).toBe(1);

    resetTimelineMemoryForTests();
    await loadTimelineStore();
    expect(getAllTimelineEntriesSync()).toHaveLength(1);
  });

  it("clears doi-mismatch and needs-review exclusion once manually verified with valid dates", () => {
    saveAutoTimelineResult({
      libraryID: 1,
      itemKey: "MISMATCH",
      journalTitle: "ACS Nano",
      doi: "10.1021/acsnano.5c11442",
      itemType: "journalArticle",
      status: "doi-mismatch",
      parsed: parsePublicationTimelineText({ text: "Received 2025-07-08; Accepted 2025-09-19" }),
    });
    const before = resolveTimelineView(getAllTimelineEntriesSync()[0]);
    expect(excluded(before)).toBe("doi-mismatch");

    setManualTimelineOverride(1, "MISMATCH", { received: "2025-07-08", accepted: "2025-09-19" });
    const after = resolveTimelineView(getAllTimelineEntriesSync()[0]);
    expect(after.effectiveStatus).toBe("complete");
    expect(excluded(after)).toBe("");
    expect(after.metrics.receivedToAcceptedDays).toBe(73);
  });
});
