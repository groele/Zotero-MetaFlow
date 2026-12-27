import type { SubmissionIssue } from "../../../services/metadata/submission-audit";
import { defineRule } from "../../../services/lint/rule-base";
import { auditSubmission } from "../../../services/metadata/submission-audit";
import { getActiveStyleProfile } from "../../../services/preferences/style-profiles";

export const ToolCheckSubmissionCompliance = defineRule<Map<number, SubmissionIssue[]>>({
  id: "tool-check-submission-compliance",
  category: "tool",
  scope: "item",
  async prepare({ items, signal }) {
    const results = new Map<number, SubmissionIssue[]>();
    for (const issue of await auditSubmission(items, getActiveStyleProfile(), signal)) {
      const row = results.get(issue.item.id) ?? [];
      row.push(issue);
      results.set(issue.item.id, row);
    }
    return results;
  },
  apply({ item, options, report }) {
    for (const issue of options.get(item.id) ?? [])
      report({ level: issue.level === "waiting" ? "info" : "warning", code: `submission-${issue.level}`, message: issue.message });
  },
});
