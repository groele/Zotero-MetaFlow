import { posix } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTimelineEntrySync, resetTimelineMemoryForTests, setManualTimelineOverride } from "../publication-timeline/store";
import { captureMetaFlowData, hasBackupData, restoreDataset } from "./backup-data";
import { validateBackupPayload } from "./backup-payload";
import { OPERATION_HISTORY_FILE as history, PUBLICATION_TIMELINE_FILE as timeline } from "./cache-paths";
import { normalizeRuntimeRun } from "./runtime-data-policy";

import { replaceTracking, TRACKING_FILE, trackingBlocked, trackingEntries } from "./tracking-data";
import { editTracking, loadTracking, rememberUndo } from "./tracking-store";

const working = "/profile/metaflow-data";
const timelinePath = posix.join(working, timeline);
const historyPath = posix.join(working, history);
const files = new Map<string, string>();
function timelineText(date: string) {
  return JSON.stringify({
    version: 2,
    schemaVersion: 2,
    format: "metaflow.publication-timeline",
    recordCount: 1,
    entries: { "1:TASK1234": { key: "1:TASK1234", libraryID: 1, itemKey: "TASK1234", manual: { updatedAt: 1, received: date } } },
  });
}
const historyText = JSON.stringify({ version: 1, updatedAt: 4, runs: [normalizeRuntimeRun({ id: "example", at: 1 })] });
const original = timelineText("2026-01-01");
const restored = timelineText("2025-12-25");
let failPostcheck = false;
let failRead = false;

beforeEach(() => {
  files.clear();
  files.set(historyPath, historyText);
  files.set(timelinePath, original);
  failPostcheck = false;
  failRead = false;
  vi.stubGlobal("Zotero", { Profile: { dir: "/profile" }, DataDirectory: { dir: "/data" }, Prefs: { get() {}, set: vi.fn() } });
  vi.stubGlobal("PathUtils", { join: posix.join, parent: posix.dirname, normalize: posix.normalize });
  vi.stubGlobal("IOUtils", {
    stat: async (path: string) => {
      if (files.has(path))
        return { type: "regular", size: files.get(path)!.length };
      if (path.endsWith(".json") || path.endsWith(".json.tmp"))
        throw new DOMException("Absent", "NotFoundError");
      return { type: "directory" };
    },
    getFile: async () => ({ isSymlink: () => false }),
    exists: async (path: string) => files.has(path),
    readUTF8: async (path: string) => {
      if (failRead && path === timelinePath) {
        failRead = false;
        throw new Error("I/O fault");
      }
      return files.get(path)!;
    },
    readJSON: async (path: string) => JSON.parse(files.get(path)!),
    writeUTF8: async (path: string, raw: string) => files.set(path, raw),
    createUniqueDirectory: async () => `${working}/stage`,
    makeDirectory: async () => {},
    move: async (src: string, dest: string) => {
      files.set(dest, files.get(src)!);
      files.delete(src);
      if (failPostcheck && src.endsWith("incoming.json"))
        failRead = true;
    },
    remove: async (path: string) => files.delete(path),
  });
});
afterEach(() => {
  resetTimelineMemoryForTests();
  replaceTracking(new Map());
  vi.unstubAllGlobals();
});

describe("independent MetaFlow backup", () => {
  it("only includes known business data, never other caches or credentials", async () => {
    files.set(`${working}/api-cache.json`, "private");
    files.set(`${working}/cache-audit.json`, "sensitive");
    expect(await captureMetaFlowData()).toEqual({ [timeline]: original, [history]: historyText });
    files.delete(historyPath);
    expect(await captureMetaFlowData()).toEqual({ [timeline]: original });
    files.clear();
    expect(hasBackupData(await captureMetaFlowData())).toBe(false);
    expect(hasBackupData({ [history]: JSON.stringify({ version: 1, updatedAt: 1, runs: [] }) })).toBe(false);
  });

  it("rejects unexpected keys, bad payloads and unsupported versions", () => {
    const extra = JSON.parse(historyText);
    extra.runs[0].apiKey = "key";
    const unknown = JSON.parse(original);
    unknown.entries["1:TASK1234"].manual.token = "sensitive";
    for (const files of [
      { [history]: JSON.stringify(extra) },
      { [timeline]: JSON.stringify(unknown) },
      { [timeline]: restored.replace("\"version\":2", "\"version\":3") },
      { [history]: "{" },
      { "api-cache.json": "{}" },
      {},
    ]) {
      expect(() => validateBackupPayload(files as Record<string, string>)).toThrow();
    }
  });

  it("asks before writing and leaves data untouched if protection fails", async () => {
    const protect = vi.fn().mockRejectedValue(new Error("Disk full"));
    expect(await restoreDataset(timeline, restored, () => false, protect)).toBe(false);
    expect(protect).not.toHaveBeenCalled();
    await expect(restoreDataset(timeline, restored, () => true, protect)).rejects.toThrow("Disk full");
    expect(files.get(timelinePath)).toBe(original);
  });

  it("protects and atomically replaces only the selected dataset, reloading its in-memory records", async () => {
    const protect = vi.fn(async () => {
      expect(() => setManualTimelineOverride(1, "TASK1234", { accepted: "2025-02-01" })).toThrow();
    });
    expect(await restoreDataset(timeline, restored, () => true, protect)).toBe(true);
    expect(protect).toHaveBeenCalledWith({ [timeline]: original });
    expect(getTimelineEntrySync(1, "TASK1234")?.manual?.received).toBe("2025-12-25");
    expect(files.get(timelinePath)).toBe(restored);
    expect(files.get(historyPath)).toBe(historyText);
  });

  it("keeps a competing external revision rather than overwriting it", async () => {
    const external = timelineText("2024-10-10");
    await expect(restoreDataset(timeline, restored, () => true, async () => {
      files.set(timelinePath, external);
    })).rejects.toThrow("Concurrent");
    expect(files.get(timelinePath)).toBe(external);
  });

  it("rolls back on verification failure", async () => {
    failPostcheck = true;
    await expect(restoreDataset(timeline, restored, () => true, async () => {})).rejects.toThrow("I/O fault");
    expect(files.get(timelinePath)).toBe(original);
    expect(getTimelineEntrySync(1, "TASK1234")?.manual?.received).toBe("2026-01-01");
  });

  it("backs up tracking, validates a restore, suspends scheduling and reloads field locks", async () => {
    const path = posix.join(working, TRACKING_FILE);
    const old = JSON.stringify({ version: 1, entries: [{ key: "1:LOCK1234", watched: true }] });
    const next = JSON.stringify({ version: 1, entries: [{ key: "1:LOCK1234", locks: ["title"] }] });
    files.set(path, old);
    expect((await captureMetaFlowData())[TRACKING_FILE]).toBe(old);
    const protect = vi.fn();
    expect(await restoreDataset(TRACKING_FILE, next, () => true, protect)).toBe(true);
    expect(protect).toHaveBeenCalledWith({ [TRACKING_FILE]: old });
    expect(Zotero.Prefs.set).toHaveBeenCalledWith(expect.stringMatching(/maintenance\.background$/), false, true);
    expect(trackingEntries().get("1:LOCK1234")?.locks).toEqual(["title"]);
    expect(files.get(timelinePath)).toBe(original);
    expect(files.get(historyPath)).toBe(historyText);
  });

  it("keeps externally changed or corrupted tracking data intact and does not bypass locks", async () => {
    const path = posix.join(working, TRACKING_FILE);
    files.set(path, JSON.stringify({ version: 1, entries: [] }));
    await loadTracking();
    files.set(path, "broken");
    await expect(editTracking((map) => {
      map.set("1:LOCK1234", { key: "1:LOCK1234", watched: true });
    })).rejects.toThrow();
    await loadTracking();
    expect(trackingBlocked()).toBe(true);
    await expect(editTracking(map => map.clear())).rejects.toThrow();
    expect(files.get(path)).toBe("broken");
  });

  it("stores the exact undone field suggestion without suppressing independent changes", async () => {
    const path = posix.join(working, TRACKING_FILE);
    const key = "2:LOCK1234";
    files.set(path, JSON.stringify({ version: 1, entries: [{ key, changes: ["volume=42", "pages=e123"] }] }));
    await loadTracking();
    await rememberUndo(new Map([[key, ["volume=42"]]]));
    await loadTracking();
    expect(trackingEntries().get(key)).toMatchObject({ suppressed: ["volume=42"], changes: ["pages=e123"] });
  });

  it("refuses to replace an active operation history", async () => {
    files.set(historyPath, historyText.replace("\"status\":\"completed\"", "\"status\":\"running\""));
    await expect(restoreDataset(history, historyText, () => true, async () => {})).rejects.toThrow("active");
  });
});
