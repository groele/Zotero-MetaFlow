import { identifyPdfRoles } from "../../../services/duplicates/attachment-hygiene-runner";
import type { PdfAttachmentCandidate } from "../../../services/publication-timeline/attachment-selector";
import { resolveAddonHost } from "../../../kernel/host-globals";
import { defineRule } from "../../../services/lint/rule-base";
import { getPref, readIntPref } from "../../../services/preferences/prefs";
import { eligibleMainPdf, selectMainPdfAttachment } from "../../../services/publication-timeline/attachment-selector";
import { fetchOnlineTimelineDates } from "../../../services/publication-timeline/online-dates";
import { computeTimelineMetrics, parsePublicationTimelineText } from "../../../services/publication-timeline/parser";
import { computeAttachmentFingerprint, readAttachmentTimelineText } from "../../../services/publication-timeline/pdf-reader";
import {
  flushTimelineStore,
  getTimelineEntrySync,
  loadTimelineStore,
  resolveTimelineView,
  saveAutoTimelineResult,
  TIMELINE_PARSER_VERSION,
} from "../../../services/publication-timeline/store";
import { redrawItemValues } from "../../../utils/item-value-refresh";
import { getString } from "../../../utils/locale";

function timelineReport(view: ReturnType<typeof resolveTimelineView>) {
  const parts: string[] = [];
  const add = (key: string, date?: string) => {
    if (date)
      parts.push([getString((`timeline-pane-${key}`) as any), date].join(" "));
  };
  add("received", view.received?.date);
  for (const revision of view.revisions)
    add("revised", revision.date);
  add("accepted", view.accepted?.date);
  add("online", view.online?.date);
  add("published", view.published?.date);
  const days = view.metrics.receivedToAcceptedDays;
  if (days !== null && days >= 0)
    parts.push(getString((view.hasManualOverride ? "timeline-pane-summary-manual" : "timeline-pane-summary") as any, { args: { days } }));
  const conflict = view.hasCandidateConflict || view.metrics.hasDateInversion || ["needs-review", "doi-mismatch"].includes(view.effectiveStatus);
  if (conflict)
    parts.push(getString("timeline-pane-conflict" as any));
  return {
    level: conflict || !parts.length ? "warning" as const : "info" as const,
    message: parts.length ? parts.join(" · ") : getString("timeline-pane-empty" as any, { args: { status: view.effectiveStatus } }),
  };
}

function createConcurrencyLimiter(limit: number) {
  let active = 0;
  const waiters: Array<() => void> = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= limit)
      await new Promise<void>(resolve => waiters.push(resolve));
    active++;
    try {
      return await fn();
    }
    finally {
      active--;
      waiters.shift()?.();
    }
  };
}

export const ToolExtractPublicationTimeline = defineRule({
  id: "tool-extract-publication-timeline",
  category: "tool",
  scope: "item",
  async prepare() {
    await loadTimelineStore();
    const limit = readIntPref("timeline.concurrency" as any, 1, 1, 4);
    return { ready: true, runLimited: createConcurrencyLimiter(limit) };
  },
  async apply({ item, options, signal, report }) {
    const runLimited: <T>(fn: () => Promise<T>) => Promise<T>
      = typeof (options as any)?.runLimited === "function" ? (options as any).runLimited : fn => fn();
    return runLimited(async () => {
      if (signal?.aborted)
        return;

      const attachmentIDs = item.getAttachments?.() || [];
      const candidates: PdfAttachmentCandidate[] = [];
      const byKey = new Map<string, Zotero.Item>();

      for (const attID of attachmentIDs) {
        if (signal?.aborted)
          return;
        const att = await Zotero.Items.getAsync(attID);
        if (!att || att.deleted || (att as any).inTrash)
          continue;
        let filePath = att.attachmentFilename || "";
        try {
          if (typeof att.getFilePathAsync === "function") {
            const path = await att.getFilePathAsync();
            if (!path)
              continue;
            filePath = String(path);
          }
        }
        catch {
          continue;
        }
        byKey.set(att.key, att);
        candidates.push({
          id: att.id,
          key: att.key,
          title: String(att.getField?.("title") || ""),
          filePath,
          contentType: String((att as any).attachmentContentType || ""),
          linkMode: Number((att as any).attachmentLinkMode ?? 0),
        });
      }

      const existing = getTimelineEntrySync(item.libraryID, item.key);
      let selection = selectMainPdfAttachment(candidates, existing?.auto?.attachmentKey);
      if (candidates.length) {
        const roles = await identifyPdfRoles(item, [...byKey.values()], signal);
        signal?.throwIfAborted();
        const main = candidates.find(c => roles.get(c.id)?.role === "main_pdf"
          && eligibleMainPdf(c));
        if (main)
          selection = { kind: "selected", attachment: main };
        else if (selection.kind === "selected" && roles.has(selection.attachment.id))
          selection = { kind: "none" };
      }
      const journalTitle = String(item.getField("publicationTitle") || item.getField("proceedingsTitle") || "").trim();
      const doi = String(item.getField("DOI") || "").trim();
      const journalPort = resolveAddonHost()?.kernel?.ports?.get?.("journal-insights");

      const onlineEnabled = !(options as any)?.offlineOnly && getPref("timeline.onlineEnrichment" as any, true) !== false;

      if (selection.kind === "none") {
        if (onlineEnabled && doi && !signal?.aborted) {
          const online = await fetchOnlineTimelineDates(doi, signal);
          if (signal?.aborted)
            return;
          if (online.unavailable || !(online.received || online.accepted || online.online || online.published || online.revisions?.length)) {
            report({ level: "warning", message: getString(online.unavailable ? "quick-network" as any : "quick-empty" as any) });
            return;
          }
          if (online.revisions?.length || online.received || online.accepted || online.online || online.published) {
            const metrics = computeTimelineMetrics({
              received: online.received,
              revisions: online.revisions ?? [],
              accepted: online.accepted,
              online: online.online,
              published: online.published,
            });
            const status = online.received && online.accepted ? "complete" : "partial";
            const saved = saveAutoTimelineResult({
              libraryID: item.libraryID,
              itemKey: item.key,
              journalTitle,
              doi,
              itemType: item.itemType,
              status,
              parsed: {
                status,
                received: online.received,
                revisions: online.revisions ?? [],
                accepted: online.accepted,
                online: online.online,
                published: online.published,
                metrics,
                issues: [],
              },
            });
            await flushTimelineStore();
            await redrawItemValues([item.id]);
            await journalPort?.refreshPane([item.id]);
            const view = resolveTimelineView(saved);
            report(timelineReport(view));
            return;
          }
        }
        saveAutoTimelineResult({
          libraryID: item.libraryID,
          itemKey: item.key,
          journalTitle,
          doi,
          itemType: item.itemType,
          status: "no-pdf",
        });
        await flushTimelineStore();
        await journalPort?.refreshPane([item.id]);
        report({ level: "warning", message: getString("timeline-report-no-pdf" as any) });
        return;
      }

      if (selection.kind === "ambiguous") {
        saveAutoTimelineResult({
          libraryID: item.libraryID,
          itemKey: item.key,
          journalTitle,
          doi,
          itemType: item.itemType,
          status: "ambiguous-main-pdf",
        });
        await flushTimelineStore();
        await journalPort?.refreshPane([item.id]);
        report({ level: "warning", message: getString("timeline-report-ambiguous" as any, { args: { count: selection.candidates.length } }) });
        return;
      }

      const att = byKey.get(selection.attachment.key)!;
      const fingerprint = await computeAttachmentFingerprint(att, selection.attachment.filePath);

      if (
        existing?.auto?.fingerprint === fingerprint
        && (existing.doi || "") === doi
        && existing.auto.parserVersion === TIMELINE_PARSER_VERSION
        && !["read-error", "needs-review", "doi-mismatch"].includes(existing.auto.status)
        && !(onlineEnabled && doi && (existing.auto.status === "unmatched" || existing.auto.status === "partial"))
      ) {
        const view = resolveTimelineView(existing);
        await journalPort?.refreshPane([item.id]);
        report(timelineReport(view));
        return;
      }

      const readRes = await readAttachmentTimelineText(att, signal);
      if (signal?.aborted)
        return;

      if (readRes.kind !== "ok") {
        saveAutoTimelineResult({
          libraryID: item.libraryID,
          itemKey: item.key,
          journalTitle,
          doi,
          itemType: item.itemType,
          attachmentKey: att.key,
          fingerprint,
          status: readRes.kind,
        });
        await flushTimelineStore();
        await journalPort?.refreshPane([item.id]);
        report({ level: "warning", message: getString("timeline-report-read-issue" as any, { args: { kind: readRes.kind } }) });
        return;
      }

      let parsed = parsePublicationTimelineText({
        text: readRes.frontText,
        pageNumber: readRes.pageVerified ? 1 : undefined,
        expectedDOI: doi || undefined,
        source: readRes.source,
      });

      if (parsed.status === "unmatched" && readRes.tailText) {
        parsed = parsePublicationTimelineText({
          text: readRes.tailText,
          expectedDOI: doi || undefined,
          source: readRes.source,
        });
      }

      // Online enrichment via CrossRef assertions & publication dates when local PDF misses milestones.
      if (parsed.status !== "doi-mismatch" && onlineEnabled && doi && (!parsed.received || !parsed.accepted || !parsed.online || !parsed.published) && !signal?.aborted) {
        const online = await fetchOnlineTimelineDates(doi, signal);
        if (signal?.aborted)
          return;
        if (online.unavailable) {
          report({ level: "warning", message: getString("quick-network" as any) });
          if (existing?.auto?.fingerprint === fingerprint && existing.doi === doi)
            return;
        }
        const coreConflict = (["received", "accepted"] as const).some(key =>
          parsed[key]?.date && online[key]?.date && parsed[key]?.date !== online[key]?.date);
        const pubConflict = (["online", "published"] as const).some(key =>
          parsed[key]?.date && online[key]?.date && parsed[key]?.date !== online[key]?.date);
        if (coreConflict) {
          parsed = { ...parsed, status: "needs-review", issues: [...parsed.issues, "crossref-date-conflict"] };
          report({ level: "warning", message: getString("quick-conflict" as any) });
        }
        else if (pubConflict) {
          parsed = { ...parsed, issues: [...parsed.issues, "crossref-pub-date-diff"] };
        }
        if (online.received && !parsed.received)
          parsed = { ...parsed, received: online.received };
        if (online.revisions?.length && parsed.revisions.length === 0)
          parsed = { ...parsed, revisions: online.revisions };
        if (online.accepted && !parsed.accepted)
          parsed = { ...parsed, accepted: online.accepted };
        if (online.online && !parsed.online)
          parsed = { ...parsed, online: online.online };
        if (online.published && !parsed.published)
          parsed = { ...parsed, published: online.published };
        const nextStatus = parsed.received && parsed.accepted && parsed.status !== "needs-review"
          ? "complete"
          : (parsed.status === "unmatched" && (parsed.received || parsed.accepted || parsed.online || parsed.published))
              ? "partial"
              : parsed.status;
        parsed = {
          ...parsed,
          metrics: computeTimelineMetrics({
            received: parsed.received,
            revisions: parsed.revisions,
            accepted: parsed.accepted,
            online: parsed.online,
            published: parsed.published,
          }),
          status: nextStatus,
        };
      }

      if (signal?.aborted)
        return;
      if (parsed.metrics.hasDateInversion)
        parsed = { ...parsed, status: "needs-review" };
      const saved = saveAutoTimelineResult({
        libraryID: item.libraryID,
        itemKey: item.key,
        journalTitle,
        doi,
        itemType: item.itemType,
        attachmentKey: att.key,
        fingerprint,
        status: parsed.status,
        parsed,
      });
      await flushTimelineStore();
      await redrawItemValues([item.id]);
      await journalPort?.refreshPane([item.id]);

      const view = resolveTimelineView(saved);
      report(timelineReport(view));
    });
  },
});
