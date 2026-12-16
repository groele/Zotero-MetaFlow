import { journalTitleKey } from "../../../services/journals/journal-abbreviation";
import { defineRule } from "../../../services/lint/rule-base";
import { watchItemFields } from "../../../services/transactions/field-conflicts";
import { DataLoader } from "../../../utils/data-loader";
import { functionWords, isFullUpperCase } from "../../../utils/str";
import { SpecialWords } from "./correct-publication-title-case-data";

const SPECIAL_WORDS_MAP = new Map(SpecialWords.map(w => [w.toLowerCase(), w]));
const FUNCTION_WORDS_SET = new Set(functionWords);

export const CorrectPublicationTitleCase = defineRule({
  id: "correct-publication-title-case",
  scope: "field",

  targetItemTypes: ["journalArticle"],
  targetItemField: "publicationTitle",
  fieldMenu: {
    l10nID: "rule-correct-publication-title-case-menu-field",
  },
  async apply({ item, debug, report }) {
    const publicationTitle = item.getField("publicationTitle", false, true) as string;
    if (!publicationTitle)
      return;
    const unchanged = watchItemFields(item, ["publicationTitle"], report);

    // Reuse pre-built derived journal maps instead of pinning the multi-MB raw JSON dictionary
    const maps = await DataLoader.getJournalAbbrMaps();
    if (!unchanged())
      return;
    if (maps.exactAbbrMap?.has(journalTitleKey(publicationTitle))) {
      debug(`Skip capitalize for ${publicationTitle}, it's a standard name in build-in data`);
      return;
    }

    // Else, try to capitalize it
    const newPublicationTitle = capitalizePublicationTitle(publicationTitle);
    if (newPublicationTitle !== publicationTitle) {
      debug(`Capitalize ${publicationTitle} -> ${newPublicationTitle}`);
      item.setField("publicationTitle", newPublicationTitle);
    }
  },
});

function capitalizeJournalToken(token: string, isFirstWord: boolean, isFullStringUpperCase: boolean): string {
  const upperCaseVariant = token.toUpperCase();
  const lowerCaseVariant = token.toLowerCase();
  const capitalizeVariant = token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();

  if (FUNCTION_WORDS_SET.has(lowerCaseVariant))
    return isFirstWord ? capitalizeVariant : lowerCaseVariant;

  const specialWord = SPECIAL_WORDS_MAP.get(lowerCaseVariant);
  if (specialWord !== undefined)
    return specialWord;

  if (isFullStringUpperCase)
    return capitalizeVariant;

  if (token === upperCaseVariant)
    return token;

  if (token !== upperCaseVariant && token !== lowerCaseVariant && token !== capitalizeVariant)
    return token;

  return capitalizeVariant;
}

export function capitalizePublicationTitle(publicationTitle: string) {
  const isFullStringUpperCase = isFullUpperCase(publicationTitle);

  return publicationTitle.split(/(\s+)/).map((word, index) => {
    if (/^\s+$/.test(word))
      return word;
    // Handle punctuation-wrapped or slash/hyphen-joined journal tokens such as "IEEE/CAA" or "(CAD)"
    return word.replace(/[A-Z0-9]+/gi, (subToken, offset) => {
      const isFirst = index === 0 && offset === 0;
      return capitalizeJournalToken(subToken, isFirst, isFullStringUpperCase);
    });
  }).join("");
}
