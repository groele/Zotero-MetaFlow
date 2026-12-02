import {
  API_CACHE_FILE,
  CACHE_AUDIT_FILE,
  JOURNAL_RANKINGS_FILE,
  metaflowCacheDirectory,
  OPERATION_HISTORY_FILE,
} from "./cache-paths";
import { createLogger } from "./logger";

const logger = createLogger("cache-hygiene");

export const STALE_TMP_AGE_MS = 3_600_000;
export const CORRUPT_RETENTION_MS = 7 * 86_400_000;
export const MAX_CORRUPT_COPIES_PER_FILE = 3;

export const LEGACY_CACHE_FILES = [
  "api-responses-v1.json",
  "api-responses-v1.json.tmp",
  "operation-history-v1.json",
  "operation-history-v1.json.bak",
  "operation-history-v1.json.tmp",
  "operation-history-v1.json.bak.tmp",
] as const;

const OWNED_TMP_FILES = new Set<string>([
  `${API_CACHE_FILE}.tmp`,
  `${OPERATION_HISTORY_FILE}.tmp`,
  `${OPERATION_HISTORY_FILE}.bak.tmp`,
  `${JOURNAL_RANKINGS_FILE}.tmp`,
  `${JOURNAL_RANKINGS_FILE}.bak.tmp`,
  `${CACHE_AUDIT_FILE}.tmp`,
  `${CACHE_AUDIT_FILE}.bak.tmp`,
]);

const WRITE_PROBE_RE = /^\.metaflow-write-probe-\d+\.tmp$/;
const CORRUPT_FILE_RE = /^(api-cache|operation-history|journal-rankings|cache-audit)\.json\.corrupt-(\d+)-[a-z0-9]+$/i;

export interface HygieneSweepResult {
  removedLegacy: number;
  removedStaleTmp: number;
  removedOldCorrupt: number;
  totalRemoved: number;
}

function fileBasename(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

/** Sweep only MetaFlow-owned legacy, stale temporary, and expired quarantine artifacts. */
export async function sweepOwnedCacheArtifacts(directory = metaflowCacheDirectory(), now = Date.now()): Promise<HygieneSweepResult> {
  const result: HygieneSweepResult = {
    removedLegacy: 0,
    removedStaleTmp: 0,
    removedOldCorrupt: 0,
    totalRemoved: 0,
  };
  if (!directory || typeof IOUtils === "undefined" || typeof PathUtils === "undefined" || typeof IOUtils.remove !== "function")
    return result;

  for (const legacy of LEGACY_CACHE_FILES) {
    const target = PathUtils.join(directory, legacy);
    try {
      if (typeof IOUtils.exists === "function" && await IOUtils.exists(target)) {
        await IOUtils.remove(target, { ignoreAbsent: true });
        result.removedLegacy++;
      }
      else if (typeof IOUtils.exists !== "function") {
        await IOUtils.remove(target, { ignoreAbsent: true });
      }
    }
    catch (error) {
      logger.debug("Ignoring legacy cache removal failure", legacy, error);
    }
  }

  if (typeof IOUtils.getChildren !== "function" || typeof IOUtils.stat !== "function") {
    result.totalRemoved = result.removedLegacy;
    return result;
  }

  const children = await IOUtils.getChildren(directory).catch(() => [] as string[]);
  const corruptGroups = new Map<string, Array<{ path: string; stamp: number }>>();

  for (const childPath of children) {
    const name = fileBasename(childPath);
    if (OWNED_TMP_FILES.has(name) || WRITE_PROBE_RE.test(name)) {
      try {
        const st = await IOUtils.stat(childPath);
        if (st?.type === "regular" && Number(st.lastModified) > 0 && now - Number(st.lastModified) > STALE_TMP_AGE_MS) {
          await IOUtils.remove(childPath, { ignoreAbsent: true });
          result.removedStaleTmp++;
        }
      }
      catch {
        // Ignore transient locked temp files.
      }
      continue;
    }

    const corruptMatch = name.match(CORRUPT_FILE_RE);
    if (corruptMatch) {
      const base = corruptMatch[1];
      const stamp = Number(corruptMatch[2]) || 0;
      const list = corruptGroups.get(base) || [];
      list.push({ path: childPath, stamp });
      corruptGroups.set(base, list);
    }
  }

  for (const list of corruptGroups.values()) {
    list.sort((a, b) => b.stamp - a.stamp);
    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      const expired = entry.stamp > 0 && now - entry.stamp > CORRUPT_RETENTION_MS;
      if (i >= MAX_CORRUPT_COPIES_PER_FILE || expired) {
        try {
          await IOUtils.remove(entry.path, { ignoreAbsent: true });
          result.removedOldCorrupt++;
        }
        catch {
          // Ignore locked quarantine files.
        }
      }
    }
  }

  result.totalRemoved = result.removedLegacy + result.removedStaleTmp + result.removedOldCorrupt;
  return result;
}
