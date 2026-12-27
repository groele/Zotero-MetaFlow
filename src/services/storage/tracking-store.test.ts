import { posix } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheMutation } from "./cache-mutation";
import { replaceTracking, trackingBlocked, trackingEntries } from "./tracking-data";
import { editTracking, loadTracking } from "./tracking-store";

const read = vi.fn<() => Promise<string>>();
const write = vi.fn<(file: string, text: string) => Promise<void>>();
vi.mock("./cache-paths", () => ({
  metaflowCacheDirectory: () => "/profile/metaflow-data",
  ensureMetaFlowCacheDirectory: async () => {},
}));
vi.mock("./cache-safe-paths", () => ({
  safeDirectory: async (path: string) => path,
  inspectPath: async (path: string) => !path.endsWith(".tmp"),
}));
const key = "1:ABCD1234";
const raw = (watched: boolean) => JSON.stringify({ version: 1, entries: [{ key, watched }] });
let file = raw(true);

beforeEach(() => {
  file = raw(true);
  read.mockReset().mockImplementation(async () => file);
  write.mockReset().mockImplementation(async (_, text) => {
    file = text;
  });
  vi.stubGlobal("PathUtils", { join: posix.join });
  vi.stubGlobal("IOUtils", { stat: async () => ({ size: file.length }), readUTF8: read, writeUTF8: write });
});

afterEach(() => {
  replaceTracking(new Map());
  vi.unstubAllGlobals();
});

describe("tracking store generation", () => {
  it.each([false, true])("keeps a newer restore when a superseded read completes late, error=%s", async (fails) => {
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    read.mockImplementationOnce(async () => {
      await waiting;
      if (fails)
        throw new Error("old read failed");
      return raw(true);
    });
    const old = loadTracking();
    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());
    expect(trackingBlocked()).toBe(true);
    file = raw(false);
    await loadTracking();
    release();
    await old;
    expect(trackingEntries().get(key)?.watched).toBe(false);
    expect(trackingBlocked()).toBe(false);
    await editTracking(rows => rows.clear());
    expect(write).toHaveBeenCalledOnce();
  });

  it("discards changes queued before a restore, then permits new changes", async () => {
    await loadTracking();
    const restore = cacheMutation(async () => {
      file = raw(false);
      await loadTracking();
    })();
    const outdated = editTracking(rows => rows.clear());
    await restore;
    await expect(outdated).rejects.toThrow("scope changed");
    expect(write).not.toHaveBeenCalled();
    expect(trackingEntries().get(key)?.watched).toBe(false);
    await editTracking(rows => rows.clear());
    expect(write).toHaveBeenCalledOnce();
  });

  it("waits for a running atomic write before publishing a reload", async () => {
    let release!: () => void;
    write.mockImplementationOnce(async (_, text) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      file = text;
    });
    await loadTracking();
    const save = editTracking(rows => rows.clear());
    await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
    const reload = loadTracking();
    expect(trackingBlocked()).toBe(true);
    release();
    await Promise.all([save, reload]);
    expect(trackingEntries().size).toBe(0);
    expect(trackingBlocked()).toBe(false);
  });
});
