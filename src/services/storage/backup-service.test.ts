import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backupDirectory, chooseBackupRoot, runDueBackup, saveBackup, startBackups, stopBackups } from "./backup-service";

const { capture, save, validateRoot } = vi.hoisted(() => ({
  capture: vi.fn(),
  save: vi.fn(),
  validateRoot: vi.fn(),
}));
vi.mock("./backup-data", () => ({
  flushBackupData: async () => {},
  captureMetaFlowData: capture,
  hasBackupData: (files: object) => Boolean(Object.keys(files).length),
}));
vi.mock("../../backup/snapshots", () => ({
  createBackup: (options: { plugin: string }) => ({
    save,
    validateRoot,
    directory: (root: string) => `${root || "D:/Zotero Flow"}/${options.plugin}`,
  }),
}));

const prefix = "extensions.zotero.metaflow.backup.";
const prefs = new Map<string, unknown>();
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
  prefs.clear();
  capture.mockReset().mockResolvedValue({ "publication-timeline.json": "{}" });
  save.mockReset().mockResolvedValue("snapshot");
  validateRoot.mockReset().mockImplementation(async s => s);
  vi.stubGlobal("IOUtils", {});
  vi.stubGlobal("PathUtils", {});
  vi.stubGlobal("Zotero", {
    Prefs: {
      get: (k: string) => prefs.get(k),
      set: (k: string, v: unknown) => { prefs.set(k, v); },
    },
  });
});
afterEach(async () => {
  await stopBackups();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("metaFlow backup lifecycle", () => {
  it("runs one delayed startup, coalesces due work and drains timers", async () => {
    startBackups();
    startBackups();
    await vi.advanceTimersByTimeAsync(20_001);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("", expect.any(Object), "auto", 11);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(save).toHaveBeenCalledTimes(1);
    await stopBackups();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("uses independent custom paths and does not disable manual snapshots", async () => {
    prefs.set(`${prefix}auto`, false);
    expect(backupDirectory()).toBe("D:/Zotero Flow/MetaFlow");
    await chooseBackupRoot("E:/Archive");
    await runDueBackup();
    expect(capture).not.toHaveBeenCalled();
    expect(backupDirectory()).toBe("E:/Archive/MetaFlow");
    await saveBackup("manual");
    expect(save).toHaveBeenCalledWith("E:/Archive", expect.any(Object), "manual", 11);
    expect([...prefs.keys()].every(k => k.startsWith(prefix))).toBe(true);
    validateRoot.mockRejectedValueOnce(new Error("Invalid"));
    await expect(chooseBackupRoot("C:/Unsafe")).rejects.toThrow();
    expect(backupDirectory()).toBe("E:/Archive/MetaFlow");
    await chooseBackupRoot("");
    expect(backupDirectory()).toBe("D:/Zotero Flow/MetaFlow");
  });

  it("suppresses no-data snapshots and retries failures without claiming success", async () => {
    capture.mockResolvedValueOnce({});
    await runDueBackup();
    expect(save).not.toHaveBeenCalled();
    save.mockRejectedValueOnce(new Error("Disk failure"));
    await Promise.all([runDueBackup(), runDueBackup()]);
    expect(save).toHaveBeenCalledTimes(1);
    expect(prefs.get(`${prefix}lastCheck`)).toBeUndefined();
    expect(prefs.get(`${prefix}lastResult`)).toContain("failed");
    await runDueBackup();
    expect(save).toHaveBeenCalledTimes(2);
    expect(prefs.get(`${prefix}lastCheck`)).toBeTruthy();
  });
});
