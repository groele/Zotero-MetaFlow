import { convert as quote } from "quote-quote";
import { defineRule } from "../../../services/lint/rule-base";
import { getPref } from "../../../services/preferences/prefs";
import { normalizeCreatorLastName, normalizeCreatorSpacingAndInitials } from "../../../utils/entity-normalizer";
import { getActualField } from "../../../utils/zotero";

/**
 * Normalize hyphen-like characters to hyphen-minus U+002D
 * Includes: HYPHEN (U+2010), NON-BREAKING HYPHEN (U+2011), FIGURE DASH (U+2012),
 * HORIZONTAL BAR (U+2015), FULLWIDTH HYPHEN-MINUS (U+FF0D), MINUS SIGN (U+2212)
 */
export function normalizeHyphens(text: string): string {
  return text
    .replace(/[\u2010\u2011\u2012\u2015\uFF0D]/g, "-")
    // Convert MINUS SIGN (U+2212) only when misused as an intra-word hyphen between letters (e.g. C−D),
    // preserving mathematical negative values (e.g. −196 °C, ΔG = −2.4 eV, 10^−3) and ionic charges (SO4^2−)
    .replace(/(?<=\p{L})\u2212(?=\p{L})/gu, "-");
}

export function convertQuotesToCurly(text: string): string {
  return quote(text);
}

/**
 * Normalize interpunct-like characters to MIDDLE DOT U+00B7
 * Covers common variants: KATAKANA MIDDLE DOT (U+30FB), HALFWIDTH KATAKANA MIDDLE DOT (U+FF65),
 * DOT OPERATOR (U+22C5), BULLET OPERATOR (U+2219), BULLET (U+2022)
 *
 * {@link https://github.com/l0o0/translators_CN/issues/257 | Context}
 */
export function normalizeInterpuncts(text: string): string {
  const interpunctPattern = /[\u30FB\uFF65\u22C5\u2219\u2022]/g;
  return text.replace(interpunctPattern, "\u00B7");
}

/**
 * Remove extra spaces before a colon (e.g. "Moving : Living in Place" → "Moving: Living in Place")
 */
export function normalizeSpacesBeforeColon(text: string): string {
  return text.replace(/ +:/g, ":");
}

/** ================================================================================= */

/**
 * Rule: normalize punctuation in title
 *
 * @see https://github.com/northword/zotero-format-metadata/issues/337
 */
export const CorrectTitlePunctuation = defineRule({
  id: "correct-title-punctuation",
  scope: "field",
  targetItemField: "title",
  includeMappedFields: true,
  fieldMenu: {
    l10nID: "rule-correct-title-punctuation-menu-field",
  },
  apply({ item, debug }) {
    const field = getActualField(item, "title");
    if (!field)
      return;

    const title = item.getField(field, false, true);
    if (!title)
      return;

    let newTitle = normalizeHyphens(title);
    newTitle = normalizeSpacesBeforeColon(newTitle);
    if (getPref("rule.correct-title-punctuation.quotes")) {
      newTitle = convertQuotesToCurly(newTitle);
      debug("Converted quotes to curly");
    }

    if (newTitle !== title) {
      debug("Normalized hyphens");
      item.setField(field, newTitle);
    }
  },
});

/**
 * Rule: normalize punctuation in creators
 *
 * @see https://github.com/northword/zotero-format-metadata/issues/337
 */
export const CorrectCreatorsPunctuation = defineRule({
  id: "correct-creators-punctuation",
  scope: "field",
  targetItemField: "creators",
  apply({ item, debug }) {
    const creators = item.getCreators();
    if (!creators || creators.length === 0)
      return;

    let changed = false;
    for (const creator of creators) {
      if (creator.firstName) {
        let nf = normalizeHyphens(creator.firstName);
        nf = normalizeInterpuncts(nf);
        if (creator.fieldMode === 0)
          nf = normalizeCreatorSpacingAndInitials(nf);
        if (nf !== creator.firstName) {
          creator.firstName = nf;
          changed = true;
        }
      }
      if (creator.lastName) {
        let nl = normalizeHyphens(creator.lastName);
        nl = normalizeInterpuncts(nl);
        nl = normalizeCreatorLastName(nl);
        if (nl !== creator.lastName) {
          creator.lastName = nl;
          changed = true;
        }
      }
    }
    if (changed) {
      debug("Normalized hyphens");
      item.setCreators(creators);
    }
  },
});
