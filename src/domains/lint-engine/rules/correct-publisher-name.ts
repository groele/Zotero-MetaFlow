import { defineRule } from "../../../services/lint/rule-base";
import { normalizePublisherName } from "../../../utils/entity-normalizer";

export const CorrectPublisherName = defineRule({
  id: "correct-publisher-name",
  scope: "field",
  targetItemField: "publisher",
  fieldMenu: {
    l10nID: "rule-correct-publisher-name-menu-field",
  },
  apply({ item, debug }) {
    const publisher = item.getField("publisher", false, true) as string;
    if (!publisher)
      return;
    const normalized = normalizePublisherName(publisher);
    if (normalized && normalized !== publisher) {
      debug(`Normalized publisher: ${publisher} -> ${normalized}`);
      item.setField("publisher", normalized);
    }
  },
});
