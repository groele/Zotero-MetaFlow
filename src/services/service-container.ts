import type { PluginKernel } from "../kernel/plugin-kernel";
import type { Disposable, NotifierEventPayload } from "../kernel/types";
import { clearDuplicateSearchCache } from "../utils/duplicate-search-cache";
import { bumpLintPrefsRevision, invalidateItemLintFingerprint } from "../utils/lint-fingerprint-cache";
import { CacheCoordinatorService } from "./cache-coordinator";

const FINGERPRINT_INVALIDATION_EVENTS = new Set(["modify", "delete", "trash"]);
const DUPLICATE_CACHE_RESET_EVENTS = new Set(["add", "modify", "delete", "trash", "refresh"]);
const DUPLICATE_RELEVANT_FIELDS = new Set(["title", "DOI", "ISBN", "ISSN", "date", "creators", "publicationTitle", "itemType"]);

function hasDuplicateRelevantChange(ev: NotifierEventPayload): boolean {
  if (ev.event !== "modify")
    return true;
  const extra = ev.extraData;
  if (!extra || typeof extra !== "object")
    return true;
  const keys = Object.keys(extra);
  if (keys.length === 0)
    return true;
  for (const entry of Object.values(extra)) {
    const changed = (entry as { changed?: Record<string, unknown> } | undefined)?.changed;
    if (!changed || typeof changed !== "object")
      return true;
    for (const field of Object.keys(changed)) {
      if (DUPLICATE_RELEVANT_FIELDS.has(field))
        return true;
    }
  }
  return false;
}

export class ServiceContainer {
  public readonly cache: CacheCoordinatorService;
  private readonly disposables: Disposable[] = [];

  constructor(private readonly kernel: PluginKernel) {
    this.cache = new CacheCoordinatorService();
  }

  public init(): void {
    if (this.disposables.length > 0 || this.kernel.isDisposed)
      return;

    const prefsSub = this.kernel.bus.on("prefs:changed", (ev?: { key?: string }) => {
      const key = ev?.key;
      if (
        !key
        || key.startsWith("rule.")
        || key.startsWith("creators.format.")
        || key.startsWith("subsystem.")
        || key === "duplicates.nonDuplicatePairs"
      ) {
        bumpLintPrefsRevision();
      }
    });
    const auditSub = this.kernel.bus.on("cache:audit-recorded", () => {});
    const notifierSub = this.kernel.notifier.subscribe(["item"], (ev: NotifierEventPayload) => {
      if (ev.type !== "item")
        return;
      if (FINGERPRINT_INVALIDATION_EVENTS.has(ev.event)) {
        for (const id of ev.ids || []) {
          const numericId = Number(id);
          if (Number.isFinite(numericId) && numericId > 0)
            invalidateItemLintFingerprint(numericId);
        }
      }
      if (DUPLICATE_CACHE_RESET_EVENTS.has(ev.event) && hasDuplicateRelevantChange(ev))
        clearDuplicateSearchCache();
    });

    this.disposables.push(prefsSub, auditSub, notifierSub);
  }

  public dispose(): void {
    while (this.disposables.length > 0)
      this.disposables.pop()?.();
  }
}
