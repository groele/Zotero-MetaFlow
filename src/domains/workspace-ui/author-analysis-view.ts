import type { ResearchMetadataExtraction } from "../../services/metadata/research-metadata";
import type { Rows } from "./submission-patterns";
import { AuthorAnalysis } from "../../services/authors/author-analysis";
import { hydrateCachedResearchChunked } from "../../services/authors/author-scope-loader";
import { AuthorSession } from "../../services/authors/author-session";
import { add, button, t } from "../../services/publication-timeline/timeline-view";
import { profileLabel } from "./author-profile-label";
import { syncFallbackScope } from "./timeline-dashboard-author-panels";

export interface AuthorViewContext {
  collectionID?: number | null;
  onCollectionChange?: (collectionID: number | null) => void;
  journalFilter?: string;
  publisherByJournal?: ReadonlyMap<string, string>;
  yearFilter?: string;
  session?: AuthorSession;
  allRows?: Rows;
}

interface ViewConfig {
  body: HTMLElement;
  libraryID: number;
  rows: Rows;
  context?: AuthorViewContext;
  options: { includeThesisAdvisor: boolean };
  cached?: ReadonlyMap<string, ResearchMetadataExtraction>;
  resetSelection: () => void;
  releaseExport: () => void;
  draw: (analysis: AuthorAnalysis, epoch: number, first: boolean) => void;
}

/** A view owns its marker. A replaced tab cannot update a shared body or its export. */
export function authorAnalysisView({ body, libraryID, rows, options, context, cached, resetSelection, releaseExport, draw }: ViewConfig) {
  const session = context?.session ?? new AuthorSession(null);
  let generation = 0;
  let marker: HTMLElement | undefined;

  function isActive(epoch: number) {
    return epoch === generation && body.isConnected && !!marker
      && (marker.parentNode === body || (marker.parentNode === undefined && Array.from(body.children).includes(marker)));
  }

  function reset(css: string) {
    body.replaceChildren();
    marker = add(body, "style", "", css);
  }

  async function load(collectionID: number | null, epoch: number) {
    const stale = () => !isActive(epoch);
    if (collectionID === null && typeof Zotero.Items?.getAll !== "function") {
      const scope = syncFallbackScope(libraryID, rows);
      draw(new AuthorAnalysis(scope, cached ?? new Map(), options), epoch, true);
      if (!cached) {
        const extra = await hydrateCachedResearchChunked(scope.papers, stale).catch(() => null);
        if (extra?.size && !stale())
          draw(new AuthorAnalysis(scope, extra, options), epoch, false);
      }
      return;
    }
    releaseExport();
    reset("");
    add(add(body, "section", "wide"), "p", "muted", t("running"));
    const analysis = await session.read({
      libraryID,
      collectionID,
      // Join before filtering so an excluded received year cannot re-enter via the item date.
      timelineRows: context?.allRows ?? rows,
      journalFilter: context?.journalFilter,
      publisherByJournal: context?.publisherByJournal,
      yearFilter: context?.yearFilter,
      cached,
      ...options,
    }, stale);
    if (analysis && !stale())
      draw(analysis, epoch, true);
  }

  function reload(collectionID: number | null) {
    const epoch = ++generation;
    void load(collectionID, epoch).catch(() => {
      if (!isActive(epoch))
        return;
      releaseExport();
      reset("");
      const panel = add(body, "section", "wide");
      add(panel, "p", "muted", profileLabel("error")).setAttribute("role", "alert");
      button(panel, "retry", () => reload(collectionID));
      if (collectionID !== null)
        button(panel, "authorScopeEntireLibrary", () => select(null));
    });
  }
  function select(collectionID: number | null) {
    resetSelection();
    context?.onCollectionChange?.(collectionID);
    reload(collectionID);
  }
  return { reset, select, reload, isActive, session };
}
