import type {
  CjkCreatorFormat,
  CreatorStorageFormatOptions,
  PinyinCreatorFormat,
  WesternCreatorFormat,
} from "../../../services/metadata/creator-name-formatter";
import { defineRule } from "../../../services/lint/rule-base";
import {
  formatCreatorStorage,
  isCjkCreatorFormat,
  isPinyinCreatorFormat,
  isWesternCreatorFormat,
} from "../../../services/metadata/creator-name-formatter";
import { getPref } from "../../../services/preferences/prefs";

function resolveStorageOptions(): CreatorStorageFormatOptions {
  const rawW = getPref("creators.format.western" as any, "preserve");
  const rawP = getPref("creators.format.pinyin" as any, "preserve");
  const rawC = getPref("creators.format.cjk" as any, "preserve");
  const western: WesternCreatorFormat = isWesternCreatorFormat(rawW) ? rawW : "preserve";
  const pinyin: PinyinCreatorFormat = isPinyinCreatorFormat(rawP) ? rawP : "preserve";
  const cjk: CjkCreatorFormat = isCjkCreatorFormat(rawC) ? rawC : "preserve";
  return { western, pinyin, cjk };
}

/** Normalizes creator storage formats across Western, Chinese Pinyin, and CJK ideograph dimensions. */
export const CorrectCreatorsNameStyle = defineRule({
  id: "correct-creators-name-style",
  scope: "field",
  targetItemField: "creators",
  apply({ item, report }) {
    const options = resolveStorageOptions();
    if (options.western === "preserve" && options.pinyin === "preserve" && options.cjk === "preserve")
      return;

    const creators = (item.getCreators?.() || []) as _ZoteroTypes.Item.Creator[];
    if (!creators.length)
      return;

    let changed = false;
    const next = creators.map((creator) => {
      const formatted = formatCreatorStorage(creator, options);
      const isDiff = (formatted.firstName || "") !== (creator.firstName || "")
        || (formatted.lastName || "") !== (creator.lastName || "")
        || (formatted.fieldMode ?? 0) !== (creator.fieldMode ?? 0);
      if (isDiff) {
        changed = true;
        return {
          ...creator,
          firstName: formatted.firstName || "",
          lastName: formatted.lastName || "",
          fieldMode: ((formatted.fieldMode ?? creator.fieldMode ?? 0) === 1 ? 1 : 0) as 0 | 1,
        };
      }
      return creator;
    });

    if (changed) {
      item.setCreators(next);
      report({
        level: "info",
        message: `Normalized creator storage format (western: ${options.western}, pinyin: ${options.pinyin}, cjk: ${options.cjk})`,
      });
    }
  },
});
