import type { TrackEntry } from "../storage/tracking-data";
import type { IntegrityCheck } from "./integrity-coverage";
import type { TransformedData } from "./tool-update-metadata/services/base-service";
import type { CrossrefWork } from "./tool-update-metadata/services/crossref-service";
import type { LocatorUpdate } from "./tracking-policy";
import { getString } from "../../utils/locale";
import { abortableDelay } from "../../utils/rule-execution";
import { getPref } from "../preferences/prefs";
import { isSubsystemEnabled } from "../preferences/subsystems";
import { trackingBlocked, trackingEntries, trackingGeneration, trackKey } from "../storage/tracking-data";
import { editTracking } from "../storage/tracking-store";
import { isTrashedItem, isWritableItem } from "../transactions/item-write-policy";
import { checkIntegrityCoverage, integrityDOI } from "./integrity-coverage";
import { discoverIdentifiers, inspectPreprint } from "./metadata-inspector";
import { fetchCrossrefWorkByDOI } from "./open-access-grants";
import { isSupportedPreprintDOI } from "./preprint-status";
import { assertReviewFresh } from "./review-apply";
import { reviewRule } from "./review-rules";
import { normalizeDOI } from "./tool-update-metadata/policy";
import { DAY, locatorFields, noticeFields, planPublication, restoredCoverage, trackDue } from "./tracking-policy";

import { runTrackingBatch } from "./tracking-queue";

export type TrackingMode = "verify" | "preview" | "refresh" | "retry" | "scheduled";
export interface TrackingChange {
  item: Zotero.Item;
  row: TrackEntry;
  fields: LocatorUpdate;
  original: TransformedData;
}
export const enabled = (key: string, fallback = true) => getPref(key as any, fallback) === true;
export const canTrack = () => enabled("maintenance.tracking") && isSubsystemEnabled("enrichment") && !trackingBlocked();
export const supported = (item: Zotero.Item) => !!item?.key && !isTrashedItem(item) && ["journalArticle", "preprint"].includes(item.itemType);
export const stamp = (item: Zotero.Item) => [item.version, item.dateModified, Number(enabled("maintenance.integrity", false)), Number(enabled("workflow.updateVersions")), Number(enabled("workflow.updateBibliographic"))].join("|");

export function currentRecord(item: Zotero.Item) {
  const row = trackingEntries().get(trackKey(item));
  if (!row?.checked || !supported(item) || item.hasChanged?.())
    return;
  const doi = integrityDOI(String(item.getField("DOI") || ""));
  if (doi ? doi === row.doi : row.doi === "" && row.stamp?.startsWith([item.version, item.dateModified, ""].join("|")))
    return row;
}

function allowed(mode: TrackingMode) {
  return canTrack() && (mode !== "scheduled" || enabled("maintenance.background", false));
}

interface TrackingPlan extends TrackingChange {
  identity: string;
}

// Two local saves in the same second can share both the version and the modification date.
function fingerprint(item: Zotero.Item, data: TransformedData) {
  return JSON.stringify([item.itemType, data.DOI, data.title, data.creators, data.date, data.extra, data.url, data.archiveID]);
}

function enqueueChanges(changes: TrackingPlan[], signal: AbortSignal, fresh: (plan: TrackingPlan) => boolean) {
  const plans = new Map(changes.map(c => [c.item.id, c]));
  const rule = reviewRule(false, undefined, false, {
    applyVerifiedLocators({ item, report }) {
      const plan = plans.get(item.id);
      if (!plan || !fresh(plan) || trackKey(item) !== plan.row.key || !enabled("workflow.updateBibliographic") || item.hasChanged?.()) {
        return;
      }
      assertReviewFresh(item, plan.original);
      const latest = trackingEntries().get(plan.row.key);
      for (const field of locatorFields) {
        const value = plan.fields[field];
        if (value && latest?.doi === plan.row.doi && latest?.suppressed?.includes(`${field}=${value}`)) {
          delete plan.fields[field];
          continue;
        }
        if (value && !item.getField(field)) {
          item.setField(field, value);
          report({ field, source: "Crossref", code: "metadata-field-filled", level: "info", message: getString("review-field-applied", { args: { field } }) });
        }
      }
    },
  });
  return addon.runner.add({ items: changes.map(c => c.item), rules: [rule], silent: true, signal });
}

function planned(item: Zotero.Item, now: number): TrackingPlan {
  const original = item.toJSON() as TransformedData;
  const key = trackKey(item);
  const doi = integrityDOI(original.DOI);
  const old = trackingEntries().get(key);
  const row: TrackEntry = {
    ...(currentRecord(item) ?? { locks: old?.locks, watched: old?.watched }),
    sources: undefined,
    missing: undefined,
    key,
    checked: now,
    retryAt: now + 7 * DAY,
    stamp: stamp(item),
    doi,
    status: "current",
  };
  return { item, row, original, identity: fingerprint(item, original), fields: {} };
}

export async function trackPublications(
  items: Zotero.Item[],
  mode: TrackingMode,
  signal: AbortSignal,
  progress?: (done: number, total: number) => void,
  stillWatching: (item: Zotero.Item) => boolean = () => false,
) {
  if (!allowed(mode))
    return [];
  const generation = trackingGeneration();
  const active = () => !signal.aborted && generation === trackingGeneration() && allowed(mode);
  const inScope = (item: Zotero.Item) => supported(item) && !item.hasChanged?.() && (mode !== "scheduled" || (isWritableItem(item) && stillWatching(item)));
  const fresh = ({ item, row, identity }: TrackingPlan) => active() && inScope(item) && trackKey(item) === row.key
    && row.stamp === stamp(item) && identity === fingerprint(item, item.toJSON() as TransformedData);
  const writeAuthorized = mode !== "preview" && mode !== "verify" && enabled("workflow.updateBibliographic");
  const integrityAuthorized = enabled("maintenance.integrity", false);
  const versionsAuthorized = enabled("workflow.updateVersions");
  const now = Date.now();
  const unique = new Map<string, Zotero.Item>();
  for (const item of items) {
    if (!supported(item) || (mode === "scheduled" && (!isWritableItem(item) || !stillWatching(item))))
      continue;
    const key = trackKey(item);
    const old = trackingEntries().get(key);
    if (mode === "scheduled" && !trackDue(old, stamp(item), now))
      continue;
    if (mode === "retry" && !trackDue(old, stamp(item), now, true))
      continue;
    unique.set(key, item);
  }
  const pending = [...unique.values()];
  const works = new Map<string, Promise<CrossrefWork | null>>();
  const checks = new Map<string, Promise<IntegrityCheck>>();
  const results: Omit<TrackingChange, "original">[] = [];
  let done = 0;
  async function inspect(change: TrackingPlan) {
    const { item, row, original } = change;
    const doi = row.doi || "";
    if (item.itemType === "preprint" || isSupportedPreprintDOI(doi)) {
      if (!versionsAuthorized || !enabled("workflow.updateVersions")) {
        row.status = "unidentified";
        return;
      }
      const candidates = await discoverIdentifiers(item, signal, false, false);
      const id = candidates.find(c => c.kind === "arXiv") || candidates.find(c => c.kind === "DOI" && isSupportedPreprintDOI(c.value));
      if (!id || !fresh(change) || !enabled("workflow.updateVersions")) {
        row.status = "unidentified";
        return;
      }
      const proposal = await inspectPreprint(item, id, original, signal, true);
      row.publishedDOI = undefined;
      row.status = proposal.blocked || proposal.conflicts.length ? "conflict" : proposal.preprintURL ? "version" : "waiting";
      if (row.status === "version")
        row.publishedDOI = normalizeDOI(proposal.candidate.DOI);
      return;
    }
    if (!/^10\.\d{4,9}\/\S+$/.test(doi) || doi.length > 512) {
      row.status = "unidentified";
      row.doi = "";
      return;
    }
    const previous = trackingEntries().get(row.key);
    const retry = (mode === "retry" || mode === "scheduled") && previous?.doi === doi && previous.stamp === row.stamp;
    const prior = retry && enabled("maintenance.integrity", false) ? restoredCoverage(previous) : undefined;
    if (prior && previous?.status === "failed")
      delete prior.sources.crossref;
    const fetchWork = !prior?.sources.crossref || previous?.status === "failed";
    if (fetchWork && !works.has(doi))
      works.set(doi, fetchCrossrefWorkByDOI(doi, signal));
    const work = fetchWork ? await works.get(doi) : undefined;
    signal.throwIfAborted();
    if (!fresh(change))
      return;
    if (work) {
      const plan = planPublication(original, work, row.suppressed);
      row.status = plan.status;
      if (plan.status !== "conflict") {
        row.online = plan.online || row.online;
        row.printed = plan.printed || row.printed;
        change.fields = plan.fields;
      }
    }
    else {
      row.status = fetchWork ? "failed" : previous?.status;
    }
    if (integrityAuthorized && enabled("maintenance.integrity", false)) {
      const id = `${doi}:${prior ? JSON.stringify(prior.sources) : ""}`;
      if (!checks.has(id))
        checks.set(id, checkIntegrityCoverage(doi, signal, prior, { crossref: work ?? null }));
      const check = await checks.get(id)!;
      Object.assign(row, noticeFields(row, check));
    }
    if (row.status === "current")
      row.retryAt = now + 30 * DAY;
  }
  async function processBatch(batch: Zotero.Item[]) {
    const changes: TrackingPlan[] = [];
    let cursor = 0;
    const worker = async () => {
      while (cursor < batch.length && active()) {
        signal.throwIfAborted();
        const item = batch[cursor++];
        if (!inScope(item) || unique.get(trackKey(item)) !== item)
          continue;
        const latest = trackingEntries().get(trackKey(item));
        if ((mode === "scheduled" || mode === "retry") && !trackDue(latest, stamp(item), Date.now(), mode === "retry"))
          continue;
        const change = planned(item, Date.now());
        try {
          await inspect(change);
        }
        catch {
          signal.throwIfAborted();
          change.row.status = "failed";
          change.fields = {};
        }
        const { row } = change;
        if (row.status === "failed" || row.missing?.length)
          row.retryAt = now + DAY;
        if (!fresh(change))
          continue;
        changes.push(change);
        progress?.(++done, pending.length);
      }
    };
    const workers = await Promise.allSettled([worker(), worker(), worker()]);
    signal.throwIfAborted();
    const failed = workers.find(worker => worker.status === "rejected");
    if (failed)
      throw failed.reason;
    if (!active())
      return false;
    if (mode !== "preview") {
      const write = changes.filter(c => Object.keys(c.fields).length && isWritableItem(c.item) && fresh(c));
      if (writeAuthorized && write.length && enabled("workflow.updateBibliographic")) {
        const result = await enqueueChanges(write, signal, fresh);
        if (result?.cancelled || !active())
          return false;
        const saved = new Set(result?.changes.filter(c => c.saved).map(c => c.itemID));
        for (const change of write) {
          if (!Object.keys(change.fields).length)
            continue;
          if (!saved.has(change.item.id)) {
            change.row.status = "failed";
            change.row.retryAt = now + DAY;
            continue;
          }
          change.row.stamp = stamp(change.item);
          change.row.changes = Object.entries(change.fields).map(([field, value]) => `${field}=${value}`);
        }
      }
      if (changes.some(c => isWritableItem(c.item) && fresh(c))) {
        await editTracking((next) => {
          for (const change of changes) {
            if (!fresh(change) || !isWritableItem(change.item))
              continue;
            const row = change.row;
            const old = next.get(row.key);
            const previous = old?.doi === row.doi ? old : undefined;
            const suppressed = previous?.suppressed;
            const changed = [...new Set([...(previous?.changes || []), ...(row.changes || [])])].filter(value => !suppressed?.includes(value));
            row.changes = changed.length ? changed.slice(-16) : undefined;
            next.set(row.key, { ...row, watched: old?.watched, locks: old?.locks, suppressed });
          }
        });
      }
    }
    for (const change of changes) {
      // Release full Zotero snapshots after the commit boundary.
      if (fresh(change))
        results.push({ item: change.item, fields: change.fields, row: change.row });
    }
    return true;
  }
  for (let offset = 0; offset < pending.length; offset += 100) {
    signal.throwIfAborted();
    if (!active())
      break;
    const batch = pending.slice(offset, offset + 100);
    const proceed = mode === "preview"
      ? await processBatch(batch)
      : await runTrackingBatch(batch.map(trackKey), signal, () => processBatch(batch));
    if (proceed === false)
      break;
    if (works.size > 512)
      works.clear();
    if (checks.size > 512)
      checks.clear();
    await abortableDelay(0, signal);
  }
  return results;
}
