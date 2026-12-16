import type { TagCaseMode, TagGovernanceOptions } from "../../../services/metadata/tag-governance";
import { defineRule } from "../../../services/lint/rule-base";
import { isTagCaseMode, normalizeItemTags } from "../../../services/metadata/tag-governance";
import { getPref } from "../../../services/preferences/prefs";
import { getString } from "../../../utils/locale";

export const ToolNormalizeTags = defineRule({
  id: "tool-normalize-tags",
  category: "tool",
  scope: "tag",
  prepare() {
    const rawCase = getPref("tags.governance.caseMode" as any, "title-case");
    const caseMode: TagCaseMode = isTagCaseMode(rawCase) ? rawCase : "title-case";
    return {
      caseMode,
      removeAutoNoise: getPref("tags.governance.removeAutoNoise" as any, true) !== false,
      useBuiltinSynonyms: getPref("tags.governance.useBuiltinSynonyms" as any, true) !== false,
      customSynonymsText: String(getPref("tags.governance.customSynonyms" as any, "") || ""),
    } satisfies TagGovernanceOptions;
  },
  apply({ item, options, report }) {
    const opts = options as TagGovernanceOptions;
    const current = (item.getTags?.() || []) as Array<{ tag: string; type?: number }>;
    if (!current.length)
      return;

    const result = normalizeItemTags(current, opts);
    if (!result.changed)
      return;

    item.setTags(result.tags.map(entry => ({ tag: entry.tag, type: entry.type ?? 0 })));
    report({
      level: "info",
      message: getString("tag-governance-report" as any, {
        args: {
          removed: result.removedCount,
          merged: result.mergedCount,
          normalized: result.normalizedCount,
        },
      }),
    });
  },
});
