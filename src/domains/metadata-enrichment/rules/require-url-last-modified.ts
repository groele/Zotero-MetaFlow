import { defineRule } from "../../../services/lint/rule-base";
import { fetchUrlLastModifiedDate } from "../../../services/metadata/url-last-modified";
import { watchItemFields } from "../../../services/transactions/field-conflicts";

export const RequireUrlLastModifiedDate = defineRule({
  id: "require-url-last-modified",
  scope: "field",
  targetItemTypes: ["webpage", "blogPost"],
  targetItemField: "date",
  cooldown: 500,
  timeout: 10_000,
  fieldMenu: {
    l10nID: "rule-require-url-last-modified-menu-field",
  },
  async apply({ item, debug, report, signal }) {
    const existingDate = String(item.getField("date", false, true) || "").trim();
    if (existingDate)
      return;

    const url = String(item.getField("url", false, true) || "").trim();
    if (!url)
      return;

    const unchanged = watchItemFields(item, ["date", "url"], report);
    const lastModified = await fetchUrlLastModifiedDate(url, signal);
    if (!unchanged() || !lastModified)
      return;

    debug(`Filled missing date from HTTP Last-Modified: ${lastModified}`);
    item.setField("date", lastModified);
  },
});
