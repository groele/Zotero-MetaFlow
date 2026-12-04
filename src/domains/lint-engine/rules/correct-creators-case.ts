import { defineRule } from "../../../services/lint/rule-base";
import { formatGivenNameInitials } from "../../../services/metadata/tool-update-metadata/policy";
import { getPref } from "../../../utils/prefs";
import { isFullLowerCase, isFullUpperCase } from "../../../utils/str";

export const CorrectCreatorsCase = defineRule({
  id: "correct-creators-case",
  scope: "field",
  targetItemField: "creators",
  apply({ item }) {
    const creators = item.getCreators();
    const useInitials = getPref("metadata.creators.nameStyle", "full") === "initials";

    let changed = false;
    for (const creator of creators) {
      if (creator.fieldMode === 0) {
        if (creator.firstName) {
          const trimmed = creator.firstName.trim();
          let newFirst
            = (isFullUpperCase(trimmed) || isFullLowerCase(trimmed))
              ? Zotero.Utilities.capitalizeName(trimmed)
              : creator.firstName;
          if (useInitials)
            newFirst = formatGivenNameInitials(newFirst);
          if (newFirst !== creator.firstName) {
            creator.firstName = newFirst;
            changed = true;
          }
        }
        if (creator.lastName) {
          const trimmed = creator.lastName.trim();
          const newLast
            = (isFullUpperCase(trimmed) || isFullLowerCase(trimmed))
              ? Zotero.Utilities.capitalizeName(trimmed)
              : creator.lastName;
          if (newLast !== creator.lastName) {
            creator.lastName = newLast;
            changed = true;
          }
        }
      }
      else if (creator.lastName) {
        // For single-field institutional creators, preserve both ALL-CAPS acronyms (NASA, IEEE)
        // and camelCase / stylized brands (OpenAI, DeepMind, bioRxiv, GitHub); only capitalize all-lowercase names.
        const trimmed = creator.lastName.trim();
        const newLast = isFullLowerCase(trimmed)
          ? Zotero.Utilities.capitalizeName(trimmed)
          : creator.lastName;
        if (newLast !== creator.lastName) {
          creator.lastName = newLast;
          changed = true;
        }
      }
    }
    if (changed) {
      item.setCreators(creators);
    }
  },
});
