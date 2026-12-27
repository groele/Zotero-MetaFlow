import { defineRule } from "../../../services/lint/rule-base";
import { getString } from "../../../utils/locale";

export const RequireTitle = defineRule({
  id: "require-title",
  scope: "field",
  targetItemField: "title",

  apply({ item, report }) {
    const title = String(item.getField("title") || "").trim();
    if (!title) {
      report({
        level: "warning",
        code: "missing-title",
        field: "title",
        message: getString("rule-require-title-report-message"),
      });
    }
  },
});
