import type { CacheAuditEvent } from "../../services/storage/cache-audit";
import type { CacheCategoryInventory } from "../../services/storage/cache-inventory";
import { resolveAddonHost, resolveZoteroHost } from "../../kernel/host-globals";
import { exportJournalRankingIndexJson } from "../../services/journals/journal-ranking-index";
import { preferenceLifetime, preferenceListeners } from "../../services/preferences/preference-listeners";
import { getAllTimelineEntriesSync, loadTimelineStore } from "../../services/publication-timeline/store";
import { exportCacheAuditJson, recordCacheAuditEvent } from "../../services/storage/cache-audit";
import { exportRuntimeDataJson } from "../../services/storage/runtime-data-storage";
import { getString } from "../../utils/locale";
import { createLogger } from "../../utils/logger";

const HTML_NS = "http://www.w3.org/1999/xhtml";
const logger = createLogger("cache-categories-ui");

function formatKiB(bytes: number): string {
  return (bytes / 1024).toFixed(1);
}

function formatMiB(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(2);
}

function formatTimestamp(ts: number): string {
  try {
    return new Date(ts).toLocaleString();
  }
  catch {
    return String(ts);
  }
}

function confirmAction(pane: Element, messageKey: string): boolean {
  const win = pane.ownerDocument?.defaultView as (Window & { confirm?: (msg: string) => boolean }) | null;
  const message = getString(messageKey as any);
  if (typeof win?.confirm === "function")
    return win.confirm(message);
  return false;
}

async function exportJsonWithPicker(pane: Element, titleKey: string, defaultName: string, content: string): Promise<boolean> {
  const win = pane.ownerDocument?.defaultView;
  const host = resolveZoteroHost();
  const ztk = resolveAddonHost()?.data?.ztoolkit;
  if (!win || !ztk?.FilePicker || !host?.File?.putContentsAsync)
    return false;
  const selected = await new ztk.FilePicker(
    getString(titleKey as any),
    "save",
    [[getString("settings-abbr-file-types"), "*.json"]],
    defaultName,
    win,
  ).open();
  if (!selected)
    return false;
  await host.File.putContentsAsync(selected, content);
  return true;
}

function renderAuditList(pane: Element, events: readonly CacheAuditEvent[]): void {
  const list = pane.querySelector("#metaref-cache-audit-list");
  const summary = pane.querySelector("#metaref-cache-audit-summary");
  const doc = pane.ownerDocument;
  if (!list || !doc)
    return;

  const shown = events.slice(0, 12);
  if (summary)
    summary.textContent = getString("cache-audit-summary", { args: { count: events.length, shown: shown.length } });

  list.textContent = "";
  if (shown.length === 0) {
    const empty = doc.createElementNS(HTML_NS, "div");
    empty.className = "metaref-audit-empty";
    empty.textContent = getString("cache-audit-empty");
    list.append(empty);
    return;
  }

  for (const ev of shown) {
    const row = doc.createElementNS(HTML_NS, "div");
    row.className = "metaref-audit-item";

    const timeEl = doc.createElementNS(HTML_NS, "span");
    timeEl.className = "metaref-audit-time";
    timeEl.textContent = formatTimestamp(ev.at);

    const badgeEl = doc.createElementNS(HTML_NS, "span");
    badgeEl.className = "metaref-audit-badge";
    badgeEl.textContent = getString(`cache-audit-cat-${ev.category}` as any);

    const textEl = doc.createElementNS(HTML_NS, "span");
    textEl.className = "metaref-audit-text";
    const actorLabel = getString(`cache-audit-actor-${ev.actor}` as any);
    const actionLabel = getString(`cache-audit-act-${ev.action}` as any);
    const metricsParts: string[] = [];
    if (ev.metrics?.entries !== undefined)
      metricsParts.push(`entries=${ev.metrics.entries}`);
    if (ev.metrics?.runs !== undefined)
      metricsParts.push(`runs=${ev.metrics.runs}`);
    if (ev.metrics?.swept !== undefined)
      metricsParts.push(`swept=${ev.metrics.swept}`);
    const suffix = metricsParts.length ? ` (${metricsParts.join(", ")})` : "";
    textEl.textContent = `[${actorLabel}] ${actionLabel}${suffix}`;

    const outcomeEl = doc.createElementNS(HTML_NS, "span");
    outcomeEl.className = "metaref-audit-outcome";
    outcomeEl.setAttribute("data-outcome", ev.outcome);
    outcomeEl.textContent = getString(`cache-audit-outcome-${ev.outcome}` as any);

    row.append(timeEl, badgeEl, textEl, outcomeEl);
    list.append(row);
  }
}

export function renderCacheCategoryInventory(pane: Element, inventory: CacheCategoryInventory): void {
  const apiMetrics = pane.querySelector("#metaref-cache-cat-api-metrics");
  if (apiMetrics) {
    const ns = inventory.api.namespaces;
    apiMetrics.textContent = getString("cache-cat-api-metrics", {
      args: {
        es: ns.easyscholar?.entries || 0,
        s2: ns["semantic-scholar"]?.entries || 0,
        cr: ns.crossref?.entries || 0,
        oa: ns.openalex?.entries || 0,
        dc: ns.datacite?.entries || 0,
        epmc: ns.europepmc?.entries || 0,
        flora: ns.flora?.entries || 0,
        size: formatMiB(inventory.api.diskBytes || inventory.api.bytes),
      },
    });
  }

  const rankingMetrics = pane.querySelector("#metaref-cache-cat-ranking-metrics");
  if (rankingMetrics) {
    rankingMetrics.textContent = getString("cache-cat-ranking-metrics", {
      args: {
        entries: inventory.journalRankings.entries,
        size: formatKiB(inventory.journalRankings.diskBytes),
      },
    });
  }

  const timelineMetrics = pane.querySelector("#metaref-cache-cat-timeline-metrics");
  if (timelineMetrics) {
    timelineMetrics.textContent = getString("cache-cat-timeline-metrics", {
      args: {
        entries: inventory.publicationTimeline.entries,
        manual: inventory.publicationTimeline.manualEntries,
        size: formatKiB(inventory.publicationTimeline.diskBytes),
      },
    });
  }

  const historyMetrics = pane.querySelector("#metaref-cache-cat-history-metrics");
  if (historyMetrics) {
    historyMetrics.textContent = getString("cache-cat-history-metrics", {
      args: {
        runs: inventory.operationHistory.runs,
        maxRuns: inventory.operationHistory.maxRuns,
        days: inventory.operationHistory.retentionDays,
        size: formatKiB(inventory.operationHistory.diskBytes),
      },
    });
  }

  const memoryMetrics = pane.querySelector("#metaref-cache-cat-memory-metrics");
  if (memoryMetrics) {
    memoryMetrics.textContent = getString("cache-cat-memory-metrics", {
      args: {
        req: inventory.memory.publicRequests + inventory.memory.serviceRequests,
        fp: inventory.memory.lintFingerprints,
        hits: inventory.memory.lintHits,
        dicts: inventory.memory.dataLoaderKeys,
      },
    });
  }

  const auditMetrics = pane.querySelector("#metaref-cache-cat-audit-metrics");
  if (auditMetrics) {
    const sweepText = inventory.lastSweepAt > 0
      ? formatTimestamp(inventory.lastSweepAt)
      : getString("cache-sweep-never");
    auditMetrics.textContent = getString("cache-cat-audit-metrics", {
      args: {
        events: inventory.auditTrail.events,
        size: formatKiB(inventory.auditTrail.diskBytes),
        sweep: sweepText,
      },
    });
  }

  for (const [element, protectedState] of [
    [apiMetrics, inventory.api.readOnly || inventory.api.writeBlocked || inventory.api.writeFailed],
    [rankingMetrics, inventory.journalRankings.readOnly],
    [timelineMetrics, inventory.publicationTimeline.readOnly],
    [historyMetrics, inventory.operationHistory.readOnly],
    [auditMetrics, inventory.auditTrail.readOnly || inventory.auditTrail.writeFailed],
  ] as const) {
    if (element && protectedState)
      element.textContent += ` ${getString("cache-format-protected")}`;
  }
  renderAuditList(pane, inventory.auditTrail.recentEvents);
}

function bindButton(
  pane: Element,
  selector: string,
  handler: () => Promise<void> | void,
): void {
  const btn = pane.querySelector<HTMLButtonElement>(selector);
  if (!btn)
    return;
  preferenceListeners(pane)(btn, "command", async () => {
    if (btn.disabled)
      return;
    btn.disabled = true;
    try {
      await handler();
    }
    catch (error) {
      logger.debug(`Cache action failed (${selector})`, error);
      const status = pane.querySelector("#metaref-api-cache-status");
      if (status && pane.isConnected)
        status.textContent = getString("cache-maintenance-failed");
    }
    finally {
      if (pane.isConnected)
        btn.disabled = false;
    }
  });
}

export function setupCacheCategoriesAndAudit(pane: Element, refresh: () => Promise<void>): void {
  const setStatus = (key: string, args?: Record<string, string | number>) => {
    const status = pane.querySelector("#metaref-api-cache-status");
    if (status && pane.isConnected)
      status.textContent = args ? getString(key as any, { args }) : getString(key as any);
  };
  const coordinator = () => resolveAddonHost()?.services?.cache;

  for (const [id, namespace] of [
    ["easyscholar", "easyscholar"],
    ["s2", "semantic-scholar"],
    ["crossref", "crossref"],
    ["openalex", "openalex"],
    ["datacite", "datacite"],
    ["europepmc", "europepmc"],
    ["flora", "flora"],
  ] as const) {
    bindButton(pane, `#metaref-clear-${id}-api-cache`, async () => {
      const service = coordinator();
      if (!service)
        throw new Error("Cache coordinator unavailable");
      await service.clearApiCaches(namespace);
      setStatus("cache-action-namespace-cleared");
      await refresh();
    });
  }

  bindButton(pane, "#metaref-export-journal-rankings", async () => {
    const json = await exportJournalRankingIndexJson();
    if (await exportJsonWithPicker(pane, "cache-export-ranking-title", `MetaFlow-JournalRankings-${new Date().toISOString().slice(0, 10)}.json`, json)) {
      await recordCacheAuditEvent({ category: "export", action: "export-journal-rankings", target: "journal-rankings", outcome: "ok", actor: "user" });
      setStatus("cache-action-exported");
      await refresh();
    }
  });

  bindButton(pane, "#metaref-clear-journal-rankings", async () => {
    if (!confirmAction(pane, "cache-confirm-clear-ranking"))
      return;
    const before = await coordinator()?.getInventory?.();
    await coordinator()?.clearByTarget("journal-rankings");
    setStatus("cache-action-ranking-cleared", { count: before?.journalRankings.entries ?? 0 });
    await refresh();
  });

  bindButton(pane, "#metaref-export-publication-timeline", async () => {
    await loadTimelineStore();
    const json = JSON.stringify({ version: 1, entries: getAllTimelineEntriesSync() }, null, 2);
    if (await exportJsonWithPicker(pane, "cache-export-timeline-title", `MetaFlow-PublicationTimeline-${new Date().toISOString().slice(0, 10)}.json`, json)) {
      await recordCacheAuditEvent({ category: "export", action: "export-publication-timeline", target: "publication-timeline", outcome: "ok", actor: "user" });
      setStatus("cache-action-exported");
      await refresh();
    }
  });

  bindButton(pane, "#metaref-clear-publication-timeline", async () => {
    if (!confirmAction(pane, "cache-confirm-clear-timeline"))
      return;
    await coordinator()?.clearByTarget("publication-timeline");
    setStatus("cache-action-timeline-cleared");
    await refresh();
  });

  bindButton(pane, "#metaref-export-operation-history", async () => {
    const json = await exportRuntimeDataJson();
    if (await exportJsonWithPicker(pane, "cache-export-history-title", `MetaFlow-OperationHistory-${new Date().toISOString().slice(0, 10)}.json`, json)) {
      await recordCacheAuditEvent({ category: "export", action: "export-operation-history", target: "operation-history", outcome: "ok", actor: "user" });
      setStatus("cache-action-exported");
      await refresh();
    }
  });

  bindButton(pane, "#metaref-clear-operation-history", async () => {
    if (!confirmAction(pane, "cache-confirm-clear-history"))
      return;
    await coordinator()?.clearByTarget("history");
    setStatus("cache-action-history-cleared");
    await refresh();
  });

  bindButton(pane, "#metaref-clear-memory-cache", async () => {
    const service = coordinator();
    if (!service)
      throw new Error("Cache coordinator unavailable");
    await service.clearByTarget("memory");
    setStatus("cache-action-memory-cleared");
    await refresh();
  });

  bindButton(pane, "#metaref-export-cache-audit", async () => {
    const json = await exportCacheAuditJson();
    if (await exportJsonWithPicker(pane, "cache-export-audit-title", `MetaFlow-CacheAudit-${new Date().toISOString().slice(0, 10)}.json`, json)) {
      await recordCacheAuditEvent({ category: "export", action: "export-cache-audit", target: "cache-audit", outcome: "ok", actor: "user" });
      setStatus("cache-action-exported");
      await refresh();
    }
  });

  bindButton(pane, "#metaref-clear-cache-audit", async () => {
    if (!confirmAction(pane, "cache-confirm-clear-audit"))
      return;
    await coordinator()?.clearByTarget("audit");
    setStatus("cache-action-audit-cleared");
    await refresh();
  });

  const signal = preferenceLifetime(pane);
  const bus = resolveAddonHost()?.kernel?.bus;
  if (bus?.on) {
    const dispose = bus.on("cache:audit-recorded", () => {
      if (!signal.aborted && pane.isConnected)
        void refresh();
    });
    signal.addEventListener("abort", () => dispose(), { once: true });
  }
}
