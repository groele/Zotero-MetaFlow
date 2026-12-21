import type { ResearchTeamAnalysis, ResearchTeamIdentityGroup, TeamIdentityKind } from "./research-team-types";
import { csvLine } from "./author-export";

export function formatIdentityLabel(identity: string, identityKind: TeamIdentityKind, nameOnlyLabel = "Name only"): string {
  if (identityKind === "orcid" && identity)
    return `ORCID ${identity}`;
  if (identityKind === "openalex" && identity)
    return `OpenAlex ${identity}`;
  return nameOnlyLabel;
}

export function sanitizeTeamExportFileName(authorName: string, dateTag?: string): string {
  const clean = String(authorName || "")
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|\s]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  const stamp = dateTag || new Date().toISOString().slice(0, 10);
  return clean ? `MetaFlow-Team-${clean}-${stamp}.csv` : `MetaFlow-Team-${stamp}.csv`;
}

function resolveGroupsAndCoverage(input: ResearchTeamAnalysis | readonly ResearchTeamIdentityGroup[]) {
  if (Array.isArray(input)) {
    const groups = input as readonly ResearchTeamIdentityGroup[];
    const totalPapers = groups.reduce((sum, g) => sum + g.records.length, 0);
    const identifiedPapers = groups.filter(g => g.identityKind !== "name-only").reduce((sum, g) => sum + g.records.length, 0);
    const distinctVerifiedIdentityCount = groups.filter(g => g.identityKind !== "name-only").length;
    return {
      groups,
      coverage: {
        totalPapers,
        identifiedPapers,
        nameOnlyPapers: totalPapers - identifiedPapers,
        datedPapers: groups.reduce((sum, g) => sum + g.stats.datedPapers, 0),
        undatedPapers: groups.reduce((sum, g) => sum + g.undatedItemKeys.length, 0),
        titledPapers: groups.reduce((sum, g) => sum + g.records.filter(r => r.title.length > 0).length, 0),
        untitledPapers: groups.reduce((sum, g) => sum + g.records.filter(r => !r.title.length).length, 0),
        affiliatedPapers: groups.reduce((sum, g) => sum + g.records.filter(r => r.affiliations.length > 0).length, 0),
        distinctVerifiedIdentityCount,
        hasIdentitySplit: groups.length > 1,
        hasConflictingVerifiedIds: distinctVerifiedIdentityCount > 1,
      },
    };
  }
  const analysis = input as ResearchTeamAnalysis;
  return { groups: analysis.groups, coverage: analysis.coverage };
}

export function buildResearchTeamCSV(name: string, input: ResearchTeamAnalysis | readonly ResearchTeamIdentityGroup[]): string {
  const { groups, coverage } = resolveGroupsAndCoverage(input);
  const header = [
    "Author",
    "IdentityKind",
    "IdentityOrNameOnly",
    "Record",
    "Collaborator",
    "CollaboratorID",
    "SharedPapers",
    "ActiveYears",
    "LongestRun",
    "TitleTerms",
    "EmergingTerms",
    "Affiliations",
    "ItemKeys",
    "Title",
  ];
  const lines = [csvLine(header)];
  const evidenceNote = [
    `papers=${coverage.totalPapers}`,
    `identified=${coverage.identifiedPapers}`,
    `nameOnly=${coverage.nameOnlyPapers}`,
    `titled=${coverage.titledPapers}`,
    `affiliated=${coverage.affiliatedPapers}`,
    coverage.hasConflictingVerifiedIds ? "conflictingVerifiedIDs=true" : "",
    coverage.hasIdentitySplit ? "identitySplit=true" : "",
  ].filter(Boolean).join("; ");
  lines.push(csvLine([name, "summary", "EvidenceCoverage", "Summary", "", "", coverage.totalPapers, "", "", "", "", "", "", evidenceNote]));

  for (const team of groups) {
    const prefix = [name, team.identityKind, team.identity || "Name only"];
    for (const peer of team.peers) {
      lines.push(csvLine([
        ...prefix,
        "Coauthor",
        peer.displayName,
        peer.identity ?? "",
        peer.sharedPapers,
        peer.years.join("|"),
        peer.longestRunYears,
        "",
        "",
        peer.sharedAffiliations.join("|"),
        peer.itemKeys.join("|"),
        "",
      ]));
    }
    for (const row of team.annual) {
      lines.push(csvLine([
        ...prefix,
        "Year",
        "",
        "",
        row.paperCount,
        row.year,
        "",
        row.terms.map(x => `${x.term} x${x.count}`).join("|"),
        row.emergingTerms.join("|"),
        row.affiliations.join("|"),
        row.itemKeys.join("|"),
        "",
      ]));
    }
    for (const row of team.records) {
      lines.push(csvLine([
        ...prefix,
        "Paper",
        row.peers.map(p => p.displayName).join("|"),
        row.peers.map(p => p.identity || "").filter(Boolean).join("|"),
        1,
        row.year,
        "",
        "",
        "",
        row.affiliations.join("|"),
        row.itemKey,
        row.title,
      ]));
    }
  }
  return lines.join("\r\n");
}

export function buildResearchTeamMarkdown(name: string, input: ResearchTeamAnalysis | readonly ResearchTeamIdentityGroup[]): string {
  const { groups, coverage } = resolveGroupsAndCoverage(input);
  const lines = [
    `### ${name} — Research Team & Collaboration History`,
    `- Evidence coverage: ${coverage.totalPapers} papers (verified ID: ${coverage.identifiedPapers}, name-only: ${coverage.nameOnlyPapers}, dated: ${coverage.datedPapers}, titled: ${coverage.titledPapers}, affiliated: ${coverage.affiliatedPapers})`,
    "- Evidence limits: Library coauthorship does not confirm formal lab membership; name-only records may mix homonyms; title terms reflect paper counts in this scope only.",
  ];
  if (coverage.hasConflictingVerifiedIds)
    lines.push(`- Disambiguation alert: ${coverage.distinctVerifiedIdentityCount} distinct verified identities found under this name; kept strictly separate.`);
  else if (coverage.hasIdentitySplit)
    lines.push("- Disambiguation notice: Verified and name-only records are shown separately to avoid merging homonyms.");

  for (const team of groups) {
    const idLabel = formatIdentityLabel(team.identity, team.identityKind);
    const span = team.stats.firstYear && team.stats.latestYear
      ? (team.stats.firstYear === team.stats.latestYear ? team.stats.firstYear : `${team.stats.firstYear}-${team.stats.latestYear}`)
      : "undated";
    lines.push(`#### ${idLabel} (${team.stats.paperCount} papers, ${span}, sustained collaborators: ${team.stats.sustainedCollaborators}, max run: ${team.stats.maxConsecutiveRunYears} yr)`);
    if (team.peers.length) {
      for (const peer of team.peers.slice(0, 8)) {
        const peerId = peer.identity ? ` [${formatIdentityLabel(peer.identity, peer.identityKind)}]` : "";
        const yrs = peer.years.length ? peer.years.join(", ") : "undated";
        const aff = peer.sharedAffiliations.length ? ` · shared aff: ${peer.sharedAffiliations.join("; ")}` : "";
        lines.push(`- Collaborator: ${peer.displayName}${peerId} — ${peer.sharedPapers} papers, years: ${yrs}, longest run: ${peer.longestRunYears} yr${aff}`);
      }
    }
    if (team.topicShift) {
      if (team.topicShift.stableTerms.length)
        lines.push(`- Recurring title terms: ${team.topicShift.stableTerms.map(t => `${t.term} (${t.years} yr)`).join(", ")}`);
      if (team.topicShift.recentEmergingTerms.length)
        lines.push(`- Recent emerging title terms: ${team.topicShift.recentEmergingTerms.join(", ")}`);
    }
    for (const row of team.annual) {
      const terms = row.terms.map(x => `${x.term} x${x.count}`).join(", ") || "—";
      const emerging = row.emergingTerms.length ? ` | +new: ${row.emergingTerms.join(", ")}` : "";
      const affs = row.affiliations.length ? ` | aff: ${row.affiliations.join("; ")}` : "";
      lines.push(`- ${row.year} (n=${row.paperCount}, coauthors=${row.collaboratorCount}, returning=${row.returningCollaboratorCount}): ${terms}${emerging}${affs}`);
    }
    if (team.undatedItemKeys.length)
      lines.push(`- Undated papers: n=${team.undatedItemKeys.length}`);
  }
  return lines.join("\n");
}

export const teamCSV = buildResearchTeamCSV;
