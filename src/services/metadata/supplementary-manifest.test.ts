import type { SupplementaryFileCandidate } from "./supplementary-patterns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractSupplementaryLinksFromHTML } from "./supplementary-html";
import * as local from "./supplementary-local";
import { startSupplementaryManifest } from "./supplementary-manifest";

const settings = vi.hoisted(() => ({ enabled: true, head: vi.fn() }));
vi.mock("../preferences/prefs", () => ({ getPref: () => settings.enabled }));
vi.mock("./supplementary-transfer", () => ({ checkRemoteSizeLimit: settings.head, MAX_ZIP_ARCHIVE_BYTES: 800 }));

const item = { libraryID: 1, key: "PARENT01" } as Zotero.Item;
const candidates: SupplementaryFileCandidate[] = ["data.cif", "measured.csv", "extra.pdf", "movie.mp4"].map(filename => ({
  filename,
  url: `https://example.org/${filename}?token=secret`,
  source: "publisher-html",
}));
const digest = "a".repeat(64);
const source = "Code availability: https://github.com/lab/research?token=secret";
const begin = (limit = 100, text = "") => startSupplementaryManifest(item, candidates, limit, "all", text);
const success = { ok: true, attachedCount: 1, skippedCount: 0 } as const;
let stored: { version: number; entries: Array<Record<string, unknown>> } | undefined;

beforeEach(() => {
  settings.enabled = true;
  stored = undefined;
  settings.head.mockReset().mockResolvedValue({ contentLength: 80, etag: "\"first\"" });
  vi.stubGlobal("Zotero", { Profile: { dir: "/profile" } });
  vi.stubGlobal("PathUtils", { join: (...parts: string[]) => parts.join("/"), parent: (path: string) => path.slice(0, path.lastIndexOf("/")), normalize: (path: string) => path });
  vi.stubGlobal("IOUtils", {
    makeDirectory: vi.fn(),
    exists: async () => !!stored,
    stat: async (path: string) => {
      if (path === "/profile" || path === "/profile/metaflow-data")
        return { type: "directory" };
      if (!stored || path.endsWith(".tmp"))
        throw new DOMException("Missing file", "NotFoundError");
      return { size: 600, type: "regular" };
    },
    getFile: async () => ({ isSymlink: () => false }),
    readUTF8: async () => JSON.stringify(stored),
    writeUTF8: async (_path: string, text: string) => {
      stored = JSON.parse(text);
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("supplementary material inventory", () => {
  it("batches at most eight identifier digests, keeps candidate order and stops on cancellation", async () => {
    const files = Array.from({ length: 19 }, (_, i) => ({ ...candidates[0], filename: `file${i}.cif`, url: `https://example.org/${i}` }));
    const controller = new AbortController();
    let active = 0;
    let peak = 0;
    let calls = 0;
    const hash = vi.spyOn(local, "computeSha256Hex").mockImplementation(async () => {
      const id = ++calls;
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return String(id).padStart(64, "0");
    });
    try {
      const run = await startSupplementaryManifest(item, files, 100, "all", "");
      await run!.save();
      expect(peak).toBe(8);
      expect(stored?.entries.map(row => row.name)).toEqual(files.map(file => file.filename));
      expect(stored?.entries.map(row => Number(row.id))).toEqual(files.map((_, i) => i + 1));
      hash.mockClear().mockImplementation(async () => {
        await Promise.resolve();
        controller.abort();
        return digest;
      });
      expect(await startSupplementaryManifest(item, files, 100, "all", "", controller.signal)).toBeUndefined();
      expect(hash).toHaveBeenCalledTimes(8);
    }
    finally {
      hash.mockRestore();
    }
  });

  it("persists bounded per-file states and only skips a verified same-version download", async () => {
    const run = await begin(100, source);
    await run!.record(0, success, [{ name: "data.cif", state: "attached", digest, bytes: 80, etag: "\"first\"" }]);
    await run!.record(1, { ok: false, reason: "HTTP 403 secret" }, []);
    await run!.record(2, { ok: false, reason: "exceeds size limit" }, []);
    await run!.save();
    expect(stored?.entries.map(row => row.state)).toEqual(["attached", "restricted", "oversized", "pending", "reference"]);
    expect(stored?.entries.map(row => row.kind)).toEqual(["structure", "file", "file", "video", "code"]);
    expect(JSON.stringify(stored)).not.toMatch(/secret|https:|first/);
    const retry = await begin();
    expect(await retry!.skip(0, new Set())).toBeUndefined();
    expect(settings.head).not.toHaveBeenCalled();
    expect(await retry!.skip(0, new Set([digest]))).toBe("existing");
    expect(await retry!.skip(1, new Set())).toBe("restricted");
    expect(await retry!.skip(2, new Set())).toBe("oversized");
    expect(await retry!.skip(3, new Set())).toBeUndefined();
    const largerLimit = await begin(101);
    expect(await largerLimit!.skip(1, new Set())).toBe("restricted");
    expect(await largerLimit!.skip(2, new Set())).toBeUndefined();
    expect(settings.head).toHaveBeenCalledTimes(1);
    await retry!.save();
    expect(stored?.entries).toHaveLength(5);
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 86400_001);
    const later = await begin();
    expect(await later!.skip(1, new Set())).toBeUndefined();
    expect(await later!.skip(2, new Set())).toBeUndefined();
  });

  it.each([["\"changed\"", 80], ["W/\"first\"", 80], ["\"first\"", 81], ["", 80]])("rechecks unverified or altered payloads (%s, %d)", async (etag, contentLength) => {
    const run = await begin();
    await run!.record(0, success, [{ name: "data.cif", state: "attached", digest, bytes: 80, etag: "\"first\"" }]);
    await run!.save();
    settings.head.mockResolvedValue({ etag, contentLength });
    expect(await (await begin())!.skip(0, new Set([digest]))).toBeUndefined();
  });

  it("keeps archive members separate and never skips an archive based on a member's error", async () => {
    const zip = () => startSupplementaryManifest(item, [{ source: "europepmc", url: "https://europepmc.org/files", filename: "extra.zip" }], 100, "all", "");
    const run = await zip();
    await run!.record(0, success, [{ name: "a.pdf", state: "attached", digest }, { name: "b.pdf", state: "oversized" }]);
    await run!.save();
    expect(stored?.entries.map(row => row.name)).toEqual(["a.pdf", "b.pdf"]);
    expect(await (await zip())!.skip(0, new Set([digest]))).toBeUndefined();
  });

  it("respects item scope, preference and cancellation", async () => {
    const run = await begin();
    await run!.record(0, { ok: false, reason: "HTTP 403" }, []);
    await run!.save();
    const other = await startSupplementaryManifest({ ...item, libraryID: 2 } as Zotero.Item, candidates, 100, "all", "");
    expect(await other!.skip(0, new Set())).toBeUndefined();
    expect(await startSupplementaryManifest(item, candidates, 100, "all", "", AbortSignal.abort())).toBeUndefined();
    settings.enabled = false;
    expect(await begin()).toBeUndefined();
    expect(await run!.skip(0, new Set())).toBeUndefined();
  });

  it("verifies the entire archive and every extracted member before skipping the ZIP", async () => {
    const zip = () => startSupplementaryManifest(item, [{ source: "europepmc", url: "https://europepmc.org/files", filename: "extra.zip" }], 100, "all", "");
    const run = await zip();
    const other = "b".repeat(64);
    await run!.record(0, { ...success, attachedCount: 2 }, [
      { name: "a.pdf", state: "attached", digest, bytes: 80, etag: "\"first\"" },
      { name: "b.pdf", state: "attached", digest: other, bytes: 80, etag: "\"first\"" },
    ]);
    await run!.save();
    const next = (await zip())!;
    expect(await next.skip(0, new Set([digest]))).toBeUndefined();
    expect(settings.head).not.toHaveBeenCalled();
    expect(await next.skip(0, new Set([digest, other]))).toBe("existing");
    expect(next.verifiedCount(0)).toBe(2);
    expect(settings.head).toHaveBeenCalledTimes(1);
    stored!.entries.shift();
    expect(await (await zip())!.skip(0, new Set([digest, other]))).toBeUndefined();
  });

  it("keeps a verified record outside this run's file budget and stores no transport details", async () => {
    const first = await begin();
    await first!.record(1, success, [{ name: "data.csv", state: "attached", digest, bytes: 80, etag: "\"first\"" }]);
    await first!.save();
    const limited = await begin();
    await limited!.record(0, { ok: false, reason: "Invalid HTML from https://example.org?access_token=secret" }, []);
    await limited!.save();
    expect(stored?.entries.find(e => e.name === "data.cif")).toMatchObject({ state: "failed", failure: "payload" });
    expect(JSON.stringify(stored)).not.toMatch(/secret|https:/);
    expect(await (await begin())!.skip(1, new Set([digest]))).toBe("existing");
  });

  it("labels source data only when the figure number is explicit and unambiguous", () => {
    const links = (label: string) => extractSupplementaryLinksFromHTML(`<a href="/supplementary/figure.csv">${label}</a>`, "https://example.org")[0];
    expect(links("Source data Figure 3a")).toMatchObject({ figure: "3a", kind: "related-dataset" });
    for (const label of ["Source data", "Supplementary Figure S1", "Source Data Fig. 3 and 4", "Source Data Fig. 3–4", "Source Data Fig. 3 and Fig. 4"])
      expect(links(label).figure).toBeUndefined();
  });
});
