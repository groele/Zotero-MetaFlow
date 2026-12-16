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
        level: "error",
        message: getString("rule-require-creators-missing"),
      });
      return;
    }
    if (creators.some(c => isPlaceholderCreator(c) || isIncompleteTwoFieldCreator(c))) {
      report({
        level: "warning",
        message: getString("diag-incomplete-creators"),
      });
    }
  },
});
