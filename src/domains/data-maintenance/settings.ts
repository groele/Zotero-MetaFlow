import { resolveAddonHost } from "../../kernel/host-globals";
import { clearEasyScholarCache } from "../../services/journals/easyscholar";
import { clearSupplementalJournalCache } from "../../services/journals/supplemental-journals";
import { clearSemanticScholarCache } from "../../services/metadata/tool-update-metadata/services/semantic-scholar-service";
import { clearRequestCache } from "../../services/network/http";
import { preferenceListeners } from "../../services/preferences/preference-listeners";
import { clearStoredServiceCache } from "../../services/storage/service-cache-storage";
import { getString } from "../../utils/locale";
import { createLogger } from "../../utils/logger";
import { setupBackupSettings } from "./backup-settings";
import { refreshCacheUsage, setupCacheSettings } from "./cache-settings";
import { setupCustomDataReset } from "./reset-paths";

const logger = createLogger("data-maintenance");

export function setupMaintenance(pane: Element) {
  setupCustomDataReset(pane);
  setupCacheSettings(pane);
  setupBackupSettings(pane);

  // 2. API 缓存清理动作
  const cacheButton = pane.querySelector("#metaref-clear-api-cache");
  if (cacheButton) {
    preferenceListeners(pane)(cacheButton, "command", async () => {
      if (cacheButton.hasAttribute("disabled"))
        return;
      const status = pane.querySelector("#metaref-api-cache-status")!;
      (cacheButton as HTMLButtonElement).disabled = true;
      status.textContent = getString("api-cache-clearing");
      try {
        const hostAddon = resolveAddonHost();
        const cacheService = hostAddon?.services?.cache;
        if (cacheService) {
          await cacheService.clearApiCaches();
        }
        else {
          clearRequestCache();
          clearEasyScholarCache();
          clearSemanticScholarCache();
          clearSupplementalJournalCache();
          await clearStoredServiceCache(undefined, true);
        }
        await refreshCacheUsage(pane);
        if (pane.isConnected && addon.data.alive)
          status.textContent = getString("api-cache-cleared");
      }
      catch (error) {
        logger.error("API cache clear failed", error);
        if (pane.isConnected && addon.data.alive)
          status.textContent = getString("api-cache-clear-failed");
      }
      finally {
        cacheButton.removeAttribute("disabled");
      }
    });
  }
}
