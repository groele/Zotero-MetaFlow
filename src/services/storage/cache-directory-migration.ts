import { windowsFileAttributes } from "../host/windows-file-attributes";
import { flushJournalRankingIndex, resetJournalRankingIndex } from "../journals/journal-ranking-index";
import { setPref } from "../preferences/prefs";
import { flushTimelineStore, resetTimelineMemoryForTests } from "../publication-timeline/store";
import { decodeTimelineDocument } from "../publication-timeline/timeline-document";
import { appendCacheAuditEvent, flushCacheAudit, resetCacheAuditSession } from "./cache-audit";
import { cacheMutation } from "./cache-mutation";
import {
  API_CACHE_FILE,
  CACHE_AUDIT_FILE,
  customMetaFlowCacheDirectory,
  defaultMetaFlowCacheDirectory,
  JOURNAL_RANKINGS_FILE,
  metaflowCacheDirectory,
  normalizeComparablePath,
  OPERATION_HISTORY_FILE,
  PUBLICATION_TIMELINE_FILE,
  validateCustomCacheDirectory,
} from "./cache-paths";
import { flushRuntimeData, resetRuntimeDataSession } from "./runtime-data-storage";
import { serviceCacheBytes } from "./service-cache-policy";
import { flushServiceCache, resetServiceCacheSession } from "./service-cache-storage";

const formats = [
  [API_CACHE_FILE, "entries", 3, 128],
  [JOURNAL_RANKINGS_FILE, "entries", 1, 32],
  [OPERATION_HISTORY_FILE, "runs", 1, 4],
  [CACHE_AUDIT_FILE, "events", 1, 1],
  [PUBLICATION_TIMELINE_FILE, "entries", 2, 32],
] as const;

function formatMaxMiB(format: typeof formats[number]): number {
  const [name, , , maxMiB] = format;
  if (name === API_CACHE_FILE)
    return Math.max(maxMiB, Math.ceil((serviceCacheBytes() * 2) / (1024 * 1024)));
  return maxMiB;
}

export type CacheDirectoryFailure = "unsafe-path" | "destination-conflict" | "source-protected" | "flush-failed" | "io-error";

export class CacheDirectoryError extends Error {
  constructor(public readonly code: CacheDirectoryFailure) { super(code); }
}

async function inspectPath(path: string, expected: "directory" | "regular"): Promise<boolean> {
  const windows = /^[a-z]:[\\/]/i.test(path);
  const attributes = windows ? windowsFileAttributes(path) : undefined;
  if (attributes !== undefined && attributes !== 0xFFFFFFFF && (attributes & 0x400))
    throw new CacheDirectoryError("unsafe-path");
  try {
    const stat = await IOUtils.stat(path);
    if (attributes === 0xFFFFFFFF)
      throw new CacheDirectoryError("unsafe-path");
    if (stat.type !== expected)
      throw new CacheDirectoryError("unsafe-path");
    if (!windows && await IOUtils.getFile(path).then(file => file.isSymlink()))
      throw new CacheDirectoryError("unsafe-path");
    return true;
  }
  catch (error) {
    if ((error as { name?: string } | null)?.name === "NotFoundError")
      return false;
    throw error;
  }
}

async function safeDirectory(path: string): Promise<string> {
  if (!validateCustomCacheDirectory(path).ok || /^(?:[a-z]:[\\/]|[\\/]{2}|\/)$/i.test(path) || /^[\\/]{2}/.test(path))
    throw new CacheDirectoryError("unsafe-path");
  const canonical = PathUtils.normalize(path);
  if (!validateCustomCacheDirectory(canonical).ok)
    throw new CacheDirectoryError("unsafe-path");
  // Check both spellings: normalization may resolve an alias before stat sees it.
  for (const candidate of new Set([path, canonical])) {
    let dir: string | null = candidate;
    // Gecko represents the Windows volume boundary as D: when walking parents.
    while (dir && !/^[a-z]:[\\/]?$/i.test(dir)) {
      await inspectPath(dir, "directory");
      const parent: string | null = PathUtils.parent(dir);
      dir = parent === dir ? null : parent;
    }
  }
  return canonical;
}

async function fingerprint(path: string, format: typeof formats[number]) {
  const [name, field, version] = format;
  const { size } = await IOUtils.stat(path);
  if (size === undefined || size > formatMaxMiB(format) * 1024 * 1024)
    throw new CacheDirectoryError("source-protected");
  const data = await IOUtils.readJSON(path).catch(() => {
    throw new CacheDirectoryError("source-protected");
  });
  const rows = data?.[field];
  const validRows = (name === JOURNAL_RANKINGS_FILE || name === PUBLICATION_TIMELINE_FILE)
    ? rows && typeof rows === "object" && !Array.isArray(rows)
    : Array.isArray(rows);
  if (!Number.isInteger(data?.version) || data.version < 1 || data.version > version || !validRows)
    throw new CacheDirectoryError("source-protected");
  if (name === PUBLICATION_TIMELINE_FILE) {
    try {
      decodeTimelineDocument(data);
    }
    catch {
      throw new CacheDirectoryError("source-protected");
    }
  }
  return IOUtils.computeHexDigest(path, "sha256");
}

async function migrate(target: string) {
  const previous = customMetaFlowCacheDirectory();
  const source = await safeDirectory(metaflowCacheDirectory());
  const destination = await safeDirectory(target || defaultMetaFlowCacheDirectory());
  const preference = target ? destination : "";
  if (normalizeComparablePath(source) === normalizeComparablePath(destination)) {
    setPref("cache.customDirectory", preference);
    return { changed: previous !== preference, files: 0 };
  }

  for (const [name] of formats) {
    for (const suffix of ["", ".bak", ".tmp", ".bak.tmp"])
      await inspectPath(PathUtils.join(source, name + suffix), "regular");
  }
  const results = await Promise.allSettled([flushServiceCache(), flushRuntimeData(), flushJournalRankingIndex(), flushCacheAudit(), flushTimelineStore()]);
  if (results.some(result => result.status === "rejected" || result.value === false))
    throw new CacheDirectoryError("flush-failed");

  const isResetToDefault = !target;
  const copies: { from: string; to: string; digest: string; overwrite: boolean }[] = [];
  for (const format of formats) {
    for (const suffix of ["", ".bak"]) {
      const name = format[0] + suffix;
      const from = PathUtils.join(source, name);
      const to = PathUtils.join(destination, name);
      const sourceExists = await inspectPath(from, "regular");
      const targetExists = await inspectPath(to, "regular");
      const digest = sourceExists ? await fingerprint(from, format) : undefined;
      if (targetExists) {
        if (digest && await fingerprint(to, format).catch(() => undefined) === digest)
          continue;
        if (!isResetToDefault)
          throw new CacheDirectoryError("destination-conflict");
        if (digest)
          copies.push({ from, to, digest, overwrite: true });
      }
      else if (digest) {
        copies.push({ from, to, digest, overwrite: false });
      }
    }
    for (const suffix of [".tmp", ".bak.tmp"]) {
      if (await inspectPath(PathUtils.join(destination, format[0] + suffix), "regular"))
        throw new CacheDirectoryError("destination-conflict");
    }
  }

  await IOUtils.makeDirectory(destination, { createAncestors: true, ignoreExisting: true });
  await safeDirectory(destination);
  const published: (typeof copies[number] & { backup?: string })[] = [];
  const staging = await IOUtils.createUniqueDirectory(destination, ".metaflow-migration", 0o700);
  try {
    for (const [index, copy] of copies.entries()) {
      const temp = PathUtils.join(staging, String(index));
      const backup = copy.overwrite ? PathUtils.join(staging, `${index}.backup`) : undefined;
      try {
        await IOUtils.copy(copy.from, temp, { noOverwrite: true });
        if (await IOUtils.computeHexDigest(temp, "sha256") !== copy.digest)
          throw new CacheDirectoryError("io-error");
        if (backup)
          await IOUtils.copy(copy.to, backup, { noOverwrite: true });
        await IOUtils.move(temp, copy.to, { noOverwrite: !copy.overwrite });
        published.push({ ...copy, backup });
      }
      finally {
        await IOUtils.remove(temp, { ignoreAbsent: true }).catch(() => {});
      }
    }
    if (previous !== customMetaFlowCacheDirectory())
      throw new CacheDirectoryError("destination-conflict");
    setPref("cache.customDirectory", preference);
    if (customMetaFlowCacheDirectory() !== preference)
      throw new CacheDirectoryError("io-error");
  }
  catch (error) {
    for (const copy of published) {
      if (await IOUtils.computeHexDigest(copy.to, "sha256").catch(() => undefined) === copy.digest) {
        if (copy.backup)
          await IOUtils.move(copy.backup, copy.to, { noOverwrite: false }).catch(() => {});
        else
          await IOUtils.remove(copy.to, { ignoreAbsent: true }).catch(() => {});
      }
    }
    throw error;
  }
  finally {
    for (const copy of published) {
      if (copy.backup)
        await IOUtils.remove(copy.backup, { ignoreAbsent: true }).catch(() => {});
    }
    await IOUtils.remove(staging, { ignoreAbsent: true }).catch(() => {});
  }

  resetServiceCacheSession();
  resetJournalRankingIndex();
  resetRuntimeDataSession();
  resetCacheAuditSession();
  resetTimelineMemoryForTests();
  return { changed: true, files: copies.length };
}

export const switchCacheDirectory = cacheMutation(async (target: string): Promise<{ auditSaved: boolean }> => {
  const action = target ? "directory-changed" : "directory-reset";
  let result;
  try {
    result = await migrate(target);
  }
  catch (error) {
    const noteCode = error instanceof CacheDirectoryError ? error.code : "io-error";
    await appendCacheAuditEvent({ category: "directory", action, target: "directory", outcome: noteCode === "io-error" || noteCode === "flush-failed" ? "failed" : "blocked", actor: "user", noteCode });
    await flushCacheAudit().catch(() => {});
    throw new CacheDirectoryError(noteCode);
  }
  if (!result.changed)
    return { auditSaved: true };
  const event = await appendCacheAuditEvent({ category: "directory", action, target: "directory", outcome: "ok", actor: "user", metrics: { entries: result.files }, noteCode: target ? "custom-dir" : "default-dir" });
  const persisted = await flushCacheAudit().then(() => true, () => false);
  return { auditSaved: Boolean(event) && persisted };
});
