import { defineRule } from "../../../services/lint/rule-base";
import { isPlaceholderCreator } from "../../../services/metadata/tool-update-metadata/policy";
import { getString } from "../../../utils/locale";
import { isIncompleteTwoFieldCreator } from "../../../workflows/execution/item-health";

export const RequireCreators = defineRule({
  id: "require-creators",
  scope: "field",
  targetItemField: "creators",
  apply({ item, report }) {
    const creators = item.getCreators();
    if (!creators.length) {
      report({
        level: "warning",
        code: "missing-creators",
        field: "creators",
        message: getString("rule-require-creators-missing"),
      });
      return;
    }
    if (creators.some(c => isPlaceholderCreator(c) || isIncompleteTwoFieldCreator(c))) {
      const placeholders = creators.every(isPlaceholderCreator);
      report({
        level: "warning",
        code: placeholders ? "placeholder-creators" : "incomplete-creators",
        field: "creators",
        message: getString(placeholders ? "diag-placeholder-creators" : "diag-incomplete-creators"),
      });
    }
  },
});
