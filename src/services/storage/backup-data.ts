import type { BackupFiles, BackupName } from "./backup-payload";
import { setPref } from "../preferences/prefs";
import { flushTimelineStore, withTimelineRestore } from "../publication-timeline/store";
import { backupNames, payloadLimit, validateBackupPayload } from "./backup-payload";
import { inspectPath, safeDirectory } from "./cache-directory-migration";
import { ensureMetaFlowCacheDirectory, metaflowCacheDirectory, OPERATION_HISTORY_FILE, PUBLICATION_TIMELINE_FILE } from "./cache-paths";

import { flushRuntimeData, resetRuntimeDataSession } from "./runtime-data-storage";
import { TRACKING_FILE } from "./tracking-data";
import { loadTracking } from "./tracking-store";

async function readFile(directory: string, name: BackupName) {
  const file = PathUtils.join(directory, name);
  if (!await inspectPath(file, "regular"))
    return;
  if (Number((await IOUtils.stat(file)).size) > payloadLimit(name))
    throw new Error("Oversized MetaFlow source");
  const raw = await IOUtils.readUTF8(file);
  validateBackupPayload({ [name]: raw });
  return raw;
}

export async function captureMetaFlowData() {
  const working = metaflowCacheDirectory();
  const directory = await safeDirectory(working);
  const files: BackupFiles = {};
  for (const name of backupNames) {
    const raw = await readFile(directory, name);
    if (raw !== undefined)
      files[name] = raw;
  }
  if (working !== metaflowCacheDirectory())
    throw new Error("Source directory changed");
  return files;
}

export function hasBackupData(files: BackupFiles) {
  return Object.entries(files).some(([name, raw]) => {
    const data = JSON.parse(raw);
    return name === OPERATION_HISTORY_FILE ? data.runs.length > 0 : Object.keys(data.entries).length > 0;
  });
}

export async function flushBackupData() {
  await Promise.all([flushRuntimeData(), flushTimelineStore()]);
}

async function replaceFile(name: BackupName, incoming: string, previous: string | undefined, working: string) {
  const dir = await safeDirectory(working);
  await ensureMetaFlowCacheDirectory(dir);
  await safeDirectory(dir);
  const target = PathUtils.join(dir, name);
  const stage = await IOUtils.createUniqueDirectory(dir, ".metaflow-restore", 0o700);
  const temp = PathUtils.join(stage, "incoming.json");
  const rollback = PathUtils.join(stage, "previous.json");
  let keepRollback = false;
  try {
    await IOUtils.writeUTF8(temp, incoming, { flush: true });
    if (await IOUtils.readUTF8(temp) !== incoming)
      throw new Error("Restore staging verification failed");
    if (previous !== undefined) {
      await IOUtils.writeUTF8(rollback, previous, { flush: true });
      if (await IOUtils.readUTF8(rollback) !== previous)
        throw new Error("Rollback staging verification failed");
    }
    if (await readFile(dir, name) !== previous || working !== metaflowCacheDirectory())
      throw new Error("Concurrent change during restore");
    await IOUtils.move(temp, target, { noOverwrite: previous === undefined });
    try {
      if (await readFile(dir, name) !== incoming || working !== metaflowCacheDirectory())
        throw new Error("Post-restore verification failed");
    }
    catch (error) {
      keepRollback = true;
      if (await inspectPath(target, "regular") && await IOUtils.readUTF8(target) === incoming) {
        if (previous !== undefined)
          await IOUtils.move(rollback, target, { noOverwrite: false });
        else
          await IOUtils.remove(target);
        if (await readFile(dir, name) === previous)
          keepRollback = false;
      }
      throw error;
    }
  }
  finally {
    await IOUtils.remove(temp, { ignoreAbsent: true }).catch(() => {});
    if (!keepRollback) {
      await IOUtils.remove(rollback, { ignoreAbsent: true }).catch(() => {});
      await IOUtils.remove(stage, { ignoreAbsent: true, recursive: true }).catch(() => {});
    }
  }
}

/** One atomic replacement per confirmation. Unselected files and the cache path stay intact. */
export async function restoreDataset(
  name: BackupName,
  incoming: string,
  confirm: (previousCount: number, newCount: number) => boolean,
  protect: (files: BackupFiles) => Promise<void>,
) {
  validateBackupPayload({ [name]: incoming });
  const working = metaflowCacheDirectory();
  let applied = false;
  const apply = async () => {
    const previous = await readFile(await safeDirectory(working), name);
    const count = (raw: string) => {
      const data = JSON.parse(raw);
      return name === OPERATION_HISTORY_FILE ? data.runs.length : Object.keys(data.entries).length;
    };
    if (name === OPERATION_HISTORY_FILE && previous && JSON.parse(previous).runs.some((run: { status: string }) => run.status === "running"))
      throw new Error("A batch is active");
    if (!confirm(previous === undefined ? 0 : count(previous), count(incoming)))
      return;
    if (previous !== undefined)
      await protect({ [name]: previous });
    await replaceFile(name, incoming, previous, working);
    applied = true;
  };
  if (name === TRACKING_FILE) {
    await apply();
    if (applied) {
      setPref("maintenance.background" as any, false);
      await loadTracking();
    }
  }
  else if (name === PUBLICATION_TIMELINE_FILE) {
    await withTimelineRestore(apply);
  }
  else {
    await flushRuntimeData();
    try {
      await apply();
    }
    finally {
      resetRuntimeDataSession();
    }
  }
  return applied;
}
