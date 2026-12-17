import type { CacheClearTarget } from "../services/cache-coordinator";
import type { SubsystemId } from "../services/preferences/subsystems";
import type { ServiceNamespace } from "../services/storage/service-cache-storage";
import { resolveAddonHost } from "../kernel/host-globals";
import { probeHostCapabilities } from "../services/host";
import { buildDiagnosticReportData, formatDiagnosticReportMarkdown } from "../services/host/diagnostic-report";
import { clearPref, DEFAULT_PREFS, getPref, setPref } from "../services/preferences/prefs";
import {
  applyStyleProfile,
  COMPLIANCE_STYLE_PROFILE_IDS,
  getActiveStyleProfile,
} from "../services/preferences/style-profiles";
import {
  getRuleSubsystem,
  isSubsystemEnabled,
  SUBSYSTEM_IDS,
} from "../services/preferences/subsystems";
import {
  cacheAuditPath,
  clearCacheAuditEvents,
  exportCacheAuditJson,
  flushCacheAudit,
  readCacheAuditEvents,
} from "../services/storage/cache-audit";
import { metaflowCacheDirectory } from "../services/storage/cache-paths";
import {
  clearRuntimeData,
  flushRuntimeData,
  readRuntimeData,
  runtimeDataPath,
} from "../services/storage/runtime-data-storage";

export const subsystemsApi = {
  list: () => [...SUBSYSTEM_IDS],
  isEnabled: (id: SubsystemId) => isSubsystemEnabled(id),
  setEnabled: (id: SubsystemId, enabled: boolean) => {
    setPref(`subsystem.${id}` as any, Boolean(enabled));
    return isSubsystemEnabled(id);
  },
  getStatus: (): Record<SubsystemId, boolean> => {
    const status = {} as Record<SubsystemId, boolean>;
    for (const id of SUBSYSTEM_IDS)
      status[id] = isSubsystemEnabled(id);
    return status;
  },
  getRuleSubsystem,
};

export const prefsApi = {
  get: getPref,
  set: setPref,
  reset: clearPref,
  getAllDefaults: () => ({ ...DEFAULT_PREFS }),
  getStyleProfile: getActiveStyleProfile,
  listStyleProfiles: () => [...COMPLIANCE_STYLE_PROFILE_IDS],
  applyStyleProfile,
};

export const cacheApi = {
  getInventory: () => resolveAddonHost()?.services?.cache?.getInventory?.(),
  clear: (target: CacheClearTarget) =>
    resolveAddonHost()?.services?.cache?.clearByTarget?.(target) ?? Promise.resolve(),
  clearApi: (namespace?: ServiceNamespace) =>
    resolveAddonHost()?.services?.cache?.clearApiCaches?.(namespace) ?? Promise.resolve(),
  clearMemory: (recordAudit = false) =>
    resolveAddonHost()?.services?.cache?.clearMemoryCaches?.(recordAudit),
  flushAll: () =>
    resolveAddonHost()?.services?.cache?.flushAllPersistence?.() ?? Promise.resolve(),
  audit: {
    path: cacheAuditPath,
    read: readCacheAuditEvents,
    exportJson: exportCacheAuditJson,
    clear: clearCacheAuditEvents,
    flush: flushCacheAudit,
  },
  runtimeData: {
    path: runtimeDataPath,
    cacheDirectory: metaflowCacheDirectory,
    read: readRuntimeData,
    clear: clearRuntimeData,
    flush: flushRuntimeData,
  },
};

export const diagnosticsApi = {
  getHostCapabilities: probeHostCapabilities,
  buildReport: buildDiagnosticReportData,
  formatMarkdown: formatDiagnosticReportMarkdown,
};

export const commandsApi = {
  list: () => resolveAddonHost()?.kernel?.commands?.listIds?.() ?? [],
  has: (id: string) => Boolean(resolveAddonHost()?.kernel?.commands?.has?.(id)),
  execute: <T = unknown>(id: string, ...args: unknown[]): Promise<T | undefined> =>
    (resolveAddonHost()?.kernel?.commands?.execute?.(id, ...args) as Promise<T | undefined> | undefined)
    ?? Promise.resolve(undefined),
};
