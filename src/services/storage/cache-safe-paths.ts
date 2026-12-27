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

// Check the original spelling before normalization can hide a linked ancestor.
// Gecko on Unix requires an existing directory for PathUtils.normalize.
async function inspectDirectoryChain(path: string) {
  let existing = path;
  const missing: string[] = [];
  let dir: string | null = path;
  while (dir && dir !== "/" && !/^[a-z]:[\\/]?$/i.test(dir)) {
    const found = await inspectPath(dir, "directory");
    const parent: string | null = PathUtils.parent(dir);
    if (!found && dir.startsWith("/")) {
      if (dir !== existing || !parent || parent === dir)
        throw new CacheDirectoryError("unsafe-path");
      const name = PathUtils.filename(dir);
      if (!name || name === "." || name === "..")
        throw new CacheDirectoryError("unsafe-path");
      missing.push(name);
      existing = parent;
    }
    dir = parent === dir ? null : parent;
  }
  if (!missing.length)
    return PathUtils.normalize(path);

  // A dangling link may look missing to stat. Only the first absent component
  // can have a directory entry. Do not create any directories during a read.
  const first = missing.at(-1);
  if ((await IOUtils.getChildren(existing)).some(child => PathUtils.filename(child) === first))
    throw new CacheDirectoryError("unsafe-path");
  return PathUtils.join(PathUtils.normalize(existing), ...missing.reverse());
}

export async function safeDirectory(path: string): Promise<string> {
  if (!validateCustomCacheDirectory(path).ok || /^(?:[a-z]:[\\/]|[\\/]{2}|\/)$/i.test(path) || /^[\\/]{2}/.test(path))
    throw new CacheDirectoryError("unsafe-path");
  const canonical = await inspectDirectoryChain(path);
  if (!validateCustomCacheDirectory(canonical).ok)
    throw new CacheDirectoryError("unsafe-path");
  if (canonical !== path && await inspectDirectoryChain(canonical) !== canonical)
    throw new CacheDirectoryError("unsafe-path");
  return canonical;
}
