import type { ProtectedField } from "../storage/tracking-data";
import { observeHostPrefs } from "../../kernel/pref-service";
import { invalidateItemLintFingerprint } from "../../utils/lint-fingerprint-cache";
import { createLogger } from "../../utils/logger";
import { abortableDelay, createAbortController } from "../../utils/rule-execution";
import { cacheMutation } from "../storage/cache-mutation";
import { trackingEntries, trackingGeneration, trackKey } from "../storage/tracking-data";
import { editTracking, loadTracking } from "../storage/tracking-store";
import { isWritableItem } from "../transactions/item-write-policy";
import { canTrack, enabled, stamp, supported, trackPublications } from "./publication-tracker";
import { trackDue } from "./tracking-policy";

const log = createLogger("publication-tracking");
const collectionKey = (c: Zotero.Collection) => `collection:${c.libraryID}:${c.key}`;
const loadSession = cacheMutation(() => loadTracking());
let session: TrackingSession | undefined;
let scopeRevision = 0;

export function isWatched(item: Zotero.Item) {
  const rows = trackingEntries();
  if (rows.get(trackKey(item))?.watched)
    return true;
  return item.getCollections?.().some((id) => {
    const collection = Zotero.Collections.get(id);
    return collection && !collection.deleted && collection.libraryID === item.libraryID && collection.library?.editable
      && rows.get(collectionKey(collection))?.watched;
  }) || false;
}

export function watchingCollection(collection: Zotero.Collection) {
  return !collection.deleted && trackingEntries().get(collectionKey(collection))?.watched === true;
}

export async function setWatched(items: Zotero.Item[], collections: Zotero.Collection[], checked: boolean) {
  if (!canTrack())
    return;
  const keys = collections.length
    ? collections.filter(c => !c.deleted && c.library?.editable).map(collectionKey)
    : items.filter(i => supported(i) && isWritableItem(i)).map(trackKey);
  if (!keys.length)
    return;
  await editTracking((rows) => {
    if (!canTrack())
      return;
    for (const key of keys) {
      const previous = rows.get(key);
      if (!checked && !previous?.locks?.length && !previous?.checked)
        rows.delete(key);
      else
        rows.set(key, { ...previous, key, watched: checked });
    }
  });
  scopeRevision++;
  if (!checked)
    session?.cancel();
}

export async function setProtected(item: Zotero.Item, field: ProtectedField, locked: boolean) {
  if (!isWritableItem(item) || !enabled("maintenance.protect"))
    return;
  const key = trackKey(item);
  await editTracking((rows) => {
    if (!isWritableItem(item) || trackKey(item) !== key || !enabled("maintenance.protect"))
      return;
    const previous = rows.get(key);
    const fields = new Set(previous?.locks);
    if (locked)
      fields.add(field);
    else
      fields.delete(field);
    if (!fields.size && !previous?.checked && !previous?.watched)
      rows.delete(key);
    else
      rows.set(key, { ...previous, key, locks: [...fields] });
  });
  invalidateItemLintFingerprint(item.id);
}

async function scheduled(signal: AbortSignal) {
  const revision = scopeRevision;
  const generation = trackingGeneration();
  const allowed = () => generation === trackingGeneration() && canTrack() && enabled("maintenance.background", false) && !signal.aborted && revision === scopeRevision;
  const due = new Map<number, Zotero.Item>();
  let count = 0;
  const now = Date.now();
  function consider(item: Zotero.Item | false | undefined) {
    if (item && !due.has(item.id) && supported(item) && !item.hasChanged?.() && isWritableItem(item) && trackDue(trackingEntries().get(trackKey(item)), stamp(item), now))
      due.set(item.id, item);
  }
  for (const row of trackingEntries().values()) {
    if (!allowed() || due.size >= 50)
      break;
    if (++count % 150 === 0) {
      await abortableDelay(1, signal);
      if (!allowed())
        return;
    }
    if (!row.watched)
      continue;
    const ids = row.key.split(":");
    if (ids.length === 3) {
      const collection = Zotero.Collections.getByLibraryAndKey(Number(ids[1]), ids[2]);
      if (!collection || collection.deleted || !collection.library?.editable || row.key !== collectionKey(collection))
        continue;
      for (const item of collection.getChildItems()) {
        if (item.libraryID === collection.libraryID)
          consider(item);
        if (due.size >= 50 || !allowed())
          break;
        if (++count % 150 === 0)
          await abortableDelay(1, signal);
      }
    }
    else {
      const item = Zotero.Items.getByLibraryAndKey(Number(ids[0]), ids[1]);
      if (item && trackKey(item) === row.key)
        consider(item);
    }
  }
  if (allowed() && due.size)
    await trackPublications([...due.values()], "scheduled", signal, undefined, isWatched);
}

/** A retired scheduler can never rearm or clear its successor's timer. */
class TrackingSession {
  private readonly lifetime = createAbortController();
  private timer?: ReturnType<typeof setTimeout>;
  private batch?: AbortController;
  private running?: Promise<void>;
  private retrySoon = false;
  readonly ready = this.start();

  private async start() {
    await loadSession();
    const { signal } = this.lifetime;
    if (signal.aborted || typeof addon === "undefined" || !addon.data.alive)
      return;
    observeHostPrefs(["maintenance.tracking", "maintenance.background", "maintenance.integrity", "subsystem.enrichment", "workflow.updateBibliographic", "workflow.updateVersions"], () => {
      this.cancel();
      this.schedule(30_000);
    }, signal);
    this.schedule(90_000);
  }

  private schedule(delay: number) {
    if (this.timer !== undefined)
      clearTimeout(this.timer);
    this.timer = undefined;
    if (this.lifetime.signal.aborted || !canTrack() || !enabled("maintenance.background", false))
      return;
    if (this.running) {
      this.retrySoon = true;
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.lifetime.signal.aborted || this.running)
        return;
      const batch = this.batch = createAbortController();
      this.running = scheduled(batch.signal).catch((error) => {
        if (!batch.signal.aborted)
          log.warn("Scheduled update paused", error);
      }).finally(() => {
        this.running = undefined;
        this.batch = undefined;
        const delay = this.retrySoon ? 30_000 : 30 * 60_000;
        this.retrySoon = false;
        this.schedule(delay);
      });
    }, delay);
  }

  cancel() {
    this.batch?.abort();
  }

  async stop() {
    this.lifetime.abort();
    this.cancel();
    if (this.timer !== undefined)
      clearTimeout(this.timer);
    await this.running;
  }
}

export async function startTracking() {
  if (typeof addon === "undefined" || !addon.data.alive)
    return;
  const owner = session ??= new TrackingSession();
  try {
    await owner.ready;
  }
  catch (error) {
    if (session === owner) {
      session = undefined;
      await owner.stop();
    }
    throw error;
  }
}

export async function stopTracking() {
  const owner = session;
  session = undefined;
  await owner?.stop();
}
