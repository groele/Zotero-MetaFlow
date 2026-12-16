import type { ComplianceStyleProfileId } from "../../../services/preferences/style-profiles";
import { defineRule } from "../../../services/lint/rule-base";
import {
  evaluateSubmissionCompliance,
  getActiveStyleProfile,
} from "../../../services/preferences/style-profiles";
import { getString } from "../../../utils/locale";

const CHECKED_FIELDS = [
  "title",
  "publicationTitle",
  "proceedingsTitle",
  "journalAbbreviation",
  "date",
  "volume",
  "issue",
  "pages",
  "DOI",
  "publisher",
  "place",
  "university",
] as const;

export const ToolCheckSubmissionCompliance = defineRule({
  id: "tool-check-submission-compliance",
  category: "tool",
  scope: "item",
  prepare() {
    return { profileId: getActiveStyleProfile() };
  },
  apply({ item, options, report }) {
    const { profileId } = options as { profileId: ComplianceStyleProfileId };
    const fields: Record<string, string> = {};
    for (const field of CHECKED_FIELDS) {
      try {
        fields[field] = String(item.getField(field as any) || "").trim();
      }
      catch {
        fields[field] = "";
      }
    }
    const missing = evaluateSubmissionCompliance({
      itemType: item.itemType,
      creatorsCount: item.getCreators?.()?.length ?? 0,
      fields,
    }, profileId);

    if (missing.length > 0) {
      report({
        level: "warning",
        message: getString("compliance-report-missing" as any, {
          args: { profile: profileId, fields: missing.join(", ") },
        }),
      });
    }
  },
});
