import type { Arrayable } from "../../utils/types";
import { REVIEW_COMMANDS } from "../../kernel/domain-ports";
import { resolveAddonHost } from "../../kernel/host-globals";
import { Rules } from "../../rule-catalog";
import { getJournalInsights } from "../../services/journals/journal-insights";
import { canRunJournalRule, hasEnabledJournalMetrics } from "../../services/journals/journal-permissions";
import { ToolUpdateEasyScholar } from "../../services/metadata/easyscholar-rule";
import { runMetadataReview } from "../../services/metadata/review-rules";
import { getPref } from "../../services/preferences/prefs";
import { subsystemAllowsRule } from "../../services/preferences/subsystems";
import { isWritableItem } from "../../services/transactions/item-write-policy";
import { toArray } from "../../utils/general";
import { redrawItemValues } from "../../utils/item-value-refresh";
import { selectedCollections } from "../../utils/selection";
import { REMOTE_STANDARD_RULES } from "../planning/workflow-policy";
import { appendLocalDiagnostics, runCoreWorkflow } from "./core-workflow";

export async function onLintInBatch(
  ruleIDs: Arrayable<ID | "standard">,
  items: Zotero.Item[] | "item" | "collection" | string,
  context: { automatic?: boolean; review?: boolean; core?: boolean } = {},
) {
  if (typeof items === "string") {
    switch (items) {
      case "item":
        items = Zotero.getActiveZoteroPane()?.getSelectedItems() ?? [];
        break;
      case "collection":
        items = selectedCollections(Zotero.getActiveZoteroPane()).flatMap(collection => collection.getChildItems());
        break;
      default:
        items = Zotero.getActiveZoteroPane()?.getSelectedItems() ?? [];
        break;
    }
  }

  const requested = [...toArray(ruleIDs)].filter(subsystemAllowsRule);
  const acceptsAttachments = requested.some(id => id !== "standard" && Rules.getByID(id)?.scope === "attachment");
  items = items.filter(
    (item): item is Zotero.Item =>
      Boolean(item)
      && (item.isRegularItem() || (acceptsAttachments && Boolean(item.isAttachment?.())))
      && isWritableItem(item),
  );
  items = [...new Map(items.map(item => [item.id || item, item])).values()];
  if (!context.automatic && ((context.core && requested.includes("standard")) || ((context.core || context.review) && requested.includes("tool-update-metadata"))))
    return runCoreWorkflow(requested.includes("standard") ? "check" : "update", items);
  const reviewPort = resolveAddonHost()?.kernel?.ports?.get?.("review-duplicates");
  for (const command of REVIEW_COMMANDS) {
    if (requested.includes(command as ID)) {
      if (reviewPort?.runReview)
        await reviewPort.runReview(command, items);
      else if (command !== "tool-review-duplicates")
        await runMetadataReview(command, items);
    }
  }
  ruleIDs = requested.filter(id => !REVIEW_COMMANDS.includes(id as typeof REVIEW_COMMANDS[number]));

  const requestedIDs = [...toArray(ruleIDs)].filter(canRunJournalRule);
  if (requestedIDs.includes("tool-update-easyscholar")) {
    if (getPref("easyscholar.updateAbbreviation", true))
      requestedIDs.push("require-journal-abbr", "correct-conference-abbr");
  }
  const requestedRules = requestedIDs.map(id =>
    id === "standard"
      ? Rules.getEnabledStandard().filter(rule => !REMOTE_STANDARD_RULES.has(rule.id)
        && !(context.automatic && rule.id === "no-item-duplication" && getPref("duplicates.defaultAction" as any, "cancel") !== "cancel"))
      : Rules.getByID(id)!,
  ).flat();
  const rules = [...new Map(requestedRules.filter(rule => rule && subsystemAllowsRule(rule.id)).map(rule => [rule.id, rule])).values()];
  if (requestedIDs.includes("standard") && !requestedIDs.includes("require-doi") && getPref("rule.require-doi")) {
    appendLocalDiagnostics(rules);
  }

  if (rules.length === 0 || items.length === 0)
    return;

  const updateJournal = hasEnabledJournalMetrics() && !context.automatic && getPref("metadata.updateJournalInfo" as any, true)
    && requestedIDs.includes("tool-update-metadata");
  if (updateJournal) {
    const mode = getPref("rule.tool-update-metadata.option.mode") === "all" ? "all" as const : "blank" as const;
    const rule = { ...ToolUpdateEasyScholar, prepare: () => ({ mode }) };
    const index = rules.findIndex(rule => rule.id === "tool-update-easyscholar");
    if (index >= 0)
      rules[index] = rule;
    else
      rules.push(rule);
  }

  const journalUpdate = rules.some(rule => rule.id === "tool-update-easyscholar");
  const tasks = { items, rules, silent: context.automatic || (journalUpdate && !requestedIDs.includes("standard")) };
  const result = await addon.runner.add(tasks);
  if (updateJournal && !result?.cancelled && addon.data.alive) {
    const journals = items.filter(item => item.itemType === "journalArticle");
    const concurrency = 4;
    const seen = new Set<string>();
    const uniqueJournals = journals.filter((item) => {
      const key = String(item.getField("ISSN") || item.getField("publicationTitle") || item.id).trim().toLowerCase();
      if (seen.has(key))
        return false;
      seen.add(key);
      return true;
    });
    for (let i = 0; i < uniqueJournals.length; i += concurrency) {
      await Promise.allSettled(uniqueJournals.slice(i, i + concurrency).map(item => getJournalInsights(item, { queryAPI: true })));
    }
    await redrawItemValues(items.map(item => item.id));
  }
  const journalPort = resolveAddonHost()?.kernel?.ports?.get?.("journal-insights");
  if (rules.some(rule => ["tool-query-esi", "tool-query-nature-index"].includes(rule.id))) {
    await redrawItemValues(items.map(item => item.id));
    await journalPort?.refreshPane(items.map(item => item.id));
  }
  if (journalUpdate) {
    journalPort?.setUpdateResult(items.map(item => item.id), result);
    await journalPort?.refreshPane(items.map(item => item.id));
  }
  return result;
}
