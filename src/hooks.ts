import type { AddonRuntimeModules } from "./addon";
import { version } from "../package.json";
import { AutomaticIngestBridge } from "./bridges/automatic-ingest-bridge";
import { ItemSyncBridge } from "./bridges/item-sync-bridge";
import { setupMaintenance } from "./domains/data-maintenance/settings";
import { ReviewDuplicatesDomainModule } from "./domains/duplicate-management/module";
import { JournalInsightsDomainModule } from "./domains/journal-insights/module";
import { WorkspaceUiDomainModule } from "./domains/workspace-ui/module";
import { registerPrefsScripts, registerPrefsWindow } from "./domains/workspace-ui/preference";
import { onShortcuts } from "./domains/workspace-ui/shortcut-actions";
import { PluginKernel } from "./kernel/plugin-kernel";
import { startTracking, stopTracking } from "./services/metadata/tracking-session";
import { cancelFlowQueue, connectFlowNetwork, disconnectFlowNetwork } from "./services/network/flowNetwork";
import { registerNotifier, unregisterNotifier } from "./services/notifier";
import { ServiceContainer } from "./services/service-container";
import { startBackups, stopBackups } from "./services/storage/backup-service";
import { cleanupResources } from "./utils/cleanup";
import { logger } from "./utils/logger";
import { registerPersistenceShutdown } from "./utils/persistence-shutdown";
import { onLintInBatch } from "./workflows/execution/batch-dispatch";
import { LintEngineDomainModule } from "./workflows/execution/module";

interface RuntimeBundle {
  kernel: PluginKernel;
  services: ServiceContainer;
  modules: AddonRuntimeModules;
}

const fallbackBundles = new WeakMap<object, RuntimeBundle>();
let unregisterPersistence: (() => void) | undefined;

function getRuntimeBundle(): RuntimeBundle {
  const host = addon as unknown as {
    kernel?: PluginKernel;
    services?: ServiceContainer;
    runtimeModules?: AddonRuntimeModules;
  };
  if (host.kernel && host.services && host.runtimeModules) {
    return {
      kernel: host.kernel,
      services: host.services,
      modules: host.runtimeModules,
    };
  }
  let cached = fallbackBundles.get(addon);
  if (!cached) {
    const kernel = new PluginKernel({
      onHostNotify: payload => (addon.hooks?.onNotify ?? onNotify)(
        payload.event,
        payload.type,
        [...payload.ids],
        (payload.extraData ?? {}) as { [key: string]: unknown },
      ),
      onError: (scope, error) => logger.error(`Kernel error (${scope}):`, error),
    });
    const services = new ServiceContainer(kernel);
    const workspaceUi = new WorkspaceUiDomainModule(kernel);
    const journalInsights = new JournalInsightsDomainModule(kernel);
    const reviewDuplicates = new ReviewDuplicatesDomainModule(kernel);
    const lintEngine = new LintEngineDomainModule(kernel, services);
    const itemSyncBridge = new ItemSyncBridge(kernel);
    const automaticIngestBridge = new AutomaticIngestBridge(kernel);
    kernel.registerDomain(workspaceUi);
    kernel.registerDomain(journalInsights);
    kernel.registerDomain(reviewDuplicates);
    kernel.registerDomain(lintEngine);
    kernel.registerBridge(itemSyncBridge);
    kernel.registerBridge(automaticIngestBridge);
    cached = {
      kernel,
      services,
      modules: {
        workspaceUi,
        journalInsights,
        reviewDuplicates,
        lintEngine,
        itemSyncBridge,
        automaticIngestBridge,
      },
    };
    fallbackBundles.set(addon, cached);
  }
  return cached;
}

async function onStartup(): Promise<void> {
  await Promise.all([Zotero.initializationPromise, Zotero.unlockPromise, Zotero.uiReadyPromise]);
  if (!addon.data.alive)
    return;
  const { kernel, services, modules } = getRuntimeBundle();
  try {
    connectFlowNetwork(Zotero, "MetaFlow");
    if (kernel.isDisposed) {
      await kernel.revive();
      if (!addon.data.alive)
        return;
    }
    unregisterPersistence?.();
    unregisterPersistence = registerPersistenceShutdown(async () => {
      await stopBackups();
      await services.cache.flushAllPersistence();
    });
    kernel.init({
      id: addon.data.config?.addonID ?? "metaflow@groele",
      version,
      rootURI: typeof rootURI === "string" ? rootURI : "",
    });
    kernel.ports.register("data-maintenance", { setupSettingsPane: setupMaintenance });
    modules.workspaceUi.ensurePortRegistered();
    modules.journalInsights.ensurePortRegistered();
    modules.reviewDuplicates.ensurePortRegistered();
    modules.lintEngine.ensurePortRegistered();
    services.cache.startMaintenance();
    services.init();
    const prefsReady = modules.workspaceUi.startEarly();
    modules.reviewDuplicates.start();
    await Promise.all([prefsReady, modules.journalInsights.preload(), startTracking()]);
    if (!addon.data.alive)
      return;
    const mainWindows = Zotero.getMainWindows();
    // Item pane section headers are localized when the custom section is
    // registered. Make its Fluent resources available before registration.
    mainWindows.forEach(win => modules.workspaceUi.prepareWindowLocale(win));
    modules.journalInsights.start();
    modules.workspaceUi.startInfoRows();
    modules.lintEngine.start();
    await kernel.start();
    if (!addon.data.alive || kernel.isDisposed)
      return;
    registerNotifier();
    startBackups();
  }
  catch (error) {
    await onShutdown();
    throw error;
  }
}

function onMainWindowLoad(win: Window, localeRegistered = false): Promise<void> {
  const { kernel, modules } = getRuntimeBundle();
  if (localeRegistered)
    modules.workspaceUi.markWindowLocaleRegistered(win);
  if (kernel.isStarted)
    return kernel.onMainWindowLoad(win);
  return Promise.all([
    modules.workspaceUi.onMainWindowLoad(win, localeRegistered),
    Promise.resolve().then(() => modules.reviewDuplicates.onMainWindowLoad(win)),
  ]).then(() => {});
}

async function onMainWindowUnload(win: Window): Promise<void> {
  const { kernel, modules } = getRuntimeBundle();
  if (kernel.isStarted) {
    await kernel.onMainWindowUnload(win);
    return;
  }
  await cleanupResources([
    () => modules.reviewDuplicates.onMainWindowUnload(win),
    () => modules.workspaceUi.onMainWindowUnload(win),
  ], error => logger.error("Window cleanup failed:", error));
}

async function onShutdown(): Promise<void> {
  addon.data.alive = false;
  cancelFlowQueue();
  try {
    await disposeRuntime();
  }
  finally {
    // Remove the singleton before publishing that the plugin has left.
    // @ts-expect-error - Plugin instance is not typed
    if (Zotero[addon.data.config.addonInstance] === addon) {
      // @ts-expect-error - Plugin instance is not typed
      delete Zotero[addon.data.config.addonInstance];
    }
    disconnectFlowNetwork();
  }
}

async function disposeRuntime(): Promise<void> {
  const { kernel, services, modules } = getRuntimeBundle();
  const workspaceWasActive = modules.workspaceUi.isActive();
  await cleanupResources([
    stopTracking,
    stopBackups,
    () => services.cache.stopMaintenance(),
    () => services.cache.clearMemoryCaches(),
    unregisterNotifier,
    () => modules.lintEngine.stop(),
    () => services.cache.flushAllPersistence(),
    () => services.cache.resetInMemoryIndexes(),
    () => {
      unregisterPersistence?.();
      unregisterPersistence = undefined;
      addon.data.lastAutomaticWorkflow = undefined;
      addon.data.lastCoreWorkflow = undefined;
      if (addon.runner)
        addon.runner.lastResult = undefined;
    },
    () => kernel.shutdown(),
    () => {
      if (!workspaceWasActive)
        return modules.workspaceUi.stop();
    },
    () => services.dispose(),
  ], error => logger.error("Plugin cleanup failed:", error));
}

async function onNotify(
  event: string,
  type: string,
  ids: Array<string | number>,
  extraData: { [key: string]: unknown },
): Promise<void> {
  if (typeof addon !== "undefined" && addon?.data && !addon.data.alive)
    return;
  const { kernel, modules } = getRuntimeBundle();
  if (!kernel.isStarted || kernel.isDisposed)
    return;
  logger.debug("notify", event, type, ids, extraData);

  await kernel.notifier.dispatch({ event, type, ids: [...ids], extraData });
  if (event === "modify" && type === "item") {
    if (!kernel.ports.get("lint-engine")?.isSavingPhase())
      await modules.itemSyncBridge.flushPendingModifies();
  }
  else {
    await modules.automaticIngestBridge.flushPendingIngest();
  }
}

async function onPrefsEvent(type: string, data: { [key: string]: never }): Promise<void> {
  if (type === "load-script")
    registerPrefsWindow(data.window);
  else if (type === "load")
    registerPrefsScripts(data.window);
}

function onRefreshJournal(item: Zotero.Item, force = false) {
  return getRuntimeBundle().modules.journalInsights.refreshItemJournal(item, force);
}

export default {
  onStartup,
  onMainWindowLoad,
  onMainWindowUnload,
  onShutdown,
  onNotify,
  onPrefsEvent,
  onShortcuts,
  onLintInBatch,
  onRefreshJournal,
};
