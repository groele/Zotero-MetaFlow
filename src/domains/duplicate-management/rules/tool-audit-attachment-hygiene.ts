import { auditAttachments } from "../../../services/duplicates/attachment-audit";
import { defineRule } from "../../../services/lint/rule-base";

export const ToolAuditAttachmentHygiene = defineRule({
  id: "tool-audit-attachment-hygiene",
  category: "tool",
  scope: "item",
  async apply({ item, signal, report }) {
    report(await auditAttachments(item, signal));
  },
});
