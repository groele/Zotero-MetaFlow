import { loadJournalRankingIndex, readJournalRankingIndex } from "../../../services/journals/journal-ranking-index";
import { defineRule } from "../../../services/lint/rule-base";
import {
  assessIntegrityRisk,
  fetchCrossrefWorkByDOI,
  fetchOpenAlexMetadataByDOI,
  upsertExtraPrefixedLines,
} from "../../../services/metadata/open-access-grants";
import { getPref } from "../../../services/preferences/prefs";
import { getString } from "../../../utils/locale";

const EXTRA_WARNING_RE = /^(?:中科院预警|掠夺性期刊预警|新锐预警|CAS Warning|Predatory Reports)[ \t]*[:：][ \t]*(\S[^\r\n]*)$/im;

export const ToolAuditIntegrityRisks = defineRule({
  id: "tool-audit-integrity-risks",
  category: "tool",
  scope: "item",
  async apply({ item, signal, report }) {
    const doi = String(item.getField("DOI") || "").trim();
    const [openAlex, crossref] = doi
      ? await Promise.all([
          fetchOpenAlexMetadataByDOI(doi, signal),
          fetchCrossrefWorkByDOI(doi, signal),
        ])
      : [null, null];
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

    const assessment = assessIntegrityRisk({ openAlex, crossref, casWarning });
    if (assessment.level === "clean")
      return;

    if (getPref("integrity.audit.writeToExtra" as any, false) === true) {
      const currentExtra = String(item.getField("extra") || "");
      const summary = `${assessment.level.toUpperCase()} — ${assessment.reasons.join("; ")}`;
      const nextExtra = upsertExtraPrefixedLines(currentExtra, [["Integrity Alert", summary]]);
      if (nextExtra !== currentExtra)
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
    }

    // IMPORTANT: Never emit level="error" for valid diagnostic findings; RuleExecution rolls back item writes on level="error".
    report({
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
