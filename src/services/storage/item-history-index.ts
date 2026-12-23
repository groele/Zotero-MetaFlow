import type { RuntimeItem, RuntimeRun } from "./runtime-data-policy";
import { runtimeHistoryLimit, runtimeHistoryTTL } from "./runtime-data-policy";

type Entry = Pick<RuntimeRun, "at" | "status"> & Pick<RuntimeItem, "fields">;
interface ItemHistory { latest: Entry; saved?: Entry }

// Runs are normalized, bounded and chronologically ordered by RuntimeDataStore.
// Store only references to field names, never raw field values or report text.
export class ItemHistoryIndex {
  private indexed?: readonly RuntimeRun[];
  private limit = 0;
  private byKey = new Map<string, ItemHistory>();

  lookup(runs: readonly RuntimeRun[], libraryID: number, key: string, now = Date.now()) {
    const limit = runtimeHistoryLimit();
    if (runs !== this.indexed || limit !== this.limit) {
      this.indexed = runs;
      this.limit = limit;
      this.byKey.clear();
      for (const run of runs.slice(-limit)) {
        if (run.status === "running" || run.status === "interrupted")
          continue;
        for (const item of run.items) {
          const id = `${item.libraryID}:${item.key}`;
          const latest = { at: run.at, status: run.status, fields: item.fields };
          this.byKey.set(id, { latest, saved: item.saved ? latest : this.byKey.get(id)?.saved });
        }
      }
    }
    const history = this.byKey.get(`${libraryID}:${key}`);
    const since = now - runtimeHistoryTTL();
    if (!history || history.latest.at <= since)
      return;
    const copy = (entry: Entry) => ({ ...entry, fields: [...entry.fields] });
    return {
      latest: copy(history.latest),
      saved: history.saved && history.saved.at > since ? copy(history.saved) : undefined,
    };
  }
}
