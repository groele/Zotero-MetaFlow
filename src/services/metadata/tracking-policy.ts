import type { TrackEntry } from "../storage/tracking-data";
import type { IntegrityCheck } from "./integrity-coverage";
import type { TransformedData } from "./tool-update-metadata/services/base-service";
import type { CrossrefWork } from "./tool-update-metadata/services/crossref-service";
import { firstCreator } from "./review-policy";
import { normalizeDOI, titlesAgree } from "./tool-update-metadata/policy";
import { hasScientificTitleConflict } from "./tool-update-metadata/scientific-title";
import { transformCrossrefWork } from "./tool-update-metadata/services/crossref-service";

export const locatorFields = ["volume", "issue", "pages"] as const;
type Locator = typeof locatorFields[number];
export type LocatorUpdate = Partial<Record<Locator, string>>;
export const DAY = 86_400_000;

export function trackDue(row: TrackEntry | undefined, stamp: string, now: number, retryOnly = false) {
  if (retryOnly)
    return row?.status === "failed" || Boolean(row?.missing?.length);
  return !row || row.stamp !== stamp || !row.retryAt || row.retryAt <= now;
}

function datePart(parts?: number[][]) {
  const p = parts?.[0];
  if (!p || p.length > 3 || !p.length || !p.every(Number.isInteger))
    return;
  const [y, m = 1, d = 1] = p;
  if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate())
    return;
  return p.map(n => String(n).padStart(2, "0")).join("-");
}

export function planPublication(local: TransformedData, work: CrossrefWork, suppressed: string[] = []) {
  const remote = transformCrossrefWork(work);
  const doi = normalizeDOI(local.DOI);
  const fields: LocatorUpdate = {};
  const author = firstCreator(local);
  const conflict = !doi || normalizeDOI(work.DOI) !== doi || !local.title || !remote.title
    || !titlesAgree(local.title, remote.title) || hasScientificTitleConflict(local.title, remote.title)
    || !author || author !== firstCreator(remote)
    || (work.type && work.type !== "journal-article")
    || locatorFields.some(f => local[f]?.trim() && remote[f]?.trim() && local[f]?.trim() !== remote[f]?.trim());
  if (conflict)
    return { fields, status: "conflict" as const };
  for (const field of locatorFields) {
    const value = remote[field]?.trim();
    if (!local[field]?.trim() && value && value.length <= 100 && !/^(?:n\/?a|none|null|undefined|0|-+)$/i.test(value)
      && !/[\p{Cc}<>]/u.test(value) && !suppressed.includes(`${field}=${value}`)) {
      fields[field] = value;
    }
  }
  const online = datePart(work["published-online"]?.["date-parts"]);
  const printed = datePart(work["published-print"]?.["date-parts"]);
  const waiting = Boolean(online && !printed && !local.pages && !remote.pages && !local.volume && !remote.volume);
  return { fields, online, printed, status: waiting ? "waiting" as const : "current" as const };
}

export function restoredCoverage(row?: TrackEntry): IntegrityCheck | undefined {
  if (!row?.missing?.length || !row.doi || !row.sources)
    return;
  const sources: IntegrityCheck["sources"] = {};
  for (const text of row.sources) {
    const [provider, level] = text.split("=");
    if ((provider === "crossref" || provider === "openalex") && !row.missing.includes(provider)
      && (level === "clean" || level === "retracted" || level === "concern" || level === "correction")) {
      sources[provider] = { level, reasons: [], relatedDOIs: [] };
    }
  }
  return { doi: row.doi, sources, assessment: { level: "unchecked", reasons: [], relatedDOIs: [] }, coverage: "partial", missing: [] };
}

export function noticeFields(previous: TrackEntry | undefined, check: IntegrityCheck) {
  const { assessment, sources, missing } = check;
  const events = [...(previous?.notices || [])];
  if (["retracted", "correction", "concern"].includes(assessment.level)) {
    const incoming = assessment.notices?.length ? assessment.notices : (assessment.relatedDOIs.length ? assessment.relatedDOIs : [""]).map(doi => ({ kind: assessment.level, doi }));
    for (const notice of incoming) {
      const value = `${notice.kind}:${notice.doi || ""}`;
      if (value.length <= 512 && !events.includes(value))
        events.push(value);
    }
  }
  return { notices: events.slice(-32), sources: Object.entries(sources).map(([p, a]) => `${p}=${a.level}`), missing };
}
