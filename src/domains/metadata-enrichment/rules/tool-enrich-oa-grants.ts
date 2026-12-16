import { defineRule } from "../../../services/lint/rule-base";
import {
  extractOpenAccessAndGrants,
  fetchOpenAlexMetadataByDOI,
  upsertExtraPrefixedLines,
} from "../../../services/metadata/open-access-grants";
import { getPref } from "../../../services/preferences/prefs";
import { getString } from "../../../utils/locale";

export const ToolEnrichOAGrants = defineRule({
  id: "tool-enrich-oa-grants",
  category: "tool",
  scope: "item",
  async apply({ item, signal, report }) {
    const doi = String(item.getField("DOI") || "").trim();
    if (!doi)
      return;

    const work = await fetchOpenAlexMetadataByDOI(doi, signal);
    if (signal?.aborted || !work)
      return;

    const info = extractOpenAccessAndGrants(work);
    if (!info)
      return;

    const updates: Array<readonly [string, string]> = [];
    if (getPref("metadata.oa.writeStatus" as any, true) !== false) {
      updates.push(["OA Status", info.oaStatus]);
      if (info.isOA && info.oaUrl)
        updates.push(["OA URL", info.oaUrl]);
    }
    if (getPref("metadata.grants.writeFunding" as any, true) !== false && info.grants.length)
      updates.push(["Funding", info.grants.join("; ")]);

    if (!updates.length)
      return;

    const currentExtra = String(item.getField("extra") || "");
    const nextExtra = upsertExtraPrefixedLines(currentExtra, updates);
    if (nextExtra !== currentExtra) {
      item.setField("extra", nextExtra);
      if (info.isOA && getPref("metadata.oa.addTag" as any, false) === true && !item.hasTag?.("Open Access"))
        item.addTag?.("Open Access");

      const parts = [`OA: ${info.oaStatus}`];
      if (info.grants.length)
        parts.push(`Grants: ${info.grants.length}`);
      report({
        level: "info",
        message: getString("oa-grants-report" as any, { args: { summary: parts.join(", ") } }),
      });
    }
  },
});
