export type TeamIdentityKind = "orcid" | "openalex" | "name-only";

export interface ResearchTeamEvidenceCoverage {
  totalPapers: number;
  identifiedPapers: number;
  nameOnlyPapers: number;
  datedPapers: number;
  undatedPapers: number;
  titledPapers: number;
  untitledPapers: number;
  affiliatedPapers: number;
  distinctVerifiedIdentityCount: number;
  hasIdentitySplit: boolean;
  hasConflictingVerifiedIds: boolean;
}

export interface ResearchTeamPeerRef {
  key: string;
  displayName: string;
  identity: string | null;
  identityKind: TeamIdentityKind;
}

export interface ResearchTeamCollaborator {
  key: string;
  displayName: string;
  identity: string | null;
  identityKind: TeamIdentityKind;
  sharedPapers: number;
  years: number[];
  activeYearCount: number;
  firstYear: number | null;
  latestYear: number | null;
  yearSpan: number;
  longestRunYears: number;
  undatedPapers: number;
  isSustained: boolean;
  isRepeated: boolean;
  sharedAffiliations: string[];
  journals: string[];
  itemKeys: string[];
}

export interface ResearchTeamTopicTerm {
  term: string;
  count: number;
}

export interface ResearchTeamAnnualTopic {
  year: string;
  paperCount: number;
  titledPaperCount: number;
  collaboratorCount: number;
  returningCollaboratorCount: number;
  terms: ResearchTeamTopicTerm[];
  emergingTerms: string[];
  continuingTerms: string[];
  affiliations: string[];
  itemKeys: string[];
}

export interface ResearchTeamTopicShift {
  comparedYears: number;
  stableTerms: Array<{ term: string; years: number; papers: number }>;
  recentEmergingTerms: string[];
  earlierOnlyTerms: string[];
}

export interface ResearchTeamPaperEvidence {
  itemKey: string;
  year: string;
  title: string;
  journal: string;
  affiliations: string[];
  peers: ResearchTeamPeerRef[];
}

export interface ResearchTeamGroupStats {
  paperCount: number;
  datedPapers: number;
  collaborativePapers: number;
  soloPapers: number;
  uniqueCollaborators: number;
  sustainedCollaborators: number;
  repeatedCollaborators: number;
  maxConsecutiveRunYears: number;
  firstYear: string | null;
  latestYear: string | null;
  affiliations: string[];
}

export interface ResearchTeamIdentityGroup {
  identity: string;
  identityKind: TeamIdentityKind;
  records: ResearchTeamPaperEvidence[];
  peers: ResearchTeamCollaborator[];
  annual: ResearchTeamAnnualTopic[];
  undatedItemKeys: string[];
  topicShift: ResearchTeamTopicShift | null;
  stats: ResearchTeamGroupStats;
}

export interface ResearchTeamAnalysis {
  authorKey: string;
  authorName: string;
  coverage: ResearchTeamEvidenceCoverage;
  groups: ResearchTeamIdentityGroup[];
}
