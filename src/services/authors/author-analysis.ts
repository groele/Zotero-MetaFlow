import type { ResearchMetadataExtraction } from "../metadata/research-metadata";
import type { PreparedAuthorPaper } from "./analysis-identities";
import type { LoadedAuthorScope, ScopedAuthorPaper } from "./author-scope-loader";
import type { PrimaryCreatorOptions } from "./primary-creators";
import { computeAuthorStats } from "../publication-timeline/author-stats";
import { computeCoauthorStats } from "../publication-timeline/coauthor-stats";
import { prepareAuthorIdentities } from "./analysis-identities";

/** One author identity resolution per input snapshot. Aggregate only what a view needs. */
export class AuthorAnalysis {
  readonly inputs;
  readonly prepared;
  private lookup?: Map<string, ScopedAuthorPaper>;
  private bylines?: Map<string, PreparedAuthorPaper>;
  readonly expires;
  private summary?: ReturnType<typeof computeAuthorStats>;
  private network?: ReturnType<typeof computeCoauthorStats>;

  constructor(
    readonly scope: LoadedAuthorScope,
    research: ReadonlyMap<string, ResearchMetadataExtraction>,
    private readonly options: PrimaryCreatorOptions,
  ) {
    let expires = Date.now() + 60_000;
    this.inputs = scope.papers.map((p) => {
      const researchMetadata = research.get(p.itemKey) ?? null;
      const until = (researchMetadata as { cacheExpiresAt?: number } | null)?.cacheExpiresAt;
      if (until !== undefined)
        expires = Number.isFinite(until) ? Math.min(expires, until) : 0;
      return { ...p, researchMetadata };
    });
    this.expires = expires;
    this.prepared = prepareAuthorIdentities(this.inputs, options);
  }

  get paperByKey() {
    return this.lookup ??= new Map(this.scope.papers.map(p => [p.itemKey, p]));
  }

  get evidence() {
    return this.bylines ??= new Map(this.prepared.map(row => [row.paper.itemKey, row]));
  }

  get authors() {
    return this.summary ??= computeAuthorStats(this.inputs, this.options, this.prepared);
  }

  get coauthors() {
    return this.network ??= computeCoauthorStats(this.inputs, { creatorOptions: this.options }, this.prepared);
  }
}
