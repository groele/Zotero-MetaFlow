import { preferenceLifetime, preferenceListeners } from "../../services/preferences/preference-listeners";
import { getPref, readIntPref } from "../../services/preferences/prefs";
import { backupDirectory, checkBackup, chooseBackupRoot, listBackups, onBackupResult, openBackupFolder, restoreBackup, runDueBackup, saveBackup } from "../../services/storage/backup-service";
import { OPERATION_HISTORY_FILE, PUBLICATION_TIMELINE_FILE } from "../../services/storage/cache-paths";
import { TRACKING_FILE } from "../../services/storage/tracking-data";
import { getString } from "../../utils/locale";
import { refreshCacheUsage } from "./cache-settings";

const outcomes = {
  saved: "backup-saved",
  checked: "backup-checked",
  failed: "backup-failed",
  restored: "backup-restored",
  empty: "backup-empty",
} as const;

function lastResult() {
  try {
    const { result, time } = JSON.parse(getPref("backup.lastResult", "") || "{}");
    if (Object.hasOwn(outcomes, result) && Number.isFinite(time))
      return getString(outcomes[result as keyof typeof outcomes], { args: { time: new Date(time).toLocaleString() } });
  }
  catch { /* Ignore invalid UI state. */ }
  return getString("backup-idle");
}

export function setupBackupSettings(pane: Element) {
  const card = pane.querySelector("#metaref-backup");
  if (!card)
    return;
  const listen = preferenceListeners(pane);
  const signal = preferenceLifetime(pane);
  const doc = pane.ownerDocument!;
  const win = doc.defaultView!;
  const el = <T extends HTMLElement>(id: string) => card.querySelector<T>(`#metaref-backup-${id}`)!;
  const snapshots = el<HTMLSelectElement>("snapshots");
  const status = el("status");
  const automatic = el<HTMLInputElement>("auto");
  const directory = el<HTMLInputElement>("directory");
  const hours = el<HTMLInputElement>("hours");
  const keep = el<HTMLInputElement>("keep");
  let busy = false;
  let revision = 0;
  let verified = "";
  let available: string[] = [];

  function dependencies() {
    const enabled = automatic.checked;
    hours.disabled = keep.disabled = !enabled || busy;
    automatic.disabled = busy;
    snapshots.disabled = busy || !snapshots.value;
    for (const id of ["choose", "reset", "open", "save", "refresh"])
      el<HTMLButtonElement>(id).disabled = busy;
    el<HTMLButtonElement>("check").disabled = snapshots.disabled;
    const canRestore = !busy && snapshots.value && snapshots.value === verified;
    el<HTMLButtonElement>("history").disabled = !canRestore || !available.includes(OPERATION_HISTORY_FILE);
    el<HTMLButtonElement>("tracking").disabled = !canRestore || !available.includes(TRACKING_FILE);
    el<HTMLButtonElement>("timeline").disabled = !canRestore || !available.includes(PUBLICATION_TIMELINE_FILE);
  }

  function sync() {
    directory.value = directory.title = backupDirectory();
    automatic.checked = getPref("backup.auto", true);
    hours.value = String(readIntPref("backup.hours"));
    keep.value = String(readIntPref("backup.keep"));
    dependencies();
  }

  async function refresh() {
    const token = ++revision;
    verified = "";
    sync();
    const previous = snapshots.value;
    snapshots.replaceChildren();
    status.removeAttribute("data-error");
    dependencies();
    status.textContent = lastResult();
    const ids = await listBackups();
    if (signal.aborted || token !== revision)
      return;
    if (!ids.length) {
      const empty = doc.createElementNS("http://www.w3.org/1999/xhtml", "option") as HTMLOptionElement;
      empty.value = "";
      empty.textContent = getString("backup-flow-empty-list");
      snapshots.append(empty);
    }
    for (const id of ids) {
      const option = doc.createElementNS("http://www.w3.org/1999/xhtml", "option") as HTMLOptionElement;
      option.value = id;
      const stamp = id.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z-.+$/, "$1-$2-$3T$4:$5:$6Z");
      option.textContent = `${new Date(stamp).toLocaleString()} · ${id.slice(-6)}`;
      snapshots.append(option);
    }
    if (ids.includes(previous))
      snapshots.value = previous;
    dependencies();
  }

  const failed = () => {
    verified = "";
    status.setAttribute("data-error", "");
    status.textContent = getString("backup-error");
  };
  const update = () => {
    void refresh().catch(failed);
  };
  function action(id: string, run: () => Promise<void>) {
    listen(el(id), "command", async () => {
      if (busy || signal.aborted)
        return;
      busy = true;
      status.removeAttribute("data-error");
      dependencies();
      status.textContent = getString("settings-file-working");
      try {
        await run();
      }
      catch {
        failed();
      }
      finally {
        busy = false;
        dependencies();
      }
    });
  }
  action("choose", async () => {
    const selected = await new ztoolkit.FilePicker(getString("backup-pick"), "folder", [], undefined, win).open();
    if (selected && !signal.aborted)
      await chooseBackupRoot(selected);
    await refresh();
  });
  action("reset", async () => {
    await chooseBackupRoot("");
    await refresh();
  });
  action("open", async () => {
    await openBackupFolder();
    status.textContent = lastResult();
  });
  action("save", async () => {
    await saveBackup("manual");
    await refresh();
  });
  action("refresh", refresh);
  action("check", async () => {
    const id = snapshots.value;
    verified = "";
    available = await checkBackup(id);
    if (snapshots.value !== id)
      return;
    verified = id;
    const names = available.map(file => file === OPERATION_HISTORY_FILE
      ? getString("backup-history-name")
      : file === TRACKING_FILE ? getString("backup-tracking-name" as any) : getString("backup-timeline-name"));
    status.textContent = getString("backup-valid", { args: { files: names.join(" · ") } });
  });
  for (const [id, name, title] of [
    ["history", OPERATION_HISTORY_FILE, "backup-history-name"],
    ["timeline", PUBLICATION_TIMELINE_FILE, "backup-timeline-name"],
    ["tracking", TRACKING_FILE, "backup-tracking-name" as any],
  ] as const) {
    action(id, async () => {
      if (!verified || verified !== snapshots.value || !available.includes(name))
        throw new Error("Select and verify a snapshot");
      const snapshot = verified;
      verified = "";
      const changed = await restoreBackup(snapshot, name, (before, after) =>
        !signal.aborted && win.confirm(getString("backup-confirm", {
          args: { snapshot, dataset: getString(title), before, after },
        })));
      await refresh();
      if (changed)
        await refreshCacheUsage(pane);
    });
  }
  listen(snapshots, "change", () => {
    verified = "";
    dependencies();
    status.removeAttribute("data-error");
    status.textContent = getString("backup-flow-selection");
  });
  listen(automatic, "change", () => {
    dependencies();
    if (automatic.checked)
      void runDueBackup();
  });
  listen(pane, "metaref-preferences-synced", () => {
    if (directory.value !== backupDirectory())
      update();
    else
      sync();
  });
  onBackupResult(signal, update);
  update();
}
