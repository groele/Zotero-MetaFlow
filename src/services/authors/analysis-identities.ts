import type { AuthorIdentityEvidence, AuthorPaperInput } from "../publication-timeline/author-stats-types";
import type { CanonicalPaperAuthor, VerifiedPaperAttribution } from "./author-attribution";
import type { PrimaryCreatorOptions } from "./primary-creators";
import {
  extractDedupedPaperAuthors,
  resolveVerifiedPaperAttribution,
} from "./author-attribution";
import { resolveBylineIdentities } from "./byline-identities";

export interface PreparedAuthorPaper {
  paper: AuthorPaperInput;
  authors: (CanonicalPaperAuthor & {
    originalKey?: string;
    identityEvidence?: AuthorIdentityEvidence;
    identityIssue?: string;
    byline?: string;
  })[];
  verifiedAttr: VerifiedPaperAttribution | null;
}

/** One immutable input snapshot for authors, co-authors, journals and institutions. */
export function prepareAuthorIdentities(papers: readonly AuthorPaperInput[], options?: PrimaryCreatorOptions): readonly PreparedAuthorPaper[] {
  const seen = new Set<string>();
  const rows: PreparedAuthorPaper[] = [];
  for (const paper of papers) {
    const key = String(paper.itemKey || "").trim();
    if (key && seen.has(key))
      continue;
    if (key)
      seen.add(key);
    const authors = extractDedupedPaperAuthors(paper.creators, paper.itemType, options);
    const verifiedAttr = resolveVerifiedPaperAttribution(authors, paper.researchMetadata);
    rows.push({ paper, authors, verifiedAttr });
  }
  resolveBylineIdentities(rows);
  return rows;
}
