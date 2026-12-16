import { ClipboardHelper } from "zotero-plugin-toolkit";
import { resolveAddonHost, resolveZoteroHost } from "../../kernel/host-globals";
import { buildDiagnosticReportData, formatDiagnosticReportMarkdown } from "../../services/host/diagnostic-report";
import { preferenceListeners } from "../../services/preferences/preference-listeners";
import { getString } from "../../utils/locale";
import { createLogger } from "../../utils/logger";

const logger = createLogger("diagnostic-ui");

async function copyDiagnosticText(win: Window | null, text: string): Promise<boolean> {
  if (win?.navigator?.clipboard?.writeText) {
    try {
      await win.navigator.clipboard.writeText(text);
      return true;
    }
    catch {
      // Fallback to ClipboardHelper below.
    }
  }
  try {
    new ClipboardHelper().addText(text, "text/unicode").copy();
    return true;
  }
  catch {
    return false;
  }
}

function setDiagnosticStatus(pane: Element, key: string, statusKind: "ok" | "error" | "info", args?: Record<string, string | number>): void {
  const el = pane.querySelector("#metaref-diagnostic-status");
  if (!el || !pane.isConnected)
    return;
  el.setAttribute("data-status", statusKind);
  el.textContent = args ? getString(key as never, { args }) : getString(key as never);
}

export function setupDiagnosticActions(pane: Element): void {
  const listen = preferenceListeners(pane);
  const copyBtn = pane.querySelector<HTMLButtonElement>("#metaref-copy-diagnostics");
  const exportBtn = pane.querySelector<HTMLButtonElement>("#metaref-export-diagnostics");

  if (copyBtn) {
    listen(copyBtn, "command", async () => {
      if (copyBtn.disabled)
        return;
      copyBtn.disabled = true;
      setDiagnosticStatus(pane, "settings-file-working", "info");
      try {
        const win = pane.ownerDocument?.defaultView ?? null;
        const report = await buildDiagnosticReportData(win);
        const markdown = formatDiagnosticReportMarkdown(report);
        const copied = await copyDiagnosticText(win, markdown);
        setDiagnosticStatus(pane, copied ? "diagnostic-report-copied" : "diagnostic-report-failed", copied ? "ok" : "error");
      }
      catch (error) {
        logger.error("Cannot copy diagnostic report", error);
        setDiagnosticStatus(pane, "diagnostic-report-failed", "error");
      }
      finally {
        if (pane.isConnected)
          copyBtn.disabled = false;
      }
    });
  }

  if (exportBtn) {
    listen(exportBtn, "command", async () => {
      if (exportBtn.disabled)
        return;
      exportBtn.disabled = true;
      setDiagnosticStatus(pane, "settings-file-working", "info");
      try {
        const win = pane.ownerDocument?.defaultView;
        const host = resolveZoteroHost();
        const ztk = resolveAddonHost()?.data?.ztoolkit;
        if (!win || !ztk?.FilePicker || !host?.File?.putContentsAsync) {
          setDiagnosticStatus(pane, "diagnostic-report-failed", "error");
          return;
        }
        const dateStamp = new Date().toISOString().slice(0, 10);
        const selected = await new ztk.FilePicker(
          getString("diagnostic-report-export-title" as never),
          "save",
          [
            ["Markdown", "*.md"],
            ["JSON", "*.json"],
          ],
          `MetaFlow-Diagnostics-${dateStamp}.md`,
          win,
        ).open();
        if (!selected) {
          setDiagnosticStatus(pane, "", "info");
          return;
        }
        const report = await buildDiagnosticReportData(win);
        const content = selected.toLowerCase().endsWith(".json")
          ? JSON.stringify(report, null, 2)
          : formatDiagnosticReportMarkdown(report);
        await host.File.putContentsAsync(selected, content);
        setDiagnosticStatus(pane, "diagnostic-report-exported", "ok");
      }
      catch (error) {
        logger.error("Cannot export diagnostic report", error);
        setDiagnosticStatus(pane, "diagnostic-report-failed", "error");
      }
      finally {
        if (pane.isConnected)
          exportBtn.disabled = false;
      }
    });
  }
}
