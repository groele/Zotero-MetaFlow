import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as preferences from "../../kernel/pref-service";
import { replaceTracking } from "../storage/tracking-data";
import * as store from "../storage/tracking-store";
import * as tracker from "./publication-tracker";
import { runTrackingBatch } from "./tracking-queue";
import { isWatched, startTracking, stopTracking } from "./tracking-session";

function deferred() {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { wait, release };
}

const candidates: Zotero.Item[] = [];
const collection = { key: "CCCCCCCC", libraryID: 1, deleted: false, library: { editable: true }, getChildItems: () => candidates };
function paper(id: number, changed: boolean) {
  return {
    id,
    libraryID: 1,
    itemType: "journalArticle",
    key: String(id).padStart(8, "A"),
    isEditable: () => true,
    hasChanged: () => changed,
    getCollections: () => [42],
  } as unknown as Zotero.Item;
}

describe("publication scheduler ownership", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    candidates.length = 0;
    collection.deleted = false;
    const key = "collection:1:CCCCCCCC";
    replaceTracking(new Map([[key, { key, watched: true }]]));
    vi.stubGlobal("addon", { data: { alive: true } });
    vi.stubGlobal("Zotero", {
      Collections: { get: () => collection, getByLibraryAndKey: () => collection },
      Prefs: { get: (name: string) => name.endsWith("maintenance.background") ? true : undefined },
    });
    vi.spyOn(preferences, "observeHostPrefs").mockReturnValue(() => {});
    vi.spyOn(store, "loadTracking").mockResolvedValue(undefined);
    vi.spyOn(tracker, "trackPublications").mockResolvedValue([]);
  });

  afterEach(async () => {
    await stopTracking();
    replaceTracking(new Map());
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("coalesces concurrent startup and never attaches after stop during load", async () => {
    const barrier = deferred();
    vi.mocked(store.loadTracking).mockReturnValueOnce(barrier.wait);
    const first = startTracking();
    const second = startTracking();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.loadTracking).toHaveBeenCalledTimes(1);
    await stopTracking();
    barrier.release();
    await Promise.all([first, second]);
    expect(preferences.observeHostPrefs).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not let a stopped run remove its replacement's timer", async () => {
    candidates.push(paper(1, false));
    const barrier = deferred();
    vi.mocked(tracker.trackPublications).mockImplementationOnce(async () => {
      await barrier.wait;
      return [];
    });
    await startTracking();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(tracker.trackPublications).toHaveBeenCalledTimes(1);
    const retired = stopTracking();
    expect(vi.mocked(tracker.trackPublications).mock.calls[0][2].aborted).toBe(true);
    await startTracking();
    barrier.release();
    await retired;
    await vi.advanceTimersByTimeAsync(90_000);
    expect(tracker.trackPublications).toHaveBeenCalledTimes(2);
  });

  it("skips pending edits, repeated members and foreign items before applying the 50-item cap", async () => {
    const duplicate = paper(51, false);
    candidates.push(...Array.from({ length: 50 }, (_, i) => paper(i + 1, true)), Object.assign(paper(1000, false), { libraryID: 2 }), duplicate, duplicate, ...Array.from({ length: 53 }, (_, i) => paper(i + 52, false)));
    await startTracking();
    await vi.advanceTimersByTimeAsync(91_000);
    const selected = vi.mocked(tracker.trackPublications).mock.calls[0][0];
    expect(selected.map(item => item.id)).toEqual(Array.from({ length: 50 }, (_, i) => i + 51));
    expect(isWatched(duplicate)).toBe(true);
    collection.deleted = true;
    expect(isWatched(duplicate)).toBe(false);
  });
});

describe("publication queue", () => {
  it("runs independent keys concurrently, releases a cancelled waiter and recovers from failures", async () => {
    const barrier = deferred();
    const signal = new AbortController().signal;
    const first = runTrackingBatch(["1:A"], signal, () => barrier.wait);
    const controller = new AbortController();
    const waiting = vi.fn(async () => {});
    const queued = runTrackingBatch(["1:A", "1:B"], controller.signal, waiting);
    const second = runTrackingBatch(["1:B"], signal, async () => 2);
    await expect(runTrackingBatch(["2:A"], signal, async () => 3)).resolves.toBe(3);
    controller.abort(new Error("cancelled"));
    await expect(queued).rejects.toThrow("cancelled");
    expect(waiting).not.toHaveBeenCalled();
    await expect(second).resolves.toBe(2);
    barrier.release();
    await first;
    await expect(runTrackingBatch(["1:A"], signal, async () => {
      throw new Error("disk error");
    })).rejects.toThrow("disk error");
    await expect(runTrackingBatch(["1:A"], signal, async () => 4)).resolves.toBe(4);
  });
});
