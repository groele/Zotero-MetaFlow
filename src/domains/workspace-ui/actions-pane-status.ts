export type ActionSummaryKey = "clean" | "saved" | "cancelled" | "failed" | "warning";

export interface InterpretedActionStatus {
  level: "success" | "warning" | "error";
  summaryKey: ActionSummaryKey;
}

interface ActionResultSnapshot {
  cancelled?: boolean;
  failed?: number;
  preparationFailed?: number;
  saved?: number;
  warnings?: number;
  records?: ReadonlyArray<{ level?: string } | null | undefined>;
}

function count(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Missing results are not a clean pass. Warnings stay warnings; saves stay saved. */
export function interpretSidebarActionResult(result: ActionResultSnapshot | null | undefined): InterpretedActionStatus {
  if (result == null)
    return { level: "error", summaryKey: "failed" };
  if (result.cancelled)
    return { level: "warning", summaryKey: "cancelled" };

  const records = result.records ?? [];
  const hasError = count(result.failed) > 0
    || count(result.preparationFailed) > 0
    || records.some(record => record?.level === "error");
  if (hasError)
    return { level: "error", summaryKey: "failed" };
  if (count(result.saved) > 0)
    return { level: "success", summaryKey: "saved" };

  const hasWarning = count(result.warnings) > 0 || records.some(record => record?.level === "warning");
  if (hasWarning)
    return { level: "warning", summaryKey: "warning" };
  return { level: "success", summaryKey: "clean" };
}
