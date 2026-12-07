import { defineRule } from "../../../services/lint/rule-base";
import { normalizePlaceName } from "../../../utils/entity-normalizer";

export const CorrectPlaceName = defineRule({
  id: "correct-place-name",
  scope: "field",
  targetItemField: "place",
  fieldMenu: {
    l10nID: "rule-correct-place-name-menu-field",
  },
  apply({ item, debug }) {
    const place = item.getField("place", false, true) as string;
    if (!place)
      return;
    const normalized = normalizePlaceName(place);
    if (normalized && normalized !== place) {
      debug(`Normalized place: ${place} -> ${normalized}`);
      item.setField("place", normalized);
    }
  },
});
