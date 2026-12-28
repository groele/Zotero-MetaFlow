import { afterEach, expect, it, vi } from "vitest";
import { scanAttachments } from "./attachment-audit";
import { readLocalFileAuditMeta } from "./attachment-hygiene";

vi.mock("../../utils/locale", () => ({ getString: (id: string) => id }));
vi.mock("../preferences/prefs", () => ({ getPref: (id: string, fallback: unknown) => id === "duplicates.hygiene.classifyRoles" ? false : fallback }));

afterEach(() => vi.unstubAllGlobals());

it("reads file contents only for potential duplicates in a large batch", async () => {
  const ids = Array.from({ length: 1000 }, (_, i) => i + 1);
  const digest = vi.fn(async () => "b".repeat(64));
  const exists = vi.fn(async () => true);
  const stat = vi.fn(async (path: string) => ({ size: path === "1000" ? 1 : Number(path) }));
  vi.stubGlobal("IOUtils", {
    stat,
    exists,
    computeHexDigest: digest,
  });
  vi.stubGlobal("Zotero", {
    Items: { getAsync: async (id: number) => ({ id, key: String(id), getFilePathAsync: () => String(id), getField: () => "SI" }) },
  });
  const parent = { id: 2000, getAttachments: () => ids, getField: () => "Paper" } as unknown as Zotero.Item;
  const result = await scanAttachments(parent);
  expect(digest).toHaveBeenCalledTimes(2);
  expect(stat).toHaveBeenCalledTimes(1002);
  expect(exists).not.toHaveBeenCalled();
  expect(result.audit).toHaveLength(1000);
  expect(result.audit.filter(row => row.role === "copy")).toMatchObject([{ id: 1000, duplicateOf: 1 }]);
});

it("only reports a missing file when the fallback probe confirms it", async () => {
  const computeHexDigest = vi.fn();
  vi.stubGlobal("IOUtils", {
    stat: vi.fn().mockRejectedValue(new Error("cannot stat")),
    exists: vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true).mockRejectedValueOnce(new Error("denied")),
    computeHexDigest,
  });
  expect(await readLocalFileAuditMeta("missing")).toEqual({ exists: false });
  expect(await readLocalFileAuditMeta("inaccessible")).toEqual({ exists: true, unverified: true });
  expect(await readLocalFileAuditMeta("denied")).toEqual({ exists: true, unverified: true });
  expect(computeHexDigest).not.toHaveBeenCalled();
});

it("does not treat partial file reads as a complete hash", async () => {
  vi.stubGlobal("IOUtils", {
    stat: async () => ({ size: 12 }),
    exists: async () => true,
    read: async () => new Uint8Array(10),
  });
  expect(await readLocalFileAuditMeta("/test/file")).toEqual({ exists: true, unverified: true });
});
