import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renameWithHistory, restoreAttachmentNames } from "./attachment-recovery";

const settings = vi.hoisted(() => ({ enabled: true }));
vi.mock("../preferences/prefs", () => ({ getPref: () => settings.enabled }));
vi.mock("../../utils/item-value-refresh", () => ({ redrawItemValues: vi.fn() }));

const history = "/profile/metaflow-data/attachment-recovery.json";
const files = new Map<string, unknown>();
const digest = "a".repeat(64);
function fixture() {
  const parent = {
    id: 1,
    libraryID: 9,
    key: "PARENT01",
    isEditable: () => true,
    getAttachments: () => [2],
  } as unknown as Zotero.Item;
  let folder = "/storage/key/";
  const att = {
    id: 2,
    libraryID: 9,
    parentItemID: 1,
    key: "CHILD001",
    isEditable: () => true,
    attachmentFilename: "initial.pdf",
    attachmentLinkMode: 0,
    getFilePathAsync: async () => folder + att.attachmentFilename,
    renameAttachmentFile: vi.fn(async (name: string) => {
      const from = folder + att.attachmentFilename;
      if (!files.has(from) || files.has(folder + name))
        return false;
      files.set(folder + name, files.get(from));
      files.delete(from);
      att.attachmentFilename = name;
      return true;
    }),
  };
  vi.stubGlobal("Zotero", { Profile: { dir: "/profile" }, Items: { getAsync: async () => att } });
  files.set(`${folder}initial.pdf`, digest);
  return {
    parent,
    att,
    rename: (name = "new.pdf", signal?: AbortSignal) => renameWithHistory(parent, att as unknown as Zotero.Item, name, signal),
    undo: (signal?: AbortSignal) => restoreAttachmentNames(parent, signal),
    move: () => {
      folder = "/different/";
      files.set(folder + att.attachmentFilename, digest);
    },
  };
}

beforeEach(() => {
  files.clear();
  settings.enabled = true;
  vi.stubGlobal("PathUtils", { join: (...parts: string[]) => parts.join("/"), parent: (path: string) => path.slice(0, path.lastIndexOf("/")), normalize: (path: string) => path });
  vi.stubGlobal("IOUtils", {
    makeDirectory: vi.fn(),
    stat: async (path: string) => {
      if (path === "/profile" || path === "/profile/metaflow-data")
        return { type: "directory" };
      if (!files.has(path))
        throw new DOMException("Missing file", "NotFoundError");
      return { size: 10, type: "regular" };
    },
    getFile: async () => ({ isSymlink: () => false }),
    exists: async (path: string) => files.has(path),
    computeHexDigest: async (path: string) => files.get(path),
    readUTF8: async (path: string) => JSON.stringify(files.get(path)),
    writeUTF8: async (path: string, text: string) => files.set(path, JSON.parse(text)),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("recorded attachment basename recovery", () => {
  it("persists intent and restores only the most recent change per attachment", async () => {
    const f = fixture();
    expect(await f.rename()).toBe(true);
    expect(await f.rename("final.pdf")).toBe(true);
    const stored = JSON.stringify(files.get(history));
    expect(stored).not.toContain("/storage");
    expect(stored).toContain("initial.pdf");
    expect(await f.undo()).toEqual({ restored: 1, skipped: 0 });
    expect(f.att.attachmentFilename).toBe("new.pdf");
    expect(await f.undo()).toEqual({ restored: 1, skipped: 0 });
    expect(f.att.attachmentFilename).toBe("initial.pdf");
    expect(await f.undo()).toEqual({ restored: 0, skipped: 0 });
  });

  it.each(["occupied", "content", "path", "readonly", "linked", "parent", "key", "deleted"])("keeps both files intact on %s changes", async (reason) => {
    const f = fixture();
    expect(await f.rename()).toBe(true);
    if (reason === "occupied")
      files.set("/storage/key/initial.pdf", "other");
    if (reason === "content")
      files.set("/storage/key/new.pdf", "b".repeat(64));
    if (reason === "path")
      f.move();
    if (reason === "readonly")
      f.att.isEditable = () => false;
    if (reason === "linked")
      f.att.attachmentLinkMode = 2;
    if (reason === "parent")
      f.att.parentItemID++;
    if (reason === "key")
      f.att.key = "CHILD002";
    if (reason === "deleted")
      Object.assign(f.att, { deleted: true });
    const snapshot = new Map(files);
    expect(await f.undo()).toEqual({ restored: 0, skipped: 1 });
    expect(f.att.renameAttachmentFile).toHaveBeenCalledTimes(1);
    expect(files).toEqual(snapshot);
  });

  it("does not overwrite invalid records or rename without recovery when enabled", async () => {
    const f = fixture();
    files.set(history, { version: 2, entries: [] });
    await expect(f.rename()).rejects.toThrow();
    expect(f.att.renameAttachmentFile).not.toHaveBeenCalled();
    expect(files.get(history)).toEqual({ version: 2, entries: [] });
  });

  it("refuses redirected storage and a pending atomic write", async () => {
    const f = fixture();
    files.set(`${history}.tmp`, "pending");
    await expect(f.rename()).rejects.toThrow();
    files.delete(`${history}.tmp`);
    vi.stubGlobal("IOUtils", { ...IOUtils, getFile: async () => ({ isSymlink: () => true }) });
    await expect(f.rename()).rejects.toThrow();
    expect(f.att.renameAttachmentFile).not.toHaveBeenCalled();
  });

  it("honors cancellation, unsafe names, and the history preference", async () => {
    const f = fixture();
    await expect(f.rename("new.pdf", AbortSignal.abort())).rejects.toThrow();
    expect(await f.rename("../bad.pdf")).toBe(-1);
    expect(f.att.renameAttachmentFile).not.toHaveBeenCalled();
    settings.enabled = false;
    expect(await f.rename()).toBe(true);
    expect(files.has(history)).toBe(false);
    expect(await f.undo()).toEqual({ restored: 0, skipped: 0 });
  });

  it("serializes concurrent attempts and forgets a rejected rename", async () => {
    const f = fixture();
    f.att.renameAttachmentFile.mockResolvedValueOnce(false);
    expect(await Promise.all([f.rename(), f.rename("conflict.pdf")])).toEqual([false, false]);
    expect(f.att.renameAttachmentFile).toHaveBeenCalledTimes(1);
    expect(await f.undo()).toEqual({ restored: 0, skipped: 0 });
  });
});
