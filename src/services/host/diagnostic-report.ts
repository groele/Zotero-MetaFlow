import type { CacheAuditEvent } from "../storage/cache-audit";
import type { CacheCategoryInventory } from "../storage/cache-inventory";
import type { HostCapabilitiesSnapshot } from "./host-capabilities";
import { version as packageVersion } from "../../../package.json";
import { resolveAddonHost, resolveZoteroHost } from "../../kernel/host-globals";
import { getPref } from "../preferences/prefs";
import { readCacheAuditEvents } from "../storage/cache-audit";
import { getDetailedCacheInventory } from "../storage/cache-inventory";
import { getServiceCacheStatus } from "../storage/service-cache-storage";
import { probeHostCapabilities } from "./host-capabilities";

type ServiceCacheStatus = Awaited<ReturnType<typeof getServiceCacheStatus>>;

const CORE_CONFIG_KEYS = [
  "lint.onAdded",
  "lint.notify",
  "lint.numConcurrent",
  "metadata.updateJournalInfo",
  "metadata.autoUpdateOnAdded",
  "metadata.politeEmail",
  "semanticScholarToken",
  "easyscholar.secretKey",
  "easyscholar.writeToExtra",
  "easyscholar.autoUpdateOnAdded",
  "insights.showPane",
  "insights.esiSourcePriority",
  "insights.natureSourcePriority",
  "workflow.updateBibliographic",
  "workflow.updateVersions",
  "workflow.reviveSnapshots",
  "workflow.tldrEnabled",
  "workflow.searchTitle",
  "workflow.formatAfterUpdate",
  "workflow.scanPDF",
  "workflow.interactiveReview",
  "cache.customDirectory",
  "cache.easyScholarDays",
  "cache.semanticScholarDays",
  "cache.maxMiB",
  "cache.maxEntries",
] as const;

export interface DiagnosticReportData {
  generatedAt: string;
  plugin: {
    name: string;
    id: string;
    version: string;
  };
  host: HostCapabilitiesSnapshot;
  cache: {
    serviceStatus?: ServiceCacheStatus;
    inventory?: CacheCategoryInventory;
    recentAuditEvents: CacheAuditEvent[];
    error?: string;
  };
  config: Record<string, unknown>;
  lastBatch?: {
    command?: string;
    stages: string[];
    total: number;
    saved: number;
    unchanged: number;
    failed: number;
    warnings: number;
    cancelled: boolean;
  };
}

function maskEmail(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed)
    return "(unset)";
  const at = trimmed.indexOf("@");
  if (at <= 0)
    return "[redacted]";
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at);
  return `${local[0]}***${domain}`;
}

function maskUserPath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed)
    return "(default)";
  return trimmed
    .replace(/^([A-Za-z]:\\Users\\)([^\\]+)/, "$1[user]")
    .replace(/^(\/(?:Users|home)\/)([^/]+)/, "$1[user]");
}

export function sanitizeDiagnosticValue(key: string, value: unknown): unknown {
  if (/secret|api[-_]?key|token|password/i.test(key)) {
    const text = typeof value === "string" ? value.trim() : String(value ?? "").trim();
    return text ? `[redacted (len=${text.length})]` : "(unset)";
  }
  if (/email|mailto/i.test(key)) {
    const text = typeof value === "string" ? value : String(value ?? "");
    return maskEmail(text);
  }
  if (/directory|path/i.test(key) && typeof value === "string")
    return maskUserPath(value);
  return value;
}

export function sanitizeDiagnosticText(text: string, secretValues: readonly string[] = []): string {
  let output = text;
  for (const secret of secretValues) {
    const trimmed = secret.trim();
    if (!trimmed)
      continue;
    output = output.replaceAll(trimmed, "[redacted]");
    const encoded = encodeURIComponent(trimmed);
    if (encoded !== trimmed)
      output = output.replaceAll(encoded, "[redacted]");
  }
  return output.replace(/([?&](?:secretKey|apiKey|api_key|access_token|token|key)=)[^&\s]+/gi, "$1[redacted]");
}

function readRawPrefSafe(key: string): unknown {
  try {
    return getPref(key as never);
  }
  catch {
    return undefined;
  }
}

export async function buildDiagnosticReportData(win?: Window | null): Promise<DiagnosticReportData> {
  const addonHost = resolveAddonHost();
  const zotero = resolveZoteroHost();
  const targetWindow = win ?? zotero?.getMainWindow?.() ?? null;
  const host = probeHostCapabilities(targetWindow);

  const config: Record<string, unknown> = {};
  const secretValues: string[] = [];
  for (const key of CORE_CONFIG_KEYS) {
    const raw = readRawPrefSafe(key);
    if (/secret|api[-_]?key|token|password|email|mailto/i.test(key) && typeof raw === "string" && raw.trim())
      secretValues.push(raw.trim());
    if (raw !== undefined)
      config[key] = sanitizeDiagnosticValue(key, raw);
  }

  let serviceStatus: ServiceCacheStatus | undefined;
  let inventory: CacheCategoryInventory | undefined;
  let recentAuditEvents: CacheAuditEvent[] = [];
  let cacheError: string | undefined;
  try {
    const [status, inv, auditData] = await Promise.all([
      getServiceCacheStatus().catch(() => undefined),
      getDetailedCacheInventory().catch(() => undefined),
      readCacheAuditEvents().catch(() => undefined),
    ]);
    serviceStatus = status;
    inventory = inv;
    recentAuditEvents = Array.isArray(auditData?.events) ? auditData.events.slice(0, 10) : [];
  }
  catch (error) {
    cacheError = sanitizeDiagnosticText(error instanceof Error ? error.message : String(error), secretValues);
  }

  const lastResult = addonHost?.runner?.lastResult;
  const lastWorkflow = addonHost?.data?.lastCoreWorkflow;
  const lastBatch = lastResult
    ? {
        command: lastWorkflow?.lastResult === lastResult ? lastWorkflow.command : undefined,
        stages: lastWorkflow?.lastResult === lastResult ? [...lastWorkflow.stages] : [],
        total: lastResult.total,
        saved: lastResult.saved,
        unchanged: lastResult.unchanged,
        failed: lastResult.failed,
        warnings: lastResult.warnings,
        cancelled: lastResult.cancelled,
      }
    : undefined;

  return {
    generatedAt: new Date().toISOString(),
    plugin: {
      name: addonHost?.data?.config?.addonName || "Zotero MetaFlow",
      id: addonHost?.data?.config?.addonID || "metaflow@groele",
      version: packageVersion,
    },
    host,
    cache: {
      serviceStatus,
      inventory: inventory ? { ...inventory, directory: maskUserPath(inventory.directory) } : undefined,
      recentAuditEvents,
      ...(cacheError ? { error: cacheError } : {}),
    },
    config,
    ...(lastBatch ? { lastBatch } : {}),
  };
}

export function formatDiagnosticReportMarkdown(report: DiagnosticReportData): string {
  const capEntries = Object.values(report.host.capabilities);
  const availableCount = capEntries.filter(cap => cap.available).length;
  const lines: string[] = [
    `# ${report.plugin.name} Diagnostic Report`,
    "",
    `- Generated: ${report.generatedAt}`,
    `- Plugin: ${report.plugin.name} v${report.plugin.version} (${report.plugin.id})`,
    `- Zotero Host: ${report.host.hostVersion}`,
    `- Host Capabilities: ${availableCount}/${capEntries.length} available`,
    ...(report.host.degradedIds.length ? [`- Degraded Capabilities: ${report.host.degradedIds.join(", ")}`] : []),
    "",
    "## Host Capabilities",
    ...capEntries.map(cap => `- ${cap.id}: ${cap.available ? "ok" : `degraded (${cap.degradedReason || "unknown"})`}`),
    "",
    "## Cache Summary",
  ];

  if (report.cache.serviceStatus) {
    const status = report.cache.serviceStatus;
    lines.push(`- Service Cache: ${status.entries} entries, ${(status.bytes / 1024).toFixed(1)} KiB`);
    const nsRows = Object.entries(status.namespaces).map(([ns, stats]) => `${ns}=${(stats as { entries: number }).entries}`);
    if (nsRows.length)
      lines.push(`- Namespaces: ${nsRows.join(", ")}`);
  }
  if (report.cache.inventory) {
    const inv = report.cache.inventory;
    lines.push(`- Cache Directory: ${inv.directory}`);
    lines.push(`- Journal Rankings: ${inv.journalRankings.entries} entries (${(inv.journalRankings.diskBytes / 1024).toFixed(1)} KiB)`);
    lines.push(`- Operation History: ${inv.operationHistory.runs} runs (${(inv.operationHistory.diskBytes / 1024).toFixed(1)} KiB)`);
    lines.push(`- Audit Events: ${inv.auditTrail.events} events`);
  }
  if (report.cache.error)
    lines.push(`- Cache Probe Error: ${report.cache.error}`);

  lines.push("", "## Sanitized Configuration");
  for (const [key, value] of Object.entries(report.config))
    lines.push(`- ${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`);

  if (report.lastBatch) {
    const b = report.lastBatch;
    lines.push(
      "",
      "## Last Batch Summary",
      `- Command: ${b.command || "rule-batch"}`,
      ...(b.stages.length ? [`- Stages: ${b.stages.join(" -> ")}`] : []),
      `- Result: total=${b.total}, saved=${b.saved}, unchanged=${b.unchanged}, failed=${b.failed}, warnings=${b.warnings}, cancelled=${b.cancelled}`,
    );
  }

  return lines.join("\n");
}
