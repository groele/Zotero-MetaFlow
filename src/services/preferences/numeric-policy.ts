/** Bounds shared by the editor, the job scheduler and storage policies. */
export const numericBounds = {
  "lint.numConcurrent": [1, 16],
  "lint.delayOnAdded": [100, 60_000],
  "timeline.concurrency": [1, 4],
  "supplementary.download.maxFiles": [1, 20],
  "supplementary.download.maxFileMiB": [1, 100],
  "cache.easyScholarDays": [1, 3650],
  "cache.semanticScholarDays": [1, 3650],
  "backup.hours": [1, 168],
  "backup.keep": [2, 100],
  "cache.historyDays": [1, 3650],
  "cache.historyLimit": [20, 5000],
  "cache.maxMiB": [1, 512],
  "cache.maxEntries": [64, 100_000],
} as const;

export type NumericKey = keyof typeof numericBounds;

export function parseNumericSetting(key: NumericKey, value: unknown): number | null {
  const [min, max] = numericBounds[key];
  const number = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof number === "number" && Number.isInteger(number) && number >= min && number <= max ? number : null;
}
