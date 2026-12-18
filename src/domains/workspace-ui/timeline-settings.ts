import { resolveZoteroHost } from "../../kernel/host-globals";
import { preferenceListeners } from "../../services/preferences/preference-listeners";
import { buildTimelineAuditCSV, computeJournalCycleStats } from "../../services/publication-timeline/stats";
import {
  clearAutoTimelineCache,
  flushTimelineStore,
  getAllTimelineEntriesSync,
  loadTimelineStore,
  timelineReadOnly,
} from "../../services/publication-timeline/store";
import { getString } from "../../utils/locale";
import { flashSavedFeedback } from "./settings-bridgeflow-ui";

function renderTimelineStatsBox(statsEl: HTMLElement | null) {
  if (!statsEl)
    return;
  const doc = statsEl.ownerDocument!;
  const entries = getAllTimelineEntriesSync();
  const stats = computeJournalCycleStats(entries, "received")
    .filter(row => row.validReceivedToAccepted > 0 && row.medianDays !== null)
    .sort((a, b) => b.validReceivedToAccepted - a.validReceivedToAccepted || b.year.localeCompare(a.year));

  statsEl.textContent = "";
  if (!entries.length || !stats.length) {
    statsEl.textContent = getString("timeline-stats-empty" as any);
    return;
  }

  const head = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  head.textContent = getString("timeline-stats-summary" as any, {
    args: { records: entries.length, groups: stats.length },
  });
  head.setAttribute("style", "font-weight:600;margin-bottom:4px;");
  statsEl.append(head);

  for (const row of stats.slice(0, 5)) {
    const line = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
    line.textContent = getString("timeline-stats-row" as any, {
      args: {
        journal: row.journal,
        year: row.year,
        median: String(row.medianDays ?? "-"),
        q1: String(row.q1Days ?? "-"),
        q3: String(row.q3Days ?? "-"),
        count: row.validReceivedToAccepted,
      },
    });
    line.setAttribute("style", "line-height:1.55;");
    statsEl.append(line);
  }
}

export function setupTimelineSettings(pane: Element) {
  const listen = preferenceListeners(pane);
  const showColumn = pane.querySelector<HTMLInputElement & { checked?: boolean }>("#metaref-timeline-show-column");
  const fallbackRow = pane.querySelector<HTMLElement>("#metaref-timeline-fallback-format-row");
  const fallbackSelect = pane.querySelector<HTMLSelectElement & { disabled: boolean; value?: string }>("#metaref-timeline-fallback-format");
  const fallbackMuted = pane.querySelector<HTMLInputElement & { disabled: boolean }>("#metaref-timeline-fallback-muted");
  const syncFallbackState = () => {
    if (!showColumn)
      return;
    const enabled = Boolean(showColumn.checked || showColumn.getAttribute("checked") === "true");
    const formatValue = fallbackSelect?.value ?? fallbackSelect?.getAttribute("value") ?? "";
    const mutedDisabled = !enabled || formatValue === "hide";
    if (fallbackSelect)
      fallbackSelect.disabled = !enabled;
    fallbackRow?.classList.toggle("is-disabled", !enabled);
    if (fallbackMuted) {
      fallbackMuted.disabled = mutedDisabled;
      fallbackMuted.classList.toggle("is-disabled", mutedDisabled);
    }
  };
  syncFallbackState();
  if (showColumn) {
    listen(showColumn, "command", syncFallbackState);
    listen(showColumn, "change", syncFallbackState);
  }
  if (fallbackSelect) {
    listen(fallbackSelect, "command", syncFallbackState);
    listen(fallbackSelect, "change", syncFallbackState);
  }
  listen(pane, "metaref-preferences-synced", syncFallbackState);
  const clearBtn = pane.querySelector<HTMLButtonElement>("#metaref-timeline-clear-cache");
  const exportBtn = pane.querySelector<HTMLButtonElement>("#metaref-timeline-export-csv");
  const statusEl = pane.querySelector<HTMLElement>("#metaref-timeline-status");
  const statsEl = pane.querySelector<HTMLElement>("#metaref-timeline-stats");

  void loadTimelineStore().then(() => {
    if (timelineReadOnly()) {
      if (statusEl)
        statusEl.textContent = getString("quick-cacheProtected" as any);
      if (clearBtn)
        clearBtn.disabled = true;
      if (exportBtn)
        exportBtn.disabled = true;
      return;
    }
    if (pane.isConnected)
      renderTimelineStatsBox(statsEl);
  });

  if (clearBtn) {
    const onClear = async () => {
      await loadTimelineStore();
      if (timelineReadOnly())
        return;
      const { clearedAuto, preservedManual } = clearAutoTimelineCache();
      await flushTimelineStore();
      renderTimelineStatsBox(statsEl);
      if (statusEl) {
        statusEl.textContent = getString("timeline-status-cleared" as any, {
          args: { cleared: clearedAuto, preserved: preservedManual },
        });
      }
      flashSavedFeedback(pane);
    };
    listen(clearBtn, "command", () => void onClear());
    listen(clearBtn, "click", () => void onClear());
  }

  if (exportBtn) {
    const onExport = async () => {
      await loadTimelineStore();
      const entries = getAllTimelineEntriesSync();
      const stats = computeJournalCycleStats(entries, "received");
      const csv = buildTimelineAuditCSV(entries);
      renderTimelineStatsBox(statsEl);
      const win = pane.ownerDocument?.defaultView as any;
      try {
        const cu = win?.ChromeUtils || (globalThis as any).ChromeUtils;
        if (cu?.importESModule && win) {
          const { FilePicker } = cu.importESModule("chrome://zotero/content/modules/filePicker.mjs");
          const picker = new FilePicker();
          picker.init(win, getString("timeline-export-csv-btn" as any), picker.modeSave ?? 1);
          picker.appendFilter("CSV", "*.csv");
          picker.defaultString = `MetaFlow-Timeline-${new Date().toISOString().slice(0, 10)}.csv`;
          const rv = await picker.show();
          if ((rv === picker.returnOK || rv === picker.returnReplace) && picker.file) {
            await resolveZoteroHost()?.File?.putContentsAsync?.(picker.file, `\uFEFF${csv}`);
            if (statusEl) {
              statusEl.textContent = getString("timeline-status-exported" as any, {
                args: { records: entries.length, groups: stats.length },
              });
            }
            flashSavedFeedback(pane);
            return;
          }
        }
      }
      catch {
        // Fallback status output in headless test environments
      }
      if (statusEl) {
        statusEl.textContent = getString("timeline-status-prepared" as any, {
          args: { records: entries.length, groups: stats.length },
        });
      }
    };
    listen(exportBtn, "command", () => void onExport());
    listen(exportBtn, "click", () => void onExport());
  }
}
