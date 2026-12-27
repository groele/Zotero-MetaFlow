import type { IntegrityCheck } from "../../../services/metadata/integrity-coverage";
import { resolveAddonHost } from "../../../kernel/host-globals";
import { loadJournalRankingIndex, readJournalRankingIndex } from "../../../services/journals/journal-ranking-index";
import { defineRule } from "../../../services/lint/rule-base";
import { checkIntegrityCoverage, integrityDOI } from "../../../services/metadata/integrity-coverage";
import {
  assessIntegrityRisk,
  upsertExtraPrefixedLines,
} from "../../../services/metadata/open-access-grants";
import { getPref } from "../../../services/preferences/prefs";
import { isTrashedItem } from "../../../services/transactions/item-write-policy";
import { getString } from "../../../utils/locale";

const EXTRA_WARNING_RE = /^(?:中科院预警|掠夺性期刊预警|新锐预警|CAS Warning|Predatory Reports)[ \t]*[:：][ \t]*(\S[^\r\n]*)$/im;

const retries = new Map<number, IntegrityCheck>();

function retryAction({ id, key, libraryID }: Zotero.Item, check: IntegrityCheck) {
  if (!check.doi || !check.missing.length)
    return undefined;
  return {
    label: getString("integrity-retry" as any),
    callback: async () => {
      const host = resolveAddonHost();
      if (!host?.data?.alive || retries.has(id))
        return;
      const current = Zotero.Items.get(id);
      if (!current || current.key !== key || current.libraryID !== libraryID || isTrashedItem(current) || !current.isEditable()
        || integrityDOI(current.getField("DOI")) !== check.doi) {
        return;
      }
      retries.set(id, check);
      try {
        await host.hooks.onLintInBatch("tool-audit-integrity-risks", [current]);
      }
      finally {
        retries.delete(id);
      }
    },
  };
}

interface AuditBatch {
  attempts?: Map<string, Promise<IntegrityCheck>>;
}

async function auditArticle(doi: string, options: AuditBatch, previous?: IntegrityCheck, signal?: AbortSignal) {
  const key = integrityDOI(doi);
  const batch = options?.attempts;
  if (!batch || !key || previous)
    return checkIntegrityCoverage(doi, signal, previous);
  const result = batch.get(key) || checkIntegrityCoverage(doi, signal);
  batch.set(key, result);
  try {
    return await result;
  }
  catch (error) {
    if (batch.get(key) === result)
      batch.delete(key);
    throw error;
  }
}

export const ToolAuditIntegrityRisks = defineRule<AuditBatch>({
  id: "tool-audit-integrity-risks",
  category: "tool",
  scope: "item",
  prepare: () => ({ attempts: new Map() }),
  async apply({ item, options, signal, report }) {
    const doi = String(item.getField("DOI") || "").trim();
    const check = await auditArticle(doi, options, retries.get(item.id), signal);
    if (signal?.aborted)
      return;

    let casWarning = "";
    try {
      await loadJournalRankingIndex();
      const savedRankings = readJournalRankingIndex(item);
      const extraText = String(item.getField("extra") || "");
      const extraMatch = extraText.match(EXTRA_WARNING_RE);
      casWarning = savedRankings.get("casWarning")
        || savedRankings.get("predatoryReports")
        || savedRankings.get("newSharpWarning")
        || extraMatch?.[1]?.trim()
        || "";
    }
    catch {
      casWarning = "";
    }

    if (signal?.aborted || isTrashedItem(item) || (typeof item.isEditable === "function" && !item.isEditable()))
      return;
    if (String(item.getField("DOI") || "").trim() !== doi) {
      report({ level: "warning", code: "integrity-stale", message: getString("review-stale") });
      return;
    }
    const article = check.assessment;
    if (check.coverage !== "complete" || article.level === "clean") {
      report({
        code: `integrity-${check.coverage}`,
        level: check.coverage === "complete" ? "info" : "warning",
        message: getString((`integrity-${check.coverage}`) as any, {
          args: { sources: check.missing.map(source => source === "openalex" ? "OpenAlex" : "Crossref").join(", ") },
        }),
        action: retryAction(item, check),
      });
    }
    const warning = assessIntegrityRisk({ casWarning });
    if (warning.level === "warning")
      report({ level: "warning", code: "integrity-journal-warning", message: getString("integrity-journal-warning" as any, { args: { warning: casWarning } }) });
    const assessment = article.level === "clean" || article.level === "unchecked" ? warning : article;
    if (assessment.level === "unchecked" || assessment.level === "clean")
      return;

    if (getPref("integrity.audit.writeToExtra" as any, false) === true) {
      const currentExtra = String(item.getField("extra") || "");
      const summary = `${assessment.level.toUpperCase()} — ${assessment.reasons.join("; ")}`;
      const nextExtra = upsertExtraPrefixedLines(currentExtra, [["Integrity Alert", summary]]);
      // A missing provider or journal warning cannot downgrade an unresolved article notice.
      const earlier = currentExtra.match(/^Integrity Alert:\s*(RETRACTED|CONCERN|CORRECTION)\b/im)?.[1].toLowerCase();
      const priorities = ["warning", "correction", "concern", "retracted"];
      if (nextExtra !== currentExtra && (!earlier || priorities.indexOf(assessment.level) >= priorities.indexOf(earlier)))
        item.setField("extra", nextExtra);
    }

    if (getPref("integrity.audit.addRiskTag" as any, false) === true) {
      const tagName = assessment.level === "retracted"
        ? "MetaFlow:Retracted"
        : assessment.level === "concern"
          ? "MetaFlow:Concern"
          : assessment.level === "correction"
            ? "MetaFlow:Correction"
            : "MetaFlow:JournalWarning";
      if (!item.hasTag?.(tagName))
        item.addTag?.(tagName);
      if (warning.level === "warning" && tagName !== "MetaFlow:JournalWarning" && !item.hasTag?.("MetaFlow:JournalWarning"))
        item.addTag?.("MetaFlow:JournalWarning");
    }

    if (assessment.level === "warning")
      return;
    // IMPORTANT: Never emit level="error" for valid diagnostic findings; RuleExecution rolls back item writes on level="error".
    report({
      code: `integrity-${assessment.level}`,
      level: "warning",
      message: getString("integrity-report-alert" as any, {
        args: {
          level: assessment.level.toUpperCase(),
          reasons: assessment.reasons.join(" | "),
        },
      }),
    });
  },
});
