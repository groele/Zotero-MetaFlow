import type { BackupName } from "./backup-payload";
import { config, version } from "../../../package.json";
import { createBackup } from "../../backup/snapshots";
import { getPref, readIntPref, setPref } from "../preferences/prefs";
import { captureMetaFlowData, flushBackupData, hasBackupData, restoreDataset } from "./backup-data";
import { validateBackupPayload } from "./backup-payload";
import { recordCacheAuditEvent } from "./cache-audit";
import { cacheMutation } from "./cache-mutation";
import { defaultMetaFlowCacheDirectory, metaflowCacheDirectory, OPERATION_HISTORY_FILE } from "./cache-paths";
import { TRACKING_FILE } from "./tracking-data";

function store() {
  return createBackup({
    plugin: "MetaFlow",
    addonId: config.addonID,
    version,
    host: { Zotero, IOUtils, PathUtils },
    sources: () => [metaflowCacheDirectory(), defaultMetaFlowCacheDirectory()].filter(Boolean),
  });
}

const root = () => getPref("backup.directory", "");
const listeners = new Set<() => void>();
type Outcome = "saved" | "empty" | "failed" | "restored" | "checked";
let initial: ReturnType<typeof setTimeout> | undefined;
let timer: ReturnType<typeof setInterval> | undefined;
let scheduled: Promise<void> | undefined;

function publish(result: Outcome) {
  setPref("backup.lastResult", JSON.stringify({ result, time: Date.now() }));
  for (const fn of listeners)
    fn();
}

export const backupDirectory = () => store().directory(root());
export const listBackups = () => store().list(root());

export function onBackupResult(signal: AbortSignal, fn: () => void) {
  listeners.add(fn);
  signal.addEventListener("abort", () => listeners.delete(fn), { once: true });
}

export async function openBackupFolder() {
  const backups = store();
  const path = backups.directory(await backups.validateRoot(root()));
  if (!await IOUtils.exists(path))
    throw new Error("No backup directory");
  Zotero.launchFile(path);
}

export const chooseBackupRoot = cacheMutation(async (selected: string) => {
  const resolved = await store().validateRoot(selected);
  setPref("backup.directory", selected ? resolved : "");
  setPref("backup.lastResult", "");
  setPref("backup.lastCheck", "");
});

export const saveBackup = cacheMutation(async (kind: "auto" | "manual") => {
  if (kind === "auto" && !getPref("backup.auto", true))
    return;
  const selected = root();
  await flushBackupData();
  const files = await captureMetaFlowData();
  if (!hasBackupData(files)) {
    publish("empty");
    return;
  }
  const result = await store().save(selected, files, kind, readIntPref("backup.keep"));
  if (root() === selected) {
    if (kind === "auto")
      setPref("backup.lastCheck", String(Date.now()));
    publish(kind === "auto" ? "checked" : "saved");
  }
  return result;
});

export async function checkBackup(id: string) {
  const files = await store().read(root(), id);
  validateBackupPayload(files);
  return Object.keys(files);
}

const restore = cacheMutation(async (
  id: string,
  name: BackupName,
  confirm: (previous: number, next: number) => boolean,
) => {
  const selected = root();
  const backups = store();
  const files = await backups.read(selected, id);
  validateBackupPayload(files);
  if (!Object.hasOwn(files, name))
    throw new Error("Snapshot does not include this dataset");
  const applied = await restoreDataset(name, files[name], (before, after) =>
    root() === selected && confirm(before, after), async (current) => {
    await backups.save(selected, current, "pre-restore", readIntPref("backup.keep"));
  });
  if (applied) {
    setPref("backup.lastCheck", "");
    publish("restored");
  }
  return applied;
});

export async function restoreBackup(...args: Parameters<typeof restore>) {
  const applied = await restore(...args);
  if (applied) {
    void recordCacheAuditEvent({
      category: "recovery",
      action: "backup-restored",
      target: args[1] === TRACKING_FILE ? "publication-tracking" : args[1] === OPERATION_HISTORY_FILE ? "operation-history" : "publication-timeline",
      outcome: "ok",
      actor: "user",
    }).catch(() => {});
  }
  return applied;
}

export function runDueBackup() {
  if (scheduled || !getPref("backup.auto", true))
    return scheduled;
  const last = Number(getPref("backup.lastCheck", ""));
  const elapsed = Date.now() - last;
  if (elapsed >= 0 && elapsed < readIntPref("backup.hours") * 3_600_000)
    return;
  scheduled = saveBackup("auto").then(() => {}, () => publish("failed")).finally(() => {
    scheduled = undefined;
  });
  return scheduled;
}

export function startBackups() {
  if (timer !== undefined)
    return;
  const run = () => {
    void runDueBackup();
  };
  initial = setTimeout(run, 20_000);
  timer = setInterval(run, 15 * 60_000);
}

export async function stopBackups() {
  clearTimeout(initial);
  clearInterval(timer);
  initial = timer = undefined;
  listeners.clear();
  await scheduled?.catch(() => {});
  await cacheMutation(async () => {})();
}
