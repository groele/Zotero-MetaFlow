export type ReadJsonOutcome<T = unknown>
  = | { status: "ok"; data: T }
    | { status: "missing" }
    | { status: "oversized"; bytes: number }
    | { status: "corrupt"; error: unknown }
    | { status: "io-error"; error: unknown };

function isJsonSyntaxError(error: unknown): boolean {
  if (error instanceof SyntaxError)
    return true;
  const text = String(error);
  return /JSON|SyntaxError|unexpected\s+(?:token|end|character)|parse/i.test(text);
}

/** Distinguish missing, oversized, corrupt JSON, and transient I/O errors before any write can overwrite disk state. */
export async function readJsonOutcome<T = unknown>(path: string, maxBytes?: number): Promise<ReadJsonOutcome<T>> {
  if (typeof IOUtils === "undefined" || typeof IOUtils.exists !== "function" || typeof IOUtils.readJSON !== "function")
    return { status: "missing" };
  let exists = false;
  try {
    exists = await IOUtils.exists(path);
  }
  catch (error) {
    return { status: "io-error", error };
  }
  if (!exists)
    return { status: "missing" };

  if (typeof maxBytes === "number" && maxBytes > 0 && typeof IOUtils.stat === "function") {
    try {
      const stat = await IOUtils.stat(path);
      const size = Number(stat?.size || 0);
      if (size > maxBytes)
        return { status: "oversized", bytes: size };
    }
    catch (error) {
      return { status: "io-error", error };
    }
  }

  try {
    const data = await IOUtils.readJSON(path) as T;
    return { status: "ok", data };
  }
  catch (error) {
    return isJsonSyntaxError(error)
      ? { status: "corrupt", error }
      : { status: "io-error", error };
  }
}

/** Preserve a timestamped forensic copy of an unparsable cache file instead of overwriting it silently. */
export async function quarantineCorruptCacheFile(path: string): Promise<string | undefined> {
  if (typeof IOUtils === "undefined" || typeof IOUtils.copy !== "function")
    return undefined;
  const quarantinePath = `${path}.corrupt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    await IOUtils.copy(path, quarantinePath);
    return quarantinePath;
  }
  catch {
    return undefined;
  }
}
