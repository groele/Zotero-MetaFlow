import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const files = new Map<string, any>();
const fileMeta = new Map<string, { type: string; lastModified: number; size: number }>();

describe("cache governance, safe I/O, hygiene, and event audit trail", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    files.clear();
    fileMeta.clear();
    vi.stubGlobal("Zotero", {
      Profile: { dir: "D:/ZoteroProfile" },
      DataDirectory: { dir: "D:/ZoteroData" },
      Prefs: { get: () => "" },
      Utilities: { randomString: () => "audit1" },
    });
    vi.stubGlobal("PathUtils", {
      join: (...parts: string[]) => parts.join("/"),
      parent: (p: string) => p.slice(0, p.lastIndexOf("/")),
    });
    vi.stubGlobal("IOUtils", {
      makeDirectory: async () => {},
      exists: async (path: string) => files.has(path),
      stat: async (path: string) => {
        const meta = fileMeta.get(path);
        if (meta)
          return meta;
        const val = files.get(path);
        const size = typeof val === "string" ? val.length : JSON.stringify(val || {}).length;
        return { type: "regular", lastModified: Date.now(), size };
      },
      readJSON: async (path: string) => {
        const val = files.get(path);
        if (val instanceof Error)
          throw val;
        if (typeof val === "string")
          return JSON.parse(val);
        return structuredClone(val);
      },
      writeJSON: async (path: string, value: unknown) => {
        files.set(path, structuredClone(value));
      },
      copy: async (src: string, dest: string) => {
        files.set(dest, structuredClone(files.get(src)));
      },
      remove: async (path: string) => {
        files.delete(path);
        fileMeta.delete(path);
      },
      getChildren: async (dir: string) => [...files.keys()].filter(p => p.startsWith(`${dir}/`)),
    });
  });

  afterEach(async () => {
    const audit = await import("./cache-audit");
    audit.resetCacheAuditSession();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("blocks unsafe custom cache directories inside Zotero DataDirectory or storage", async () => {
    const { validateCustomCacheDirectory } = await import("./cache-paths");
    expect(validateCustomCacheDirectory("")).toEqual({ ok: false, reason: "empty" });
    expect(validateCustomCacheDirectory("d:\\zoterodata\\")).toEqual({ ok: false, reason: "data-root" });
    expect(validateCustomCacheDirectory("D:/ZoteroData/storage")).toEqual({ ok: false, reason: "attachment-storage" });
    expect(validateCustomCacheDirectory("D:/ZoteroData/storage/ABCD1234")).toEqual({ ok: false, reason: "attachment-storage" });
    expect(validateCustomCacheDirectory("D:/ZoteroData/storage/../outside").ok).toBe(false);
    expect(validateCustomCacheDirectory("relative/path").ok).toBe(false);
    expect(validateCustomCacheDirectory("D:/CustomCache/MetaFlow")).toEqual({ ok: true, path: "D:/CustomCache/MetaFlow" });
  });

  it("distinguishes missing, oversized, corrupt JSON, and I/O errors in readJsonOutcome", async () => {
    const { quarantineCorruptCacheFile, readJsonOutcome } = await import("./cache-io");
    expect(await readJsonOutcome("D:/ZoteroProfile/zotero-metaflow-cache/missing.json")).toEqual({ status: "missing" });

    files.set("D:/ZoteroProfile/zotero-metaflow-cache/corrupt.json", "{broken");
    const corrupt = await readJsonOutcome("D:/ZoteroProfile/zotero-metaflow-cache/corrupt.json");
    expect(corrupt.status).toBe("corrupt");
    const qPath = await quarantineCorruptCacheFile("D:/ZoteroProfile/zotero-metaflow-cache/corrupt.json");
    expect(qPath).toContain(".corrupt-");
    expect(files.get(qPath!)).toBe("{broken");

    files.set("D:/ZoteroProfile/zotero-metaflow-cache/oversized.json", { ok: true });
    fileMeta.set("D:/ZoteroProfile/zotero-metaflow-cache/oversized.json", { type: "regular", lastModified: Date.now(), size: 9999 });
    expect(await readJsonOutcome("D:/ZoteroProfile/zotero-metaflow-cache/oversized.json", 512)).toEqual({ status: "oversized", bytes: 9999 });

    files.set("D:/ZoteroProfile/zotero-metaflow-cache/locked.json", new Error("EACCES: permission denied"));
    expect((await readJsonOutcome("D:/ZoteroProfile/zotero-metaflow-cache/locked.json")).status).toBe("io-error");
  });

  it("sweeps only stale MetaFlow temp and old quarantine files without touching user files", async () => {
    const { CORRUPT_RETENTION_MS, STALE_TMP_AGE_MS, sweepOwnedCacheArtifacts } = await import("./cache-hygiene");
    const dir = "D:/ZoteroProfile/zotero-metaflow-cache";
    const now = Date.now();
    files.set(`${dir}/api-cache.json.tmp`, "{}");
    fileMeta.set(`${dir}/api-cache.json.tmp`, { type: "regular", lastModified: now - STALE_TMP_AGE_MS - 1000, size: 2 });
    files.set(`${dir}/.metaflow-write-probe-123.tmp`, "ok");
    fileMeta.set(`${dir}/.metaflow-write-probe-123.tmp`, { type: "regular", lastModified: now - STALE_TMP_AGE_MS - 1000, size: 2 });
    files.set(`${dir}/operation-history-v1.json`, "legacy history");
    files.set(`${dir}/user-notes.txt`, "keep me");
    fileMeta.set(`${dir}/user-notes.txt`, { type: "regular", lastModified: now - CORRUPT_RETENTION_MS - 1000, size: 7 });
    files.set(`${dir}/api-cache.json.corrupt-${now - CORRUPT_RETENTION_MS - 5000}-old1`, "x");
    files.set(`${dir}/api-cache.json.corrupt-${now}-new1`, "x");

    const res = await sweepOwnedCacheArtifacts(dir, now);
    expect(res.removedStaleTmp).toBe(2);
    expect(res.removedOldCorrupt).toBe(1);
    expect(files.has(`${dir}/user-notes.txt`)).toBe(true);
    expect(files.get(`${dir}/operation-history-v1.json`)).toBe("legacy history");
    expect(files.has(`${dir}/api-cache.json.corrupt-${now}-new1`)).toBe(true);
  });

  it("protects the audit file if a corrupt file cannot be quarantined", async () => {
    const auditFile = "D:/ZoteroProfile/zotero-metaflow-cache/cache-audit.json";
    files.set(auditFile, "{corrupt");
    vi.stubGlobal("IOUtils", {
      ...IOUtils,
      copy: async () => {
        throw new Error("access denied");
      },
    });
    const audit = await import("./cache-audit");
    expect((await audit.getCacheAuditStatus()).readOnly).toBe(true);
    await audit.flushCacheAudit();
    expect(files.get(auditFile)).toBe("{corrupt");
  });

  it("enforces whitelist redaction, EventBus emission, and .bak recovery in cache-audit", async () => {
    const emit = vi.fn();
    vi.stubGlobal("addon", { kernel: { bus: { emit } } });
    const audit = await import("./cache-audit");

    const invalid = audit.normalizeCacheAuditEvent({
      id: "e1",
      at: Date.now(),
      category: "clear",
      action: "evil-action",
      target: "api-cache",
      outcome: "ok",
      actor: "user",
    });
    expect(invalid).toBeUndefined();

    const sanitized = audit.normalizeCacheAuditEvent({
      id: "e2",
      at: Date.now(),
      category: "directory",
      action: "directory-rejected",
      target: "directory",
      outcome: "blocked",
      actor: "user",
      noteCode: "C:\\secret\\path",
      metrics: { entries: 3, secret: "leak" },
    } as any);
    expect(sanitized?.noteCode).toBeUndefined();
    expect((sanitized?.metrics as any)?.secret).toBeUndefined();

    await audit.recordCacheAuditEvent({
      category: "clear",
      action: "clear-api-cache",
      target: "api-cache",
      outcome: "ok",
      actor: "user",
      metrics: { entries: 12, bytes: 2048 },
    });
    expect(emit).toHaveBeenCalledWith("cache:audit-recorded", {
      action: "clear-api-cache",
      target: "api-cache",
      outcome: "ok",
    });
    await audit.flushCacheAudit();

    const auditFile = "D:/ZoteroProfile/zotero-metaflow-cache/cache-audit.json";
    files.set(`${auditFile}.bak`, structuredClone(files.get(auditFile)));
    files.set(auditFile, "{corrupt");
    audit.resetCacheAuditSession();
    const recovered = await audit.readCacheAuditEvents();
    expect(recovered.events).toHaveLength(1);
    expect(recovered.events[0].action).toBe("clear-api-cache");
  });
});
