import type { CreatorApiProfile } from "../../../services/metadata/creator-disambiguation-api";
import type { CreatorFormatPreset, SimpleCreator } from "../../../services/metadata/creator-disambiguation-format";
import { defineRule } from "../../../services/lint/rule-base";
import {
  isCreatorApiProfile,
  resolveCreatorCandidatesByProfile,
} from "../../../services/metadata/creator-disambiguation-api";
import {
  buildLocalVariantCanonicalMap,
  creatorInitialSignature,
  creatorsCompatibleForDisambiguation,
  formatCreatorByPreset,
  isCreatorFormatPreset,
  scoreCreatorCompleteness,
} from "../../../services/metadata/creator-disambiguation-format";
import { getPref } from "../../../services/preferences/prefs";
import { getString } from "../../../utils/locale";

interface DisambiguatePrepareOptions {
  localCanonical: Map<string, SimpleCreator>;
  format: CreatorFormatPreset;
  apiProfile: CreatorApiProfile;
  preserveManualFullName: boolean;
  writeOrcidToExtra: boolean;
}

function appendOrcidsToExtra(extra: string, entries: Array<{ name: string; orcid: string }>): string {
  if (!entries.length)
    return extra;
  const existingLines = extra ? extra.split(/\r?\n/) : [];
  const nextLines = [...existingLines];
  for (const entry of entries) {
    if (existingLines.some(line => line.includes(entry.orcid)))
      continue;
    nextLines.push(`ORCID: ${entry.name} (${entry.orcid})`);
  }
  return nextLines.join("\n").trim();
}

export const ToolDisambiguateCreators = defineRule({
  id: "tool-disambiguate-creators",
  category: "tool",
  scope: "item",
  prepare({ items }) {
    const rawFormat = getPref("creators.disambiguation.format" as any, "full-western");
    const rawProfile = getPref("creators.disambiguation.apiProfile" as any, "auto");
    const format: CreatorFormatPreset = isCreatorFormatPreset(rawFormat) ? rawFormat : "full-western";
    const apiProfile: CreatorApiProfile = isCreatorApiProfile(rawProfile) ? rawProfile : "auto";
    const preserveManualFullName = getPref("creators.disambiguation.preserveManualFullName" as any, true) !== false;
    const writeOrcidToExtra = getPref("creators.disambiguation.writeOrcidToExtra" as any, false) === true;

    const lists = items
      .filter(item => item.isRegularItem())
      .map(item => (item.getCreators() || []) as SimpleCreator[]);
    const localCanonical = buildLocalVariantCanonicalMap(lists);

    return {
      localCanonical,
      format,
      apiProfile,
      preserveManualFullName,
      writeOrcidToExtra,
    } satisfies DisambiguatePrepareOptions;
  },
  async apply({ item, options, signal, report }) {
    const opts = options as DisambiguatePrepareOptions;
    const creators = (item.getCreators() || []) as _ZoteroTypes.Item.Creator[];
    if (!creators.length)
      return;

    const doi = String(item.getField("DOI") || "").trim();
    const title = String(item.getField("title") || "").trim();
    const remoteCandidates = await resolveCreatorCandidatesByProfile(
      { doi, title, creators },
      opts.apiProfile,
      signal,
    );
    if (signal?.aborted)
      return;

    let changed = false;
    const sourcesUsed = new Set<string>();
    const orcidsToWrite: Array<{ name: string; orcid: string }> = [];

    const updated = creators.map((creator) => {
      if (creator.fieldMode === 1 || !creator.lastName)
        return creator;

      let working: SimpleCreator = {
        firstName: creator.firstName || "",
        lastName: creator.lastName || "",
        fieldMode: creator.fieldMode,
      };

      const sig = creatorInitialSignature(working);
      const localCanon = sig ? opts.localCanonical.get(sig) : undefined;
      if (localCanon && scoreCreatorCompleteness(localCanon) > scoreCreatorCompleteness(working)) {
        working = { ...working, firstName: localCanon.firstName, lastName: localCanon.lastName };
        sourcesUsed.add("local");
      }

      const remoteMatch = remoteCandidates.find(cand => creatorsCompatibleForDisambiguation(working, cand));
      if (remoteMatch) {
        if (remoteMatch.orcid) {
          const label = [remoteMatch.firstName, remoteMatch.lastName].filter(Boolean).join(" ");
          if (label)
            orcidsToWrite.push({ name: label, orcid: remoteMatch.orcid });
        }
        const remoteScore = scoreCreatorCompleteness(remoteMatch);
        const currentScore = scoreCreatorCompleteness(working);
        if (!opts.preserveManualFullName || remoteScore >= currentScore) {
          working = { ...working, firstName: remoteMatch.firstName, lastName: remoteMatch.lastName };
          sourcesUsed.add(remoteMatch.source);
        }
      }

      const formatted = formatCreatorByPreset(working, opts.format);
      if ((formatted.firstName || "") !== (creator.firstName || "") || (formatted.lastName || "") !== (creator.lastName || "")) {
        changed = true;
        return {
          ...creator,
          firstName: formatted.firstName || "",
          lastName: formatted.lastName || "",
        };
      }
      return creator;
    });

    if (changed)
      item.setCreators(updated);

    let extraChanged = false;
    if (opts.writeOrcidToExtra && orcidsToWrite.length) {
      const currentExtra = String(item.getField("extra") || "");
      const nextExtra = appendOrcidsToExtra(currentExtra, orcidsToWrite);
      if (nextExtra !== currentExtra) {
        item.setField("extra", nextExtra);
        extraChanged = true;
      }
    }

    if (changed || extraChanged) {
      const sourceSummary = sourcesUsed.size ? [...sourcesUsed].join(", ") : "format";
      report({
        level: "info",
        message: getString("creator-disambig-report" as any, {
          args: { format: opts.format, source: sourceSummary },
        }),
      });
    }
  },
});
