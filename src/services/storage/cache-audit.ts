import type {
  CacheAuditAction,
  CacheAuditActor,
  CacheAuditCategory,
  CacheAuditEvent,
  CacheAuditInput,
  CacheAuditMetrics,
  CacheAuditOutcome,
  CacheAuditStoreData,
  CacheAuditTarget,
} from "./cache-audit-policy";
import { resolveAddonHost, resolveZoteroHost } from "../../kernel/host-globals";
import { createLogger } from "../../utils/logger";
import {
  boundCacheAuditEvents,
  CACHE_AUDIT_BYTES,
  normalizeCacheAuditEvent,
} from "./cache-audit-policy";
import { quarantineCorruptCacheFile, readJsonOutcome } from "./cache-io";
import { cacheMutation } from "./cache-mutation";
import { CACHE_AUDIT_FILE, ensureMetaFlowCacheDirectory, metaflowCacheDirectory } from "./cache-paths";

export type {
  CacheAuditAction,
  CacheAuditActor,
  CacheAuditCategory,
  CacheAuditEvent,
  CacheAuditInput,
  CacheAuditMetrics,
  CacheAuditOutcome,
  CacheAuditStoreData,
  CacheAuditTarget,
};
export { boundCacheAuditEvents, CACHE_AUDIT_BYTES, CACHE_AUDIT_LIMIT, normalizeCacheAuditEvent } from "./cache-audit-policy";

const logger = createLogger("cache-audit");

export class CacheAuditStore {
  private ready?: Promise<void>;
  private events: CacheAuditEvent[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private writes = Promise.resolve();
  private generation = 0;
  private revision = 0;
  private dirty = false;
  private queuedRevision = -1;
  private healthy = false;
  private persisted?: CacheAuditStoreData;
  private readOnly = false;
  private writeFailed = false;

  constructor(public readonly file?: string) {}

  private async load() {
    this.ready ||= (async () => {
      if (!this.file || typeof IOUtils === "undefined")
        return;
      let sawIoError = false;
      for (const candidate of [this.file, `${this.file}.bak`]) {
        const outcome = await readJsonOutcome<Partial<CacheAuditStoreData>>(candidate, CACHE_AUDIT_BYTES * 2);
        if (outcome.status === "missing")
          continue;
        if (outcome.status === "io-error" || outcome.status === "oversized") {
          sawIoError = true;
          if (candidate === this.file) {
            this.readOnly = true;
            return;
          }
          continue;
        }
        if (outcome.status === "corrupt") {
          if (!await quarantineCorruptCacheFile(candidate)) {
            this.readOnly = true;
            return;
          }
          continue;
        }
        const data = outcome.data;
        if (typeof data?.version === "number" && data.version > 1) {
          this.readOnly = true;
          return;
        }
        if (data?.version !== 1 || !Array.isArray(data.events))
          continue;
        this.events = boundCacheAuditEvents(data.events);
        this.healthy = candidate === this.file;
        this.persisted = {
          version: 1,
          updatedAt: typeof data.updatedAt === "number" && Number.isFinite(data.updatedAt) ? data.updatedAt : 0,
          events: this.events,
        };
        if (!this.healthy || this.events.length !== data.events.length) {
          this.dirty = true;
          this.revision++;
        }
        return;
      }
      if (sawIoError)
        this.readOnly = true;
    })();
    await this.ready;
  }

  public async read(): Promise<CacheAuditStoreData> {
    await this.load();
    return JSON.parse(JSON.stringify({
      version: 1,
      updatedAt: this.persisted?.updatedAt || 0,
      events: boundCacheAuditEvents(this.events),
    })) as CacheAuditStoreData;
  }

  public async status() {
    await this.load();
    return {
      events: this.events.length,
      readOnly: this.readOnly,
      writeFailed: this.writeFailed,
    };
  }

  public async append(input: CacheAuditInput): Promise<CacheAuditEvent | undefined> {
    const token = this.generation;
    const host = resolveZoteroHost();
    const randomSuffix = host?.Utilities?.randomString?.() || Math.random().toString(36).slice(2, 10);
    const entry = normalizeCacheAuditEvent({
      ...input,
      id: input.id || `${Date.now()}-${randomSuffix}`,
      at: input.at ?? Date.now(),
    });
    await this.load();
    if (!entry || token !== this.generation || this.readOnly)
      return undefined;
    this.events = boundCacheAuditEvents([...this.events, entry]);
    this.dirty = true;
    this.revision++;
    clearTimeout(this.timer);
    if (this.file && typeof IOUtils !== "undefined") {
      this.timer = setTimeout(() => {
        this.timer = undefined;
        void this.flush().catch(error => logger.debug("Cache audit write failed", error));
      }, 500);
    }
    return entry;
  }

  public async flush(clearBackup = false): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.file || typeof IOUtils === "undefined" || typeof IOUtils.writeJSON !== "function")
      return;
    await this.load();
    const retained = boundCacheAuditEvents(this.events);
    const lengthChanged = retained.length !== this.events.length;
    this.events = retained;
    if (lengthChanged) {
      this.dirty = true;
      this.revision++;
    }
    if (this.readOnly || (!this.dirty && this.healthy))
      return this.writes;
    const rev = this.revision;
    if (this.queuedRevision === rev)
      return this.writes;
    this.queuedRevision = rev;
    const targetFile = this.file;
    const snapshot: CacheAuditStoreData = { version: 1, updatedAt: Date.now(), events: retained };
    this.writes = this.writes.catch(() => {}).then(async () => {
      await ensureMetaFlowCacheDirectory(PathUtils.parent(targetFile)!);
      if (!clearBackup && this.persisted)
        await IOUtils.writeJSON(`${targetFile}.bak`, { ...this.persisted, events: lengthChanged ? retained : this.persisted.events }, { tmpPath: `${targetFile}.bak.tmp` });
      await IOUtils.writeJSON(targetFile, snapshot, { tmpPath: `${targetFile}.tmp` });
      if (clearBackup)
        await IOUtils.writeJSON(`${targetFile}.bak`, snapshot, { tmpPath: `${targetFile}.bak.tmp` });
      this.healthy = true;
      this.writeFailed = false;
      this.persisted = snapshot;
      if (this.revision === rev)
        this.dirty = false;
    }).catch((error) => {
      this.writeFailed = true;
      if (this.queuedRevision === rev)
        this.queuedRevision = -1;
      throw error;
    });
    return this.writes;
  }

  public async clear(): Promise<void> {
    await this.load();
    if (this.readOnly)
      throw new Error("A newer cache audit format must be cleared by its owning plugin version.");
    this.generation++;
    this.events = [];
    this.revision++;
    this.dirty = true;
    await this.flush(true);
  }

  public resetSession(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.events = [];
    this.ready = undefined;
    this.dirty = false;
    this.readOnly = false;
    this.writeFailed = false;
    this.queuedRevision = -1;
    this.persisted = undefined;
    this.healthy = false;
    this.generation++;
    this.revision++;
  }
}

let store: CacheAuditStore | undefined;

export function cacheAuditPath(): string | undefined {
  const host = resolveZoteroHost();
  return typeof IOUtils !== "undefined" && typeof PathUtils !== "undefined" && host?.Profile?.dir
    ? PathUtils.join(metaflowCacheDirectory(), CACHE_AUDIT_FILE)
    : undefined;
}

function auditStore(): CacheAuditStore {
  const file = cacheAuditPath();
  if (!store || store.file !== file)
    store = new CacheAuditStore(file);
  return store;
}

export async function appendCacheAuditEvent(input: CacheAuditInput): Promise<CacheAuditEvent | undefined> {
  try {
    const recorded = await auditStore().append(input);
    if (recorded) {
      resolveAddonHost()?.kernel?.bus?.emit("cache:audit-recorded", {
        action: recorded.action,
        target: recorded.target,
        outcome: recorded.outcome,
      });
    }
    return recorded;
  }
  catch (error) {
    logger.debug("Cache audit recording failed", error);
    return undefined;
  }
}

export const readCacheAuditEvents = () => auditStore().read();
export const getCacheAuditStatus = () => auditStore().status();
export const clearCacheAuditEvents = cacheMutation(async () => {
  const target = auditStore();
  await target.clear();
  const event = await appendCacheAuditEvent({ category: "clear", action: "clear-audit-log", target: "cache-audit", outcome: "ok", actor: "user" });
  if (!event)
    throw new Error("Could not append the audit clear event");
  await target.flush();
});
export const flushCacheAudit = () => store?.flush() || Promise.resolve();
export function resetCacheAuditSession(): void {
  store?.resetSession();
  store = undefined;
}

export async function exportCacheAuditJson(): Promise<string> {
  const data = await readCacheAuditEvents();
  return `${JSON.stringify({ format: "metaflow-cache-audit", ...data, exportedAt: new Date().toISOString() }, null, 2)}\n`;
}

export const recordCacheAuditEvent = cacheMutation(appendCacheAuditEvent);
