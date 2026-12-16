import { validateISO2 } from "tinyld";
import { defineRule } from "../../../services/lint/rule-base";
import { getPref } from "../../../services/preferences/prefs";
import { getTextLanguage, normalizeLanguageTag } from "../../../utils/str";

export const RequireLanguage = defineRule({
  id: "require-language",
  scope: "field",

  // computerProgram do not have field language
  // https://github.com/northword/zotero-format-metadata/issues/185
  // https://www.zotero.org/support/kb/item_types_and_fields#fields_for_software
  ignoreItemTypes: ["computerProgram"],
  targetItemField: "language",
  fieldMenu: {
    l10nID: "rule-require-language-menu-field",
  },
  async apply({ item, debug }) {
    // Check if language field already has a valid ISO 639-1 / BCP-47 code or recognizable language name
    const existingLanguage = (item.getField("language") as string || "").trim();
    if (existingLanguage && getPref("rule.require-language.verify-before")) {
      const canonical = normalizeLanguageTag(existingLanguage);
      if (canonical) {
        const primaryIso2 = canonical.split("-")[0].toLowerCase();
        if (validateISO2(primaryIso2)) {
          if (canonical !== existingLanguage && !/^[a-z]{2}(?:-[A-Za-z0-9]{2,8})*$/.test(existingLanguage)) {
            item.setField("language", canonical);
          }
          debug(`The item has been skipped/normalized due to valid language code: ${canonical}`);
          return;
        }
      }
    }

    const title = item.getField("title") as string;
    if (!title)
      return;
    const language = getTextLanguage(title);
    if (language && language !== existingLanguage) {
      item.setField("language", language);
    }
  },
});
