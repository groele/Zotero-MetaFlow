import { defineRule } from "../../../services/lint/rule-base";
import { formatGivenNameInitials } from "../../../services/metadata/tool-update-metadata/policy";
import { getPref } from "../../../utils/prefs";

/** Normalizes Latin given names to initials during local check & repair when the user selects initials style. */
export const CorrectCreatorsNameStyle = defineRule({
  id: "correct-creators-name-style",
  scope: "field",
  targetItemField: "creators",
  apply({ item }) {
    if (getPref("metadata.creators.nameStyle", "full") !== "initials")
      return;
    const creators = item.getCreators();
    let changed = false;
    for (const creator of creators) {
      if (creator.fieldMode === 0 && creator.firstName) {
        const nextFirst = formatGivenNameInitials(creator.firstName);
        if (nextFirst !== creator.firstName) {
          creator.firstName = nextFirst;
          changed = true;
        }
      }
    }
    if (changed)
      item.setCreators(creators);
  },
});
