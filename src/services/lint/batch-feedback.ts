import type { BatchResult } from "./runner";
import { getString } from "../../utils/locale";
import { createLogger } from "../../utils/logger";
import { preferenceListeners } from "../preferences/preference-listeners";
import { getPref } from "../preferences/prefs";
import { ensureMetaFlowCacheDirectory, metaflowCacheDirectory } from "../storage/cache-paths";
import { RUNTIME_HISTORY_BYTES, runtimeHistoryDays, runtimeHistoryLimit } from "../storage/runtime-data-policy";
import { flushRuntimeData, readRuntimeData, runtimeDataPath } from "../storage/runtime-data-storage";
import { needsAttention } from "./attention";
import { canUndoLastBatch, undoLastBatch } from "./batch-undo";
import { configureCompletionNotice } from "./completion-notice";
import { createReporter, ProgressUI } from "./reporter";

const logger = createLogger("batch-feedback");
let coreProgress: ProgressUI | undefined;
let progressState: typeof addon.data.activeCoreWorkflow;

function reportDetails(result: BatchResult) {
  return { records: result.records, changes: result.changes };
}

export function updateBatchFeedback(result?: BatchResult) {
  try {
    renderBatchFeedback(result);
  }
  catch (error) {
    logger.error("Cannot refresh batch feedback", error);
  }
}

function hasIrreversibleAttachmentRename(result?: BatchResult): boolean {
  return Boolean(result?.records.some(record => record.code === "attachment-renamed-irreversible"));
}

function appendAttachmentRenameNote(text: string, result?: BatchResult): string {
  return hasIrreversibleAttachmentRename(result) ? `${text} ${getString("batch-feedback-attachment-rename-note")}` : text;
}

function renderBatchFeedback(result?: BatchResult) {
  result ||= addon.runner?.lastResult;
  const active = addon.data.activeCoreWorkflow;
  const doc = addon.data.prefs?.window.document;
  const status = doc?.getElementById("metaref-last-batch-status");
  const button = doc?.getElementById("metaref-last-batch-report") as HTMLButtonElement | null;
  if (status) {
    const workflow = addon.data.lastCoreWorkflow;
    const baseText = active
      ? coreProgressText()
      : result && workflow?.lastResult === result
        ? coreResultText(result)
        : result ? getString("batch-feedback-summary", { args: { total: result.total, saved: result.saved, failed: result.failed, warnings: result.warnings } }) : getString("batch-feedback-empty");
    status.textContent = active ? baseText : appendAttachmentRenameNote(baseText, result);
    const statusKind = active
      ? "running"
      : !result
          ? "empty"
          : result.failed || result.preparationFailed
            ? "error"
            : result.warnings || result.cancelled
              ? "warning"
              : "ok";
    status.setAttribute("data-status", statusKind);
  }
  if (button) {
    const details = result && reportDetails(result);
    button.disabled = Boolean(active) || !details || (!details.records.length && !details.changes.length);
  }
  const undoButton = doc?.getElementById("metaref-last-batch-undo") as HTMLButtonElement | null;
  if (undoButton)
    undoButton.disabled = Boolean(active) || !canUndoLastBatch();
  updateCoreFeedback();
}

function coreProgressText() {
  const state = addon.data.activeCoreWorkflow!;
  const base = getString(state.cancelled ? "core-task-stopping" : "core-task-running", { args: { command: getString(`core-task-${state.command}`), stage: getString(`core-task-${state.stage || "preparing"}`), index: state.index, total: state.total } });
  if (!state.cancelled && state.itemTotal && state.itemTotal > 0)
    return `${base} (${state.itemCurrent ?? 0}/${state.itemTotal})`;
  return base;
}

export function updateCoreStageProgress(current: number, total: number) {
  const state = addon.data.activeCoreWorkflow;
  if (!state || state.cancelled)
    return;
  state.itemCurrent = current;
  state.itemTotal = total;
  const progress = total > 0 ? Math.min(100, Math.max(0, (current / total) * 100)) : undefined;
  coreProgress?.updateCoreProgress(coreProgressText(), progress);
  const status = addon.data.prefs?.window.document?.getElementById("metaref-last-batch-status");
  if (status)
    status.textContent = coreProgressText();
}

function coreProgressSubtext() {
  const state = addon.data.activeCoreWorkflow;
  return state && state.total > 1 ? getString("core-task-staged-commit") : undefined;
}

function coreResultText(result: BatchResult) {
  const stages = addon.data.lastCoreWorkflow?.stages.length || 0;
  return `${getString(result.cancelled ? "core-feedback-cancelled" : result.preparationFailed || result.failed ? "core-feedback-errors" : stages ? "core-feedback-completed" : "core-feedback-empty", { args: { stages } })} ${getString("batch-feedback-summary", { args: { total: result.total, saved: result.saved, failed: result.failed, warnings: result.warnings } })}`;
}

export function closeCoreFeedback() {
  coreProgress?.close();
  coreProgress = undefined;
  progressState = undefined;
  for (const win of Zotero.getMainWindows())
    win.document.getElementById("metaref-core-task")?.remove();
}

export function showCoreCompletionToast(result: BatchResult) {
  if (!getPref("lint.notify") || (getPref("lint.quiet", false) && !needsAttention(result))) {
    closeCoreFeedback();
    return;
  }
  const outcome = result.cancelled
    ? getString("core-task-stopped")
    : result.failed || result.preparationFailed
      ? getString("core-task-attention")
      : !addon.data.lastCoreWorkflow?.stages.length
          ? getString("core-task-no-stages")
          : getString("core-task-finished");
  const summary = getString("batch-feedback-summary", { args: { total: result.total, saved: result.saved, failed: result.failed, warnings: result.warnings } });
  try {
    const openReport = () => createReporter(result.records, result.changes, `${outcome} · ${summary}`, result);
    if (coreProgress?.showCoreFinished(`${outcome} · ${summary}`, Boolean(result.failed || result.preparationFailed), openReport)) {
      coreProgress = undefined;
      progressState = undefined;
      return;
    }
    // If the running toast could not be converted in place (for example it
    // was closed while initialization was still settling), close its tracked
    // window before creating the fallback completion notice.
    closeCoreFeedback();
    const notice = new ztoolkit.ProgressWindow(addon.data.config.addonName, { closeOnClick: false, closeTime: -1 })
      .createLine({ type: result.failed || result.preparationFailed ? "fail" : "default", text: `${outcome} · ${summary}`, progress: 100, idx: 0 })
      .show();
    const hasIssues = result.failed > 0
      || result.preparationFailed > 0
      || result.warnings > 0
      || result.records.some(record => record.level === "error" || record.level === "warning");
    void configureCompletionNotice(notice, openReport, false, hasIssues);
  }
  catch (error) {
    logger.error("Cannot show core workflow completion toast", error);
  }
}

function updateCoreFeedback() {
  // Remove bars left by earlier versions, including in secondary main windows.
  for (const win of Zotero.getMainWindows())
    win.document.getElementById("metaref-core-task")?.remove();
  const state = addon.data.activeCoreWorkflow;
  if (!state) {
    closeCoreFeedback();
    return;
  }
  if (progressState !== state) {
    closeCoreFeedback();
    progressState = state;
    const progress = coreProgress = new ProgressUI({ onCancel: () => {
      state.cancel();
      updateBatchFeedback();
    } });
    void progress.init(false, coreProgressText(), coreProgressSubtext()).then(() => {
      if (coreProgress === progress && addon.data.activeCoreWorkflow === state)
        progress.updateCoreProgress(coreProgressText());
    }).catch((error) => {
      progress.close();
      logger.error("Cannot show core workflow progress", error);
    });
  }
  coreProgress?.updateCoreProgress(coreProgressText());
}

export function setupBatchFeedback(pane: Element) {
  const policy = pane.querySelector("#metaref-runtime-data-policy");
  if (policy)
    policy.textContent = getString("runtime-data-policy", { args: { days: runtimeHistoryDays(), count: runtimeHistoryLimit(), size: RUNTIME_HISTORY_BYTES / 1024 / 1024 } });
  const report = pane.querySelector("#metaref-last-batch-report");
  const cachePath = pane.querySelector("#metaref-cache-folder-path");
  if (cachePath)
    cachePath.textContent = getString("cache-folder-path", { args: { path: metaflowCacheDirectory() } });
  const cacheFolder = pane.querySelector("#metaref-open-cache-folder");
  if (cacheFolder) {
    preferenceListeners(pane)(cacheFolder, "command", async () => {
      try {
        await ensureMetaFlowCacheDirectory();
        await Zotero.File.reveal(metaflowCacheDirectory());
      }
      catch (error) { logger.error("Cannot open cache folder", error); }
    });
  }
  if (report && !pane.querySelector("#metaref-runtime-data-open")) {
    const open = ztoolkit.UI.createElement(pane.ownerDocument!, "button", { attributes: { type: "button" }, properties: { id: "metaref-runtime-data-open", textContent: getString("runtime-data-open") } });
    report.after(open);
    preferenceListeners(pane)(open, "click", async () => {
      try {
        await readRuntimeData();
        await flushRuntimeData();
        await Zotero.File.reveal(runtimeDataPath());
      }
      catch (error) { logger.error("Cannot open runtime data", error); }
    });
  }

  updateBatchFeedback(addon.runner.lastResult);
  const button = pane.querySelector("#metaref-last-batch-report");
  if (button) {
    preferenceListeners(pane)(button, "command", () => {
      const result = addon.runner.lastResult;
      const details = result && reportDetails(result);
      if (details && (details.records.length || details.changes.length))
        void createReporter(details.records, details.changes, undefined, result).catch(error => logger.error(error));
    });
  }
  const undoButton = pane.querySelector<HTMLButtonElement>("#metaref-last-batch-undo");
  if (undoButton) {
    preferenceListeners(pane)(undoButton, "command", async () => {
      if (undoButton.disabled)
        return;
      undoButton.disabled = true;
      try {
        const outcome = await undoLastBatch();
        const status = pane.querySelector("#metaref-last-batch-status");
        if (status && pane.isConnected)
          status.textContent = appendAttachmentRenameNote(getString("batch-feedback-undone", { args: outcome }), addon.runner.lastResult);
      }
      catch (error) {
        logger.error("Cannot undo last batch", error);
      }
      finally {
        if (pane.isConnected)
          undoButton.disabled = Boolean(addon.data.activeCoreWorkflow) || !canUndoLastBatch();
      }
    });
  }
}
