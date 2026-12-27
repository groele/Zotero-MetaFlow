import type { TypedEventBus } from "../../kernel/event-bus";
import type { ResearchMetadataExtraction } from "../metadata/research-metadata";
import type { TimelineRowSummary } from "./author-scope-loader";
import { resolveAddonHost } from "../../kernel/host-globals";
import { AuthorAnalysis } from "./author-analysis";
import { hydrateCachedResearchChunked, loadScopedAuthorPapers } from "./author-scope-loader";

type Query = Omit<Parameters<typeof loadScopedAuthorPapers>[0], "isStale"> & {
  includeThesisAdvisor: boolean;
  cached?: ReadonlyMap<string, ResearchMetadataExtraction>;
};
type Stale = () => boolean;
interface Lease {
  query: Query;
  stale: Stale;
  result?: AuthorAnalysis;
  pending?: Promise<AuthorAnalysis | null>;
}

const emptyRows: readonly TimelineRowSummary[] = [];
const inactive = () => true;

function sameScope(a: Query, b: Query) {
  return a.libraryID === b.libraryID && a.collectionID === b.collectionID
    && a.recursive === b.recursive && a.timelineRows === b.timelineRows && a.yearFilter === b.yearFilter
    && a.journalFilter === b.journalFilter && a.publisherByJournal === b.publisherByJournal
    && a.cached === b.cached && a.includeThesisAdvisor === b.includeThesisAdvisor;
}

/** A single owner can move between views while a read is in progress. No global result cache. */
class AnalysisSlot {
  private active?: Lease;
  private revision = 0;

  invalidate() {
    this.revision++;
    if (this.active?.result)
      this.active = undefined;
  }

  invalidateCollection() {
    if (this.active?.query.collectionID != null)
      this.invalidate();
  }

  clear() {
    this.active = undefined;
  }

  read(query: Query, stale: Stale): Promise<AuthorAnalysis | null> {
    if (stale())
      return Promise.resolve(null);
    if (query.collectionID != null)
      query = { ...query, recursive: Boolean(Zotero.Prefs?.get?.("recursiveCollections")) };
    const old = this.active;
    if (old && sameScope(old.query, query)) {
      if (old.pending) {
        old.stale = stale;
        return old.pending;
      }
      if (old.result && old.result.expires > Date.now())
        return Promise.resolve(old.result);
    }
    const lease: Lease = { query, stale };
    this.active = lease;
    lease.pending = this.run(lease);
    return lease.pending;
  }

  private async run(lease: Lease) {
    try {
      const { query } = lease;
      const detached = () => this.active !== lease || lease.stale();
      for (let attempt = 0; attempt < 2; attempt++) {
        const revision = this.revision;
        const isStale = () => detached() || revision !== this.revision;
        const scope = await loadScopedAuthorPapers({ ...query, isStale });
        if (detached())
          return null;
        if (!scope || isStale())
          continue;
        const research = query.cached ?? await hydrateCachedResearchChunked(scope.papers, isStale);
        if (detached())
          return null;
        if (!research || isStale())
          continue;
        const analysis = new AuthorAnalysis(scope, research, { includeThesisAdvisor: query.includeThesisAdvisor });
        lease.result = analysis;
        return analysis;
      }
      // Do not silently splice two generations or restart forever during an import.
      throw new Error("Library changed while loading authors");
    }
    finally {
      lease.pending = undefined;
      lease.stale = inactive;
      if (!lease.result && this.active === lease)
        this.clear();
    }
  }
}

/** At most one analytical scope and one unfiltered local-paper index per mounted owner. */
export class AuthorSession {
  private readonly analysis = new AnalysisSlot();
  private readonly library = new AnalysisSlot();
  private readonly subscriptions: (() => void)[] = [];
  private disposed = false;

  constructor(bus: TypedEventBus | null | undefined = resolveAddonHost()?.kernel?.bus) {
    if (!bus?.on)
      return;
    this.subscriptions.push(
      bus.on("notifier:event", ({ type, event }) => {
        if (type === "item" && event !== "redraw")
          this.invalidate();
        if (type === "collection" || type === "collection-item")
          this.analysis.invalidateCollection();
      }),
      bus.on("runner:batch-finished", () => this.invalidate()),
      bus.on("cache:audit-recorded", ({ action }) => {
        if (/clear|restore|migrat|reset/.test(action))
          this.invalidate();
      }),
    );
  }

  read(query: Query, stale: Stale) {
    return this.analysis.read(query, () => this.disposed || stale());
  }

  wholeLibrary(libraryID: number, includeThesisAdvisor: boolean, stale: Stale) {
    return this.library.read({ libraryID, timelineRows: emptyRows, includeThesisAdvisor }, () => this.disposed || stale());
  }

  invalidate() {
    this.analysis.invalidate();
    this.library.invalidate();
  }

  dispose() {
    this.disposed = true;
    this.analysis.clear();
    this.library.clear();
    for (const release of this.subscriptions.splice(0))
      release();
  }
}
