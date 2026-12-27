import type { AuthorPaperInput } from "../publication-timeline/author-stats-types";
import type { PreparedAuthorPaper } from "./analysis-identities";
import type {
  ResearchTeamAnalysis,
  ResearchTeamCollaborator,
  ResearchTeamIdentityGroup,
  ResearchTeamPaperEvidence,
  ResearchTeamPeerRef,
  TeamIdentityKind,
} from "./research-team-types";
import {
  extractDedupedPaperAuthors,
  extractValidatedVerifiedOrcid,
  pickPreferredAuthorDisplayName,
  resolveVerifiedPaperAttribution,
} from "./author-attribution";
import { summarizeAnnualTopicsAndShift } from "./research-team-topics";

export { buildResearchTeamCSV, buildResearchTeamMarkdown, formatIdentityLabel, sanitizeTeamExportFileName, teamCSV } from "./research-team-export";
export { extractTitleTerms } from "./research-team-topics";
export type {
  ResearchTeamAnalysis,
  ResearchTeamAnnualTopic,
  ResearchTeamCollaborator,
  ResearchTeamEvidenceCoverage,
  ResearchTeamGroupStats,
  ResearchTeamIdentityGroup,
  ResearchTeamPaperEvidence,
  ResearchTeamPeerRef,
  ResearchTeamTopicShift,
  ResearchTeamTopicTerm,
  TeamIdentityKind,
} from "./research-team-types";

const OPENALEX_AUTHOR_ID_RE = /^(?:https?:\/\/openalex\.org\/)?(A[1-9]\d*)\/?$/i;
const VALID_YEAR_RE = /^[1-9]\d{3}$/;

export function normalizeOpenAlexAuthorId(raw?: string | null): string | null {
  const match = String(raw || "").trim().match(OPENALEX_AUTHOR_ID_RE);
  return match ? match[1].toUpperCase() : null;
}

function longestConsecutiveYears(sortedYears: readonly number[]): number {
  let longest = 0;
  let run = 0;
  for (let i = 0; i < sortedYears.length; i++) {
    run = i > 0 && sortedYears[i - 1] === sortedYears[i] - 1 ? run + 1 : 1;
    if (run > longest)
      longest = run;
  }
  return longest;
}

export function resolveIdentityLinkMap(pairs: ReadonlyArray<{ openAlexId: string | null; orcid: string | null }>): Map<string, string> {
  const candidates = new Map<string, Set<string>>();
  for (const { openAlexId, orcid } of pairs) {
    if (!openAlexId || !orcid)
      continue;
    const set = candidates.get(openAlexId) ?? new Set<string>();
    set.add(orcid);
    candidates.set(openAlexId, set);
  }
  const linked = new Map<string, string>();
  for (const [openAlexId, orcids] of candidates) {
    if (orcids.size === 1)
      linked.set(openAlexId, [...orcids][0]);
  }
  return linked;
}

export function pickIdentity(orcid: string | null, openAlexId: string | null, links: ReadonlyMap<string, string>): { identity: string; identityKind: TeamIdentityKind } {
  const resolvedOrcid = orcid || (openAlexId ? links.get(openAlexId) ?? null : null);
  if (resolvedOrcid)
    return { identity: resolvedOrcid, identityKind: "orcid" };
  if (openAlexId)
    return { identity: openAlexId, identityKind: "openalex" };
  return { identity: "", identityKind: "name-only" };
}

interface RawPaperMatch {
  paper: AuthorPaperInput;
  focalOrcid: string | null;
  focalOpenAlexId: string | null;
  focalAffiliations: string[];
  rawPeers: Array<{ authorKey: string; displayName: string; orcid: string | null; openAlexId: string | null; affiliations: string[] }>;
}

function summarizeGroup(
  identity: string,
  identityKind: TeamIdentityKind,
  entries: ReadonlyArray<{ evidence: ResearchTeamPaperEvidence; peerSharedAffs: Map<string, string[]> }>,
): ResearchTeamIdentityGroup {
  const records = entries.map(e => e.evidence);
  const byYear = new Map<string, ResearchTeamPaperEvidence[]>();
  const partnerMap = new Map<string, {
    key: string;
    displayName: string;
    identity: string | null;
    identityKind: TeamIdentityKind;
    years: Set<number>;
    undatedPapers: number;
    sharedAffiliations: Map<string, string>;
    journals: Map<string, number>;
    itemKeys: string[];
  }>();
  const groupAffs = new Map<string, string>();

  for (const { evidence, peerSharedAffs } of entries) {
    for (const aff of evidence.affiliations) groupAffs.set(aff.toLowerCase(), aff);
    if (evidence.year) {
      const list = byYear.get(evidence.year) ?? [];
      list.push(evidence);
      byYear.set(evidence.year, list);
    }
    for (const peer of evidence.peers) {
      const bucket = partnerMap.get(peer.key) ?? {
        key: peer.key,
        displayName: peer.displayName,
        identity: peer.identity,
        identityKind: peer.identityKind,
        years: new Set<number>(),
        undatedPapers: 0,
        sharedAffiliations: new Map<string, string>(),
        journals: new Map<string, number>(),
        itemKeys: [],
      };
      bucket.displayName = pickPreferredAuthorDisplayName(bucket.displayName, peer.displayName);
      bucket.itemKeys.push(evidence.itemKey);
      if (evidence.year)
        bucket.years.add(Number(evidence.year));
      else
        bucket.undatedPapers++;
      if (evidence.journal)
        bucket.journals.set(evidence.journal, (bucket.journals.get(evidence.journal) ?? 0) + 1);
      for (const aff of peerSharedAffs.get(peer.key) ?? []) bucket.sharedAffiliations.set(aff.toLowerCase(), aff);
      partnerMap.set(peer.key, bucket);
    }
  }

  const peers: ResearchTeamCollaborator[] = [...partnerMap.values()].map((peer) => {
    const years = [...peer.years].sort((a, b) => a - b);
    const firstYear = years[0] ?? null;
    const latestYear = years.length ? years[years.length - 1] : null;
    return {
      key: peer.key,
      displayName: peer.displayName,
      identity: peer.identity,
      identityKind: peer.identityKind,
      sharedPapers: peer.itemKeys.length,
      years,
      activeYearCount: years.length,
      firstYear,
      latestYear,
      yearSpan: firstYear !== null && latestYear !== null ? latestYear - firstYear + 1 : 0,
      longestRunYears: longestConsecutiveYears(years),
      undatedPapers: peer.undatedPapers,
      isSustained: years.length >= 2,
      isRepeated: peer.itemKeys.length >= 2,
      sharedAffiliations: [...peer.sharedAffiliations.values()].slice(0, 3),
      journals: [...peer.journals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([j]) => j),
      itemKeys: peer.itemKeys,
    };
  }).sort((a, b) => b.activeYearCount - a.activeYearCount || b.longestRunYears - a.longestRunYears || b.sharedPapers - a.sharedPapers || a.displayName.localeCompare(b.displayName));

  const { annual, topicShift } = summarizeAnnualTopicsAndShift(byYear);
  const undatedItemKeys = records.filter(r => !r.year).map(r => r.itemKey);
  const collaborativePapers = records.filter(r => r.peers.length > 0).length;
  return {
    identity,
    identityKind,
    records,
    peers,
    annual,
    undatedItemKeys,
    topicShift,
    stats: {
      paperCount: records.length,
      datedPapers: records.length - undatedItemKeys.length,
      collaborativePapers,
      soloPapers: records.length - collaborativePapers,
      uniqueCollaborators: peers.length,
      sustainedCollaborators: peers.filter(p => p.isSustained).length,
      repeatedCollaborators: peers.filter(p => p.isRepeated).length,
      maxConsecutiveRunYears: peers.reduce((m, p) => Math.max(m, p.longestRunYears), 0),
      firstYear: annual[0]?.year ?? null,
      latestYear: annual.length ? annual[annual.length - 1].year : null,
      affiliations: [...groupAffs.values()].slice(0, 6),
    },
  };
}

export function analyzeResearchTeams(
  key: string,
  papers: readonly AuthorPaperInput[],
  options?: { includeThesisAdvisor?: boolean; authorName?: string; evidence?: ReadonlyMap<string, PreparedAuthorPaper> },
): ResearchTeamAnalysis {
  const includeThesisAdvisor = Boolean(options?.includeThesisAdvisor);
  const [nameKey, selectedIdentity] = key.split("##");
  const seenKeys = new Set<string>();
  const matches: RawPaperMatch[] = [];
  let authorName = String(options?.authorName || "").trim();

  for (const paper of papers) {
    const paperKey = String(paper.itemKey || "").trim();
    if (paperKey) {
      if (seenKeys.has(paperKey))
        continue;
      seenKeys.add(paperKey);
    }
    const prepared = options?.evidence?.get(paperKey);
    if (options?.evidence && !prepared)
      continue;
    const lookup = prepared ? key : nameKey;
    const authors = prepared?.authors ?? extractDedupedPaperAuthors(paper.creators, paper.itemType, { includeThesisAdvisor });
    const focalAuthor = authors.find(a => a.key === lookup);
    if (!focalAuthor)
      continue;
    authorName = pickPreferredAuthorDisplayName(authorName, focalAuthor.displayName);
    const attr = (prepared ? prepared.verifiedAttr : resolveVerifiedPaperAttribution(authors, paper.researchMetadata))?.matchedByKey;
    const focalMeta = attr?.get(lookup);
    const rawPeers = authors.filter(a => a.key !== lookup).map((peer) => {
      const meta = attr?.get(peer.key);
      return {
        authorKey: peer.key,
        displayName: peer.displayName,
        orcid: extractValidatedVerifiedOrcid(meta),
        openAlexId: normalizeOpenAlexAuthorId(meta?.openAlexID),
        affiliations: [...new Set((meta?.affiliations ?? []).map(a => a.name.trim()).filter(Boolean))],
      };
    });
    matches.push({
      paper,
      focalOrcid: extractValidatedVerifiedOrcid(focalMeta),
      focalOpenAlexId: normalizeOpenAlexAuthorId(focalMeta?.openAlexID),
      focalAffiliations: [...new Set((focalMeta?.affiliations ?? []).map(a => a.name.trim()).filter(Boolean))],
      rawPeers,
    });
  }

  const focalLinks = resolveIdentityLinkMap(matches.map(m => ({ openAlexId: m.focalOpenAlexId, orcid: m.focalOrcid })));
  const peerLinks = resolveIdentityLinkMap(matches.flatMap(m => m.rawPeers.map(p => ({ openAlexId: p.openAlexId, orcid: p.orcid }))));
  const grouped = new Map<string, { identity: string; identityKind: TeamIdentityKind; entries: Array<{ evidence: ResearchTeamPaperEvidence; peerSharedAffs: Map<string, string[]> }> }>();
  let identifiedPapers = 0;
  let datedPapers = 0;
  let titledPapers = 0;
  let affiliatedPapers = 0;
  let totalPapers = 0;

  for (const m of matches) {
    const focalId = pickIdentity(m.focalOrcid, m.focalOpenAlexId, focalLinks);
    if (!options?.evidence && selectedIdentity && selectedIdentity !== (focalId.identity || "?"))
      continue;
    totalPapers++;
    if (focalId.identityKind !== "name-only")
      identifiedPapers++;
    const year = VALID_YEAR_RE.test(m.paper.year) ? m.paper.year : "";
    if (year)
      datedPapers++;
    const title = String(m.paper.title || "").trim();
    if (title)
      titledPapers++;
    if (m.focalAffiliations.length)
      affiliatedPapers++;

    const focalAffLower = new Set(m.focalAffiliations.map(a => a.toLowerCase()));
    const peerSharedAffs = new Map<string, string[]>();
    const peersByKey = new Map<string, ResearchTeamPeerRef>();
    for (const p of m.rawPeers) {
      const pId = pickIdentity(p.orcid, p.openAlexId, peerLinks);
      if (focalId.identity && pId.identity && pId.identity === focalId.identity && pId.identityKind === focalId.identityKind)
        continue;
      const peerKey = pId.identity ? `${pId.identityKind}:${pId.identity}` : `name:${p.authorKey}`;
      if (!peersByKey.has(peerKey))
        peersByKey.set(peerKey, { key: peerKey, displayName: p.displayName, identity: pId.identity || null, identityKind: pId.identityKind });
      const shared = p.affiliations.filter(a => focalAffLower.has(a.toLowerCase()));
      if (shared.length)
        peerSharedAffs.set(peerKey, shared);
    }

    const groupKey = `${focalId.identityKind}:${focalId.identity}`;
    const bucket = grouped.get(groupKey) ?? { identity: focalId.identity, identityKind: focalId.identityKind, entries: [] };
    bucket.entries.push({
      evidence: { itemKey: m.paper.itemKey, year, title, journal: String(m.paper.journal || "").trim(), affiliations: m.focalAffiliations, peers: [...peersByKey.values()] },
      peerSharedAffs,
    });
    grouped.set(groupKey, bucket);
  }

  const groups = [...grouped.values()]
    .map(g => summarizeGroup(g.identity, g.identityKind, g.entries))
    .sort((a, b) => (a.identityKind === "name-only" ? 1 : 0) - (b.identityKind === "name-only" ? 1 : 0) || b.records.length - a.records.length || a.identity.localeCompare(b.identity));
  const distinctVerifiedIdentityCount = groups.filter(g => g.identityKind !== "name-only").length;

  return {
    authorKey: key,
    authorName,
    coverage: {
      totalPapers,
      identifiedPapers,
      nameOnlyPapers: totalPapers - identifiedPapers,
      datedPapers,
      undatedPapers: totalPapers - datedPapers,
      titledPapers,
      untitledPapers: totalPapers - titledPapers,
      affiliatedPapers,
      distinctVerifiedIdentityCount,
      hasIdentitySplit: groups.length > 1,
      hasConflictingVerifiedIds: distinctVerifiedIdentityCount > 1,
    },
    groups,
  };
}

export function buildResearchTeams(key: string, papers: readonly AuthorPaperInput[], includeThesisAdvisor = false): ResearchTeamIdentityGroup[] {
  return analyzeResearchTeams(key, papers, { includeThesisAdvisor }).groups;
}
