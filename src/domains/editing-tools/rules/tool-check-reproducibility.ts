import { defineRule } from "../../../services/lint/rule-base";
import { checkReproducibilityStatus, prefetchReproducibilityStatuses } from "../../../services/metadata/reproducibility-check";
import { getPref } from "../../../services/preferences/prefs";
import { getString } from "../../../utils/locale";

export const ToolCheckReproducibility = defineRule({
  id: "tool-check-reproducibility",
  category: "tool",
  scope: "item",
  cooldown: 0,
  timeout: 15_000,
  async prepare({ items, signal }) {
    const dois = items
      .map(item => String(item.getField("DOI", false, true) || "").trim())
      .filter(Boolean);
    if (dois.length)
      await prefetchReproducibilityStatuses(dois, signal);
    return {};
  },
  async apply({ item, report, signal }) {
    const doi = String(item.getField("DOI", false, true) || "").trim();
    if (!doi)
      return;

    const result = await checkReproducibilityStatus(doi, signal);
    if (!result)
      return;

    const statusLabel = getString(`reproducibility-status-${result.status}` as any);
    report({
      level: result.status === "failed-to-replicate" ? "warning" : "info",
      field: "DOI",
      code: `flora-${result.status}`,
      message: getString("rule-tool-check-reproducibility-report", {
        args: { status: statusLabel, count: result.replicationCount },
      }),
      action: result.summaryUrl
        ? {
            label: getString("reproducibility-view-flora"),
            callback: () => Zotero.launchURL(result.summaryUrl!),
          }
        : undefined,
    });

    if (getPref("rule.tool-check-reproducibility.tag", false)) {
      const tag = `FLoRA:${result.status}`;
      if (!item.hasTag(tag))
        item.addTag(tag);
    }
  },
});
