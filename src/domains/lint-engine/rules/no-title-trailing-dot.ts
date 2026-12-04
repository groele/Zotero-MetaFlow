import { defineRule } from "../../../services/lint/rule-base";

/**
 * Replaces dot in title end
 * @see https://github.com/northword/zotero-format-metadata/issues/213
 */
export const NoTitleTrailingDot = defineRule({
  id: "no-title-trailing-dot",
  scope: "field",
  targetItemField: "title",
  async apply({ item }) {
    const title = item.getField("title", false, true);
    if (!title)
      return;
    const newTitle = removeTrailingDot(title);
    if (newTitle !== title)
      item.setField("title", newTitle);
  },
});

const TRAILING_ABBR_RE = /(?:\b(?:sp|spp|subsp|ssp|var|cf|aff|gen|nov|comb|stat|ined|et\s+al|etc|ca|vs|viz|ibid|inc|ltd|corp|co|jr|sr|st|mt|dept|univ|no|vol|pp|ed|eds|rev|fig|figs|eq|eqs|ch|sec|art)|(?:\b[A-Z]\.)+[A-Z])\.$/i;

export function removeTrailingDot(input: string): string {
  if (!input || /\.{2,}$/.test(input) || input.endsWith("…") || TRAILING_ABBR_RE.test(input))
    return input;
  return input.replace(/\.$/, "");
}
