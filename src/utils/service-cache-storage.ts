import { resolveZoteroHost } from "../kernel/host-globals";
import { recordCacheAuditEvent } from "./cache-audit";
import { quarantineCorruptCacheFile, readJsonOutcome } from "./cache-io";
import { cacheMutation } from "./cache-mutation";
import { API_CACHE_FILE, ensureMetaFlowCacheDirectory, metaflowCacheDirectory } from "./cache-paths";
import { createLogger } from "./logger";
import { SERVICE_CACHE_ENTRY_BYTES, SERVICE_CACHE_TTL, serviceCacheBytes, serviceCacheLimit, serviceCacheTTL } from "./service-cache-policy";

interface StoredResponse { status: number; response: string; responseText?: string }
interface Entry { expires: number; value?: StoredResponse; alias?: string }
export type ServiceNamespace = "easyscholar" | "semantic-scholar" | "crossref";
export interface ServiceNamespaceStats { entries: number; bytes: number }
const logger = createLogger("service-cache");
const textEncoder = new TextEncoder();
const entries = new Map<string, Entry>();
const sizes = new Map<string, number>();
let bytes = 0;
let ready: Promise<void> | undefined;
let loadedFile: string | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let writes = Promise.resolve(true);
let generation = 0;
let session = 0;
let revision = 0;
let dirty = false;
let queuedRevision = -1;
let readOnly = false;
let writeBlocked = false;
let writeFailed = false;
const validKey = /^(?:easyscholar|semantic-scholar|crossref):[a-f0-9]{32}$/;
function path() {
  const host = resolveZoteroHost();
  return typeof IOUtils !== "undefined" && host?.Profile?.dir ? PathUtils.join(metaflowCacheDirectory(), API_CACHE_FILE) : undefined;
}
const digest = (key: string) => `${key.slice(0, key.indexOf(":"))}:${resolveZoteroHost().Utilities.Internal.md5(key)}`;
function remove(key: string) {
  bytes -= sizes.get(key) || 0;
  sizes.delete(key);
  const primary = entries.get(key)?.value;
  entries.delete(key);
  if (primary) {
    for (const [alias, entry] of entries) {
      if (entry.alias === key)
        remove(alias);
    }
  }
}
function entryBytes(key: string, entry: Entry): number {
  if (!entry.value)
    return textEncoder.encode(JSON.stringify([key, entry])).byteLength + 1;
  const { response, responseText } = entry.value;
  if (!responseText || response === responseText) {
    delete entry.value.responseText;
    const bodyBytes = textEncoder.encode(JSON.stringify(response)).byteLength;
    return key.length + String(entry.expires).length + bodyBytes + 40;
  }
  return textEncoder.encode(JSON.stringify([key, entry])).byteLength + 1;
}

function put(key: string, entry: Entry) {
  const size = entryBytes(key, entry);
  if (size > SERVICE_CACHE_ENTRY_BYTES || (entry.alias && !entries.get(entry.alias)?.value))
    return false;
  remove(key);
  entries.set(key, entry);
  sizes.set(key, size);
  bytes += size;
  const maxEntries = serviceCacheLimit();
  const maxBytes = serviceCacheBytes();
  while (entries.size > maxEntries || bytes > maxBytes - 128)
    remove(entries.keys().next().value!);
  return true;
}

function touch(key: string) {
  const entry = entries.get(key);
  if (entry) {
    entries.delete(key);
    entries.set(key, entry);
  }
}

async function load() {
  const currentFile = path();
  if (loadedFile && currentFile !== loadedFile)
    resetServiceCacheSession();
  loadedFile = currentFile;
  ready ||= (async () => {
    const token = session;
    const file = currentFile;
    if (!file)
      return;
    interface Snapshot { version?: number; entries?: [string, Entry][] }
    let outcome = await readJsonOutcome<Snapshot>(file, serviceCacheBytes() * 2);
    const legacy = outcome.status === "missing" && typeof PathUtils.parent === "function";
    if (legacy)
      outcome = await readJsonOutcome<Snapshot>(PathUtils.join(PathUtils.parent(file)!, "api-responses-v1.json"), serviceCacheBytes() * 2);
    if (token !== session)
      return;
    if (outcome.status === "missing")
      return;
    if (outcome.status === "io-error") {
      writeBlocked = true;
      (logger.warn ?? logger.debug)("Protecting existing API cache after read error", outcome.error);
      void recordCacheAuditEvent({ category: "security", action: "readonly-protected", target: "api-cache", outcome: "blocked", actor: "system", noteCode: "io-error" });
      return;
    }
    if (outcome.status === "oversized") {
      writeBlocked = true;
      (logger.warn ?? logger.debug)("Protecting oversized API cache from silent overwrite", outcome.bytes);
      void recordCacheAuditEvent({ category: "security", action: "readonly-protected", target: "api-cache", outcome: "blocked", actor: "system", metrics: { bytes: outcome.bytes }, noteCode: "oversized" });
      return;
    }
    if (outcome.status === "corrupt") {
      const quarantined = await quarantineCorruptCacheFile(file);
      if (!quarantined)
        writeBlocked = true;
      (logger.warn ?? logger.debug)("Quarantined corrupt API cache", quarantined || "copy-unavailable");
      void recordCacheAuditEvent({ category: "recovery", action: "corrupt-quarantined", target: "api-cache", outcome: "warning", actor: "system", noteCode: quarantined ? "quarantined" : "unrecoverable" });
      return;
    }

    const data = outcome.data;
    if ((data?.version || 0) > 3) {
      readOnly = true;
      void recordCacheAuditEvent({ category: "security", action: "readonly-protected", target: "api-cache", outcome: "blocked", actor: "system", noteCode: "version-protected" });
      return;
    }
    if (![1, 2, 3].includes(data?.version || 0) || !Array.isArray(data.entries)) {
      const quarantined = await quarantineCorruptCacheFile(file);
      if (!quarantined)
        writeBlocked = true;
      void recordCacheAuditEvent({ category: "recovery", action: "corrupt-quarantined", target: "api-cache", outcome: "warning", actor: "system", noteCode: quarantined ? "invalid-schema" : "unrecoverable" });
      return;
    }

    const valid: [string, Entry][] = [];
    for (const row of data.entries.slice(-serviceCacheLimit())) {
      if (!Array.isArray(row) || row.length !== 2)
        continue;
      const [key, entry] = row;
      if (typeof key !== "string" || !validKey.test(key) || !Number.isFinite(entry?.expires))
        continue;
      const ttl = serviceCacheTTL(key.split(":")[0]);
      const legacyTTL = data.version === 1 ? 6 * 60 * 60_000 : SERVICE_CACHE_TTL;
      const expires = data.version === 3 ? entry.expires : Math.min(entry.expires, entry.expires - legacyTTL + ttl);
      if (expires <= Date.now() || expires > Date.now() + ttl)
        continue;
      if ((entry.value?.status === 200 && typeof entry.value.response === "string") || (typeof entry.alias === "string" && validKey.test(entry.alias) && entry.alias.split(":")[0] === key.split(":")[0] && entry.alias !== key)) {
        const response = entry.value?.response;
        const responseText = entry.value?.responseText && entry.value.responseText !== response ? entry.value.responseText : undefined;
        valid.push([key, entry.value ? { expires, value: responseText ? { status: 200, response: response!, responseText } : { status: 200, response: response! } } : { expires, alias: entry.alias }]);
      }
    }
    for (const [key, entry] of valid.filter(([, entry]) => entry.value))
      put(key, entry);
    for (const [key, entry] of valid.filter(([, entry]) => entry.alias))
      put(key, entry);
    dirty = legacy || data.version !== 3 || entries.size !== data.entries.length;
    if (dirty)
      revision++;
  })();
  await ready;
}

function schedule() {
  if (!path() || readOnly || writeBlocked)
    return;
  dirty = true;
  revision++;
  clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    void flushServiceCache();
  }, 500);
}

async function readServiceCacheImpl(key: string) {
  if (!path())
    return;
  await load();
  const hash = digest(key);
  const entry = entries.get(hash);
  const target = entry?.alias ? entries.get(entry.alias) : entry;
  const expires = Math.min(entry?.expires || 0, target?.expires || 0);
  if (!target?.value || expires <= Date.now()) {
    if (entry) {
      remove(hash);
      schedule();
    }
    return;
  }
  if (entry?.alias)
    touch(entry.alias);
  touch(hash);
  return { ...target.value, responseText: target.value.responseText ?? target.value.response, _metaflowCacheExpires: expires };
}

async function storeServiceCacheImpl(key: string, value: StoredResponse, expires: number) {
  if (!path())
    return;
  const token = generation;
  await load();
  if (token !== generation || readOnly || writeBlocked)
    return;
  if (put(digest(key), { value, expires }))
    schedule();
}

async function storeServiceAliasesImpl(key: string, aliases: string[], value: StoredResponse, expires: number) {
  if (!path())
    return;
  const token = generation;
  await load();
  if (token !== generation || readOnly || writeBlocked)
    return;
  const hash = digest(key);
  const primary = entries.get(hash)?.alias || hash;
  let changed = false;
  if (!entries.get(primary)?.value) {
    if (!put(primary, { value, expires }))
      return;
    changed = true;
  }
  touch(primary);
  const deadline = Math.min(expires, entries.get(primary)!.expires);
  for (const alias of aliases) {
    const target = digest(alias);
    const previous = entries.get(target);
    if (target !== primary && (previous?.alias !== primary || previous.expires !== deadline || previous.value))
      changed = put(target, { alias: primary, expires: deadline }) || changed;
  }
  if (changed)
    schedule();
}

async function removeStoredServiceCacheImpl(key: string) {
  generation++;
  const hash = digest(key);
  let removed = entries.has(hash);
  if (removed)
    remove(hash);
  await load();
  if (readOnly || writeBlocked)
    return;
  if (entries.has(hash)) {
    remove(hash);
    removed = true;
  }
  if (removed)
    schedule();
}

async function clearStoredServiceCacheImpl(namespace?: string, requireWrite = false) {
  generation++;
  await load();
  if (readOnly || writeBlocked) {
    if (requireWrite)
      throw new Error("A newer or protected cache format must be cleared by its owning plugin version");
    return;
  }
  for (const key of entries.keys()) {
    if (!namespace || key.startsWith(`${namespace}:`))
      remove(key);
  }
  schedule();
  if (await flushServiceCache() === false && requireWrite)
    throw new Error("API cache could not be cleared on disk");
}

export async function flushServiceCache() {
  clearTimeout(timer);
  timer = undefined;
  const file = path();
  if (!file)
    return;
  await load();
  const now = Date.now();
  for (const [key, entry] of entries) {
    const maxExpires = now + serviceCacheTTL(key.split(":")[0]);
    if (entry.expires > maxExpires) {
      entry.expires = maxExpires;
      dirty = true;
      revision++;
    }
    if (entry.expires <= now) {
      remove(key);
      dirty = true;
      revision++;
    }
  }
  const maxEntries = serviceCacheLimit();
  const maxBytes = serviceCacheBytes();
  while (entries.size > 0 && (entries.size > maxEntries || bytes > maxBytes - 128)) {
    remove(entries.keys().next().value!);
    dirty = true;
    revision++;
  }
  if (readOnly || writeBlocked || !dirty || queuedRevision === revision)
    return writes;
  const token = revision;
  const snapshot = { version: 3, entries: [...entries] };
  queuedRevision = token;
  writes = writes.then(async () => {
    await ensureMetaFlowCacheDirectory();
    await IOUtils.writeJSON(file, snapshot, { tmpPath: `${file}.tmp` });
    writeFailed = false;
    if (revision === token)
      dirty = false;
    return true;
  }).catch((error) => {
    if (queuedRevision === token)
      queuedRevision = -1;
    logger.debug("API cache write failed", error);
    writeFailed = true;
    return false;
  });
  return writes;
}

export function resetServiceCacheSession() {
  clearTimeout(timer);
  timer = undefined;
  entries.clear();
  sizes.clear();
  bytes = 0;
  ready = undefined;
  loadedFile = undefined;
  dirty = false;
  readOnly = false;
  writeBlocked = false;
  writeFailed = false;
  queuedRevision = -1;
  revision++;
  generation++;
  session++;
}

export async function getServiceCacheStatus() {
  await load();
  const namespaces: Record<ServiceNamespace, ServiceNamespaceStats> = {
    "easyscholar": { entries: 0, bytes: 0 },
    "semantic-scholar": { entries: 0, bytes: 0 },
    "crossref": { entries: 0, bytes: 0 },
  };
  for (const key of entries.keys()) {
    const ns = key.slice(0, key.indexOf(":")) as ServiceNamespace;
    if (ns in namespaces) {
      namespaces[ns].entries++;
      namespaces[ns].bytes += sizes.get(key) || 0;
    }
  }
  return { entries: entries.size, bytes, readOnly, writeBlocked, writeFailed, namespaces };
}
export const readServiceCache = cacheMutation(readServiceCacheImpl);
export const storeServiceCache = cacheMutation(storeServiceCacheImpl);
export const storeServiceAliases = cacheMutation(storeServiceAliasesImpl);
export const removeStoredServiceCache = cacheMutation(removeStoredServiceCacheImpl);
export const clearStoredServiceCache = cacheMutation(clearStoredServiceCacheImpl);
