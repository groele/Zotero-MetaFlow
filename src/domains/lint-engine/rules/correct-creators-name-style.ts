import { defineRule } from "../../../services/lint/rule-base";

/** Preserves complete author names without abbreviating given names to initials. */
export const CorrectCreatorsNameStyle = defineRule({
  id: "correct-creators-name-style",
  scope: "field",
  targetItemField: "creators",
  apply() {
    // Author names must remain complete without abbreviation or omission.
  },
});
