import type { Rule } from "../../services/lint/rule-base";
import { Rules } from "../../rule-catalog";
import { getPref } from "../../services/preferences/prefs";
import { subsystemAllowsRule } from "../../services/preferences/subsystems";

const ONLINE_ENRICHMENT_PREFS: ReadonlyArray<{ pref: string; ruleId: ID }> = [
  { pref: "workflow.disambiguateCreatorsOnUpdate", ruleId: "tool-disambiguate-creators" },
  { pref: "workflow.auditIntegrityOnUpdate", ruleId: "tool-audit-integrity-risks" },
  { pref: "workflow.enrichOAGrantsOnUpdate", ruleId: "tool-enrich-oa-grants" },
  { pref: "workflow.replacePublishedPdfOnUpdate", ruleId: "tool-replace-published-pdf" },
  { pref: "workflow.downloadSupplementaryOnUpdate", ruleId: "tool-download-supplementary" },
  { pref: "workflow.extractTimelineOnUpdate", ruleId: "tool-extract-publication-timeline" },
];

export function hasEnabledOnlineEnrichmentExtras(): boolean {
  return ONLINE_ENRICHMENT_PREFS.some(entry => getPref(entry.pref as any, false) === true && subsystemAllowsRule(entry.ruleId));
}

export function getEnabledOnlineEnrichmentRules(): Rule<any>[] {
  const rules: Rule<any>[] = [];
  for (const entry of ONLINE_ENRICHMENT_PREFS) {
    if (getPref(entry.pref as any, false) !== true || !subsystemAllowsRule(entry.ruleId))
      continue;
    const rule = Rules.getByID(entry.ruleId);
    if (rule)
      rules.push(rule);
  }
  return rules;
}
