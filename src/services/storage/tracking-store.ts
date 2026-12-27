import type { TrackEntry } from "./tracking-data";
import { createLogger } from "../../utils/logger";
import { cacheMutation } from "./cache-mutation";
import { ensureMetaFlowCacheDirectory, metaflowCacheDirectory } from "./cache-paths";
import { inspectPath, safeDirectory } from "./cache-safe-paths";
import { beginTrackingLoad, decodeTracking, replaceTracking, TRACKING_BYTES, TRACKING_FILE, trackingBlocked, trackingEntries, trackingGeneration } from "./tracking-data";

let currentPath = "";
let lastRead: string | undefined;
let saving: Promise<unknown> | undefined;

async function readDocument(path: string) {
  if (!await inspectPath(path, "regular"))
    return undefined;
  if (Number((await IOUtils.stat(path)).size) > TRACKING_BYTES)
    throw new Error("Oversized tracking document");
  return IOUtils.readUTF8(path);
}

export async function loadTracking() {
  if (typeof PathUtils === "undefined" || typeof IOUtils === "undefined" || !metaflowCacheDirectory())
    return;
  const generation = beginTrackingLoad();
  try {
    if (saving)
      await saving.catch(() => {});
    const folder = await safeDirectory(metaflowCacheDirectory());
    const path = PathUtils.join(folder, TRACKING_FILE);
    const raw = await readDocument(path);
    const data = raw === undefined ? new Map<string, TrackEntry>() : decodeTracking(JSON.parse(raw));
    if (generation !== trackingGeneration())
      return;
    currentPath = path;
    lastRead = raw;
    replaceTracking(data);
  }
  catch {
    if (generation !== trackingGeneration())
      return;
    currentPath = "";
    replaceTracking(new Map(), true);
  }
}

const commitTracking = cacheMutation(async (change: (next: Map<string, TrackEntry>) => void, expected: number | undefined) => {
  if (expected !== undefined && expected !== trackingGeneration())
    throw new Error("Tracking scope changed");
  const folder = await safeDirectory(metaflowCacheDirectory());
  const path = PathUtils.join(folder, TRACKING_FILE);
  if (path !== currentPath)
    await loadTracking();
  if (expected !== undefined && expected !== trackingGeneration())
    throw new Error("Tracking scope changed");
  if (trackingBlocked() || currentPath !== path)
    throw new Error("Tracking store unavailable");
  const generation = trackingGeneration();
  const next = new Map(trackingEntries());
  change(next);
  const payload = { version: 1, entries: [...next.values()] };
  const parsed = decodeTracking(payload);
  const text = JSON.stringify(payload);
  if (text === lastRead)
    return;
  if (new TextEncoder().encode(text).length > TRACKING_BYTES)
    throw new Error("Tracking document too large");
  await ensureMetaFlowCacheDirectory(folder);
  await safeDirectory(folder);
  const temp = `${path}.tmp`;
  if (await inspectPath(temp, "regular") || await readDocument(path) !== lastRead)
    throw new Error("Tracking file changed or recovery pending");
  if (generation !== trackingGeneration())
    throw new Error("Tracking scope changed");
  try {
    saving = IOUtils.writeUTF8(path, text, { tmpPath: temp, flush: true });
    await saving;
  }
  finally {
    saving = undefined;
  }
  if (generation !== trackingGeneration())
    return;
  lastRead = text;
  replaceTracking(parsed);
});

export function editTracking(change: (next: Map<string, TrackEntry>) => void) {
  return commitTracking(change, currentPath ? trackingGeneration() : undefined);
}

export async function rememberUndo(items: Map<string, string[]>) {
  if (!items.size || !trackingEntries().size)
    return;
  const targets = [...items].filter(([key, values]) => trackingEntries().get(key)?.changes?.some(change => values.includes(change)));
  if (!targets.length)
    return;
  await editTracking((rows) => {
    for (const [key, values] of targets) {
      const row = rows.get(key);
      if (!row)
        continue;
      const removed = row.changes?.filter(change => values.includes(change)) || [];
      rows.set(key, { ...row, suppressed: [...new Set([...(row.suppressed || []), ...removed])].slice(-16), changes: row.changes?.filter(c => !removed.includes(c)) });
    }
  }).catch(error => createLogger("tracking").warn("Cannot save tracking exclusion", error));
}
