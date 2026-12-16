import { defineRule } from "../../../services/lint/rule-base";
import { correctCreatorPinyin } from "../../../utils/creator-pinyin";

export { correctCreatorPinyin, splitPinyin } from "../../../utils/creator-pinyin";
export const CorrectCreatorsPinyin = defineRule({
  id: "correct-creators-pinyin",
  scope: "field",
  targetItemField: "creators",

  apply({ item }) {
    const creators = item.getCreators();
    let changed = false;
    const newCreators = creators.map((c) => {
      const updated = correctCreatorPinyin({ ...c });
      if (updated.firstName !== c.firstName || updated.lastName !== c.lastName) {
        changed = true;
      }
      return updated;
    });
    if (changed) {
      item.setCreators(newCreators);
    }
  },
});
