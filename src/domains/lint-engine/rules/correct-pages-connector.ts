import { defineRule } from "../../../services/lint/rule-base";

export const CorrectPagesConnector = defineRule({
  id: "correct-pages-connector",
  scope: "field",
  targetItemTypes: ["journalArticle", "conferencePaper", "bookSection"],
  targetItemField: "pages",
  apply({ item }) {
    const pages = item.getField("pages");
    if (!pages)
      return;
    const newPages = normalizePages(pages);
    if (newPages !== pages) {
      item.setField("pages", newPages);
    }
  },

});

export function normalizePages(pages: string): string {
  return pages
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\uFF0D\u2212~]/g, "-")
    .replace(/\s*-\s*/g, "-")
    // Replace '+' only when connecting two page tokens (e.g. "12+15" -> "12, 15"), preserving "15+" (15ff)
    .replace(/\s*\+\s*(?=[A-Z0-9])/gi, ", ");
}
