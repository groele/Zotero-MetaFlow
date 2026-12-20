import { defineRule } from "../../../services/lint/rule-base";
import {
  assessJournalEntityStandardization,
  extractJournalEntityFromOpenAlex,
  formatJournalEntitySummary,
} from "../../../services/metadata/journal-entity";
import {
  extractOpenAccessAndGrants,
  fetchOpenAlexMetadataByDOI,
  upsertExtraPrefixedLines,
} from "../../../services/metadata/open-access-grants";
import {
  extractResearchMetadataFromOpenAlex,
  formatResearchMetadataSummary,
} from "../../../services/metadata/research-metadata";
import { getPref } from "../../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../../services/preferences/subsystems";
import { DataLoader } from "../../../utils/data-loader";
import { getString } from "../../../utils/locale";
import { normalizeKey } from "../../../utils/str";

function buildJournalMismatchDetail(
  publicationTitle: string,
  existingISSNs: readonly string[],
  canonicalTitle?: string,
  preferredISSN?: string,
): string {
  const local = [publicationTitle, existingISSNs.join(", ")].filter(Boolean).join(" / ");
  const remote = [canonicalTitle, preferredISSN].filter(Boolean).join(" / ");
  return local && remote ? `${local} ≠ ${remote}` : remote || local;
}

export const ToolEnrichOAGrants = defineRule({
  id: "tool-enrich-oa-grants",
  category: "tool",
  scope: "item",
  async apply({ item, signal, report }) {
    if (!isSubsystemEnabled("enrichment"))
      return;

    const doi = String(item.getField("DOI") || "").trim();
    if (!doi)
      return;

    const work = await fetchOpenAlexMetadataByDOI(doi, signal);
    if (signal?.aborted || !work)
      return;

    const info = extractOpenAccessAndGrants(work);
    if (info) {
      const updates: Array<readonly [string, string]> = [];
      if (getPref("metadata.oa.writeStatus" as any, true) !== false) {
        updates.push(["OA Status", info.oaStatus]);
        if (info.isOA && info.oaUrl)
          updates.push(["OA URL", info.oaUrl]);
      }
      if (getPref("metadata.grants.writeFunding" as any, true) !== false && info.grants.length)
        updates.push(["Funding", info.grants.join("; ")]);

      if (updates.length) {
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
      }
    }

    // Read-only journal entity standardization check reusing the same OpenAlex response (no blind overwrite).
    const journalEntity = extractJournalEntityFromOpenAlex(work, doi);
    if (journalEntity) {
      const publicationTitle = String(item.getField("publicationTitle") || "").trim();
      const rawISSN = String(item.getField("ISSN") || "").trim();
      let knownCanonicalTitle: string | undefined;
      if (publicationTitle && typeof rootURI !== "undefined") {
        try {
          const { titleMap } = await DataLoader.getJournalAbbrMaps();
          knownCanonicalTitle = titleMap.get(normalizeKey(publicationTitle));
        }
        catch {
          // Built-in journal alias map is optional outside the Zotero runtime.
        }
      }
      const assessment = assessJournalEntityStandardization(
        { publicationTitle, ISSN: rawISSN },
        journalEntity,
        { knownCanonicalTitle },
      );
      if (assessment.status === "mismatch") {
        report({
          level: "warning",
          code: "journal-entity-mismatch",
          field: "ISSN",
          source: "OpenAlex",
          message: getString("journal-entity-mismatch-report" as any, {
            args: {
              detail: buildJournalMismatchDetail(
                publicationTitle,
                assessment.existingISSNs,
                journalEntity.canonicalTitle,
                journalEntity.preferredISSN,
              ),
            },
          }),
        });
      }
      else {
        const journalSummary = formatJournalEntitySummary(assessment);
        if (journalSummary) {
          report({
            level: "info",
            code: "journal-entity-standardized",
            field: "ISSN",
            source: "OpenAlex",
            message: getString("journal-entity-report" as any, {
              args: { summary: journalSummary },
            }),
          });
        }
      }
    }

    // Read-only research metadata extraction (verified DOI + author identity, explicit OpenAlex flags, zero field writes).
    const creators = typeof item.getCreators === "function" ? item.getCreators() : [];
    const research = extractResearchMetadataFromOpenAlex(work, {
      expectedDOI: doi,
      creators,
    });
    const researchSummary = formatResearchMetadataSummary(research);
    if (researchSummary) {
      report({
        level: "info",
        code: "research-metadata-summary",
        source: "OpenAlex",
        message: getString("research-metadata-report" as any, {
          args: { summary: researchSummary },
        }),
      });
    }
  },
});
