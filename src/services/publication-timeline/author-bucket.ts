interface YearBucket {
  total: number;
  solo: number;
  firstMulti: number;
  first: number;
  last: number;
  co: number;
  verifiedCorresponding: number;
  itemKeys: string[];
}

export interface AuthorBucket {
  key: string;
  displayName: string;
  totalPapers: number;
  fractionalSum: number;
  soloPaperCount: number;
  firstMultiAuthorCount: number;
  firstAuthorCount: number;
  lastAuthorCount: number;
  coAuthorCount: number;
  verifiedCorrespondingCount: number;
  verifiedCorrespondingItemKeys: string[];
  verifiedMetadataPaperCount: number;
  verifiedOrcid: string | null;
  affiliations: Map<string, string>;
  journals: Map<string, number>;
  years: Map<string, YearBucket>;
  coauthors: Map<string, { displayName: string; itemKeys: string[] }>;
  spans: number[];
  fallbackCycleCount: number;
  missingCycleCount: number;
  itemKeys: string[];
}

export function createBucket(key: string, displayName: string): AuthorBucket {
  return {
    key,
    displayName,
    totalPapers: 0,
    fractionalSum: 0,
    soloPaperCount: 0,
    firstMultiAuthorCount: 0,
    firstAuthorCount: 0,
    lastAuthorCount: 0,
    coAuthorCount: 0,
    verifiedCorrespondingCount: 0,
    verifiedCorrespondingItemKeys: [],
    verifiedMetadataPaperCount: 0,
    verifiedOrcid: null,
    affiliations: new Map(),
    journals: new Map(),
    years: new Map(),
    coauthors: new Map(),
    spans: [],
    fallbackCycleCount: 0,
    missingCycleCount: 0,
    itemKeys: [],
  };
}
