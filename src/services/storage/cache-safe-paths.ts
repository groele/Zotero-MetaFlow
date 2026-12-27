import { isDirectEntry, isMissingWindowsEntry } from "../host/cache-entry";
import { validateCustomCacheDirectory } from "./cache-paths";

export type CacheDirectoryFailure = "unsafe-path" | "destination-conflict" | "source-protected" | "flush-failed" | "io-error";

export class CacheDirectoryError extends Error {
  constructor(public readonly code: CacheDirectoryFailure) { super(code); }
}

export async function inspectPath(path: string, expected: "directory" | "regular"): Promise<boolean> {
  const windows = /^[a-z]:[\\/]/i.test(path);
  let kind;
  try {
    kind = (await IOUtils.stat(path)).type;
  }
  catch (error) {
    if ((error as { name?: string } | null)?.name !== "NotFoundError")
      throw error;
    if (windows && !await isMissingWindowsEntry(path))
      throw new CacheDirectoryError("unsafe-path");
    return false;
  }
  if (kind !== expected || !await isDirectEntry(path).catch(() => false))
    throw new CacheDirectoryError("unsafe-path");
  return true;
}

export async function safeDirectory(path: string): Promise<string> {
  if (!validateCustomCacheDirectory(path).ok || /^(?:[a-z]:[\\/]|[\\/]{2}|\/)$/i.test(path) || /^[\\/]{2}/.test(path))
    throw new CacheDirectoryError("unsafe-path");
  const canonical = PathUtils.normalize(path);
  if (!validateCustomCacheDirectory(canonical).ok)
    throw new CacheDirectoryError("unsafe-path");
  // Check both spellings: normalization may resolve an alias before stat sees it.
  for (const candidate of new Set([path, canonical])) {
    let dir: string | null = candidate;
    // Never ask Gecko to walk above a POSIX or Windows volume root.
    while (dir && dir !== "/" && !/^[a-z]:[\\/]?$/i.test(dir)) {
      await inspectPath(dir, "directory");
      const parent: string | null = PathUtils.parent(dir);
      dir = parent === dir ? null : parent;
    }
  }
  return canonical;
}
