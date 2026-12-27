import { cacheMutation } from "../storage/cache-mutation";
import { ensureMetaFlowCacheDirectory, metaflowCacheDirectory } from "../storage/cache-paths";
import { inspectPath, safeDirectory } from "../storage/cache-safe-paths";

type LedgerName = "attachment-recovery.json" | "supplementary-manifest.json";
const MAX_BYTES = 4 * 1024 * 1024;

async function readDocument(path: string) {
  if (!await inspectPath(path, "regular"))
    return undefined;
  if (Number((await IOUtils.stat(path)).size) > MAX_BYTES)
    throw new Error("Oversized attachment document");
  return IOUtils.readUTF8(path);
}

/** No deferred flush. Cache-directory migration and read-modify-write share one queue. */
export function attachmentLedger<T>(name: LedgerName, max: number, valid: (row: T) => boolean) {
  const transaction = cacheMutation(async (transform?: (entries: T[]) => T[]) => {
    if (!metaflowCacheDirectory() || typeof IOUtils === "undefined" || typeof IOUtils.readUTF8 !== "function" || typeof PathUtils === "undefined")
      throw new Error("Attachment storage unavailable");
    const dir = await safeDirectory(metaflowCacheDirectory());
    const path = PathUtils.join(dir, name);
    const lastRead = await readDocument(path);
    const current: { version: number; entries: T[] } = lastRead === undefined ? { version: 1, entries: [] } : JSON.parse(lastRead);
    if (current?.version !== 1 || !Array.isArray(current.entries) || current.entries.length > max || !current.entries.every(valid))
      throw new Error("Unexpected attachment storage format");
    if (!transform)
      return current.entries;
    let entries = transform(current.entries).slice(-max);
    if (!entries.every(valid))
      throw new Error("Invalid attachment record");
    let text = JSON.stringify({ version: 1, entries });
    if (text === lastRead)
      return entries;
    while (new TextEncoder().encode(text).byteLength > MAX_BYTES) {
      if (entries.length < 2)
        throw new Error("Oversized attachment record");
      entries = entries.slice(Math.ceil(entries.length / 8));
      text = JSON.stringify({ version: 1, entries });
    }
    await ensureMetaFlowCacheDirectory(dir);
    await safeDirectory(dir);
    const temp = `${path}.tmp`;
    if (await inspectPath(temp, "regular") || await readDocument(path) !== lastRead)
      throw new Error("Attachment history changed or recovery pending");
    await IOUtils.writeUTF8(path, text, { tmpPath: temp, flush: true });
    return entries;
  });
  return {
    read: () => transaction(),
    update: (transform: (entries: T[]) => T[]) => transaction(transform),
  };
}
