import { defineRule } from "../../../services/lint/rule-base";

/**
 * Store the main title (before the colon) in the Short Title field
 *
 * @see https://www.zotero.org/support/kb/sentence_casing#sentence_case_and_subtitles
 */
export const RequireShortTitle = defineRule({
  id: "require-short-title",
  scope: "field",
  targetItemField: "shortTitle",
  apply: ({ item, debug }) => {
    const title = item.getField("title");
    if (!title) {
      return;
    }

    if (!title.includes(": ")) {
      debug("No colon found in title, may no need to store the main title in shortTitle field.");
      return;
    }

    // Since the plugin cannot handle titles containing
    // multiple colons and dashes accurately, skip items
    // that already include a shortTitle.
    const shortTitle = item.getField("shortTitle");
    if (shortTitle) {
      debug("shortTitle already contains a value, preserve it.");
      return;
    }

    const newshortTitle = getShortTitle(title);
    if (newshortTitle && newshortTitle !== title)
      item.setField("shortTitle", newshortTitle);
  },
});

export function getShortTitle(title: string) {
  const openTags: string[] = [];
  let inTag = false;
  let tagBuf = "";
  for (let i = 0; i < title.length; i++) {
    const ch = title[i];
    if (ch === "<") {
      inTag = true;
      tagBuf = "<";
      continue;
    }
    if (inTag) {
      tagBuf += ch;
      if (ch === ">") {
        inTag = false;
        const closeMatch = tagBuf.match(/^<\/\s*([a-z0-9-]+)\s*>$/i);
        const openMatch = !closeMatch && !tagBuf.endsWith("/>") ? tagBuf.match(/^<\s*([a-z0-9-]+)(?:\s[^>]*)?>$/i) : null;
        if (closeMatch) {
          const idx = openTags.lastIndexOf(closeMatch[1].toLowerCase());
          if (idx !== -1)
            openTags.splice(idx, 1);
        }
        else if (openMatch) {
          openTags.push(openMatch[1].toLowerCase());
        }
      }
      continue;
    }
    if (ch === ":" && title[i + 1] === " ") {
      const prefix = title.slice(0, i);
      if (!prefix.replace(/<[^>]+>/g, "").trim())
        continue;
      const closingSuffix = [...openTags].reverse().map(tag => `</${tag}>`).join("");
      return prefix + closingSuffix;
    }
  }
  return title.split(": ")[0];
}
