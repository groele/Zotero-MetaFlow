import type { AuthorIdentityEvidence } from "../publication-timeline/author-stats-types";
import type { fetchAuthorWorksPage, OnlineAuthorWork } from "./author-works-online";
import { normalizeValidOrcid } from "./author-lookup";
import { AuthorWorksError, createAuthorWorksReader } from "./author-works-online";
import { normalizeOpenAlexAuthorId } from "./research-team";
import { foldWorkText, workSearch } from "./work-search";

export function onlineIdentity(evidence?: AuthorIdentityEvidence) {
  if (evidence?.status !== "verified")
    return null;
  const orcid = normalizeValidOrcid(evidence.orcid);
  const openAlexId = normalizeOpenAlexAuthorId(evidence.openAlexId);
  return (orcid || openAlexId) ? { orcid, openAlexId } : null;
}

/** Each instance belongs to one open profile. No result or key is persisted. */
export class AuthorWorksIndex {
  private readonly ids = new Set<string>();
  private readonly previous = new Set<string>();
  private readonly searchText = new WeakMap<OnlineAuthorWork, string>();
  private selection?: { query: string; year: string; scanned: number; matches: OnlineAuthorWork[] };
  private cursor?: string;
  private authorId?: string;
  private active?: AbortSignal;
  readonly works: OnlineAuthorWork[] = [];
  readonly years = new Set<string>();
  total: number | null = null;
  done = false;
  skipped = 0;

  constructor(
    private readonly identity: NonNullable<ReturnType<typeof onlineIdentity>>,
    private readonly fetchPage?: typeof fetchAuthorWorksPage,
  ) {}

  get needsKey() {
    return Boolean(this.cursor && !this.done);
  }

  async load(signal: AbortSignal, all: boolean, changed: () => void) {
    if (signal.aborted || this.done || (this.active && !this.active.aborted))
      return;
    this.active = signal;
    const fetchPage = this.fetchPage ?? createAuthorWorksReader();
    let duplicatePages = 0;
    try {
      do {
        const page = await fetchPage({
          ...this.identity,
          openAlexId: this.authorId || this.identity.openAlexId,
          cursor: this.cursor,
          signal,
        });
        if (signal.aborted || this.active !== signal)
          return;
        if (this.authorId && page.authorId !== this.authorId)
          throw new AuthorWorksError("identity");
        if (page.nextCursor && this.previous.has(page.nextCursor))
          throw new AuthorWorksError("cursor");
        this.authorId = page.authorId;
        this.total = page.total;
        this.skipped += page.skipped ?? 0;
        const before = this.works.length;
        for (const work of page.works) {
          if (!this.ids.has(work.id)) {
            this.ids.add(work.id);
            this.works.push(work);
            this.years.add(work.year || "?");
          }
        }
        this.cursor = page.nextCursor ?? undefined;
        this.done = !this.cursor || this.works.length >= this.total;
        if (this.cursor)
          this.previous.add(this.cursor);
        changed();
        if (!all || this.done || signal.aborted)
          break;
        // Some result sets overlap. A second consecutive page with no new ID
        // pauses automatic requests but keeps the valid cursor for manual retry.
        duplicatePages = before === this.works.length ? duplicatePages + 1 : 0;
        if (duplicatePages >= 2)
          throw new AuthorWorksError("cursor");
      } while (!signal.aborted && !this.done);
    }
    finally {
      if (this.active === signal)
        this.active = undefined;
    }
  }

  filter(query: string, year: string): readonly OnlineAuthorWork[] {
    const search = workSearch(query);
    if (!search.terms.length && !search.hasLinks && !year)
      return this.works;
    if (!this.selection || this.selection.query !== search.key || this.selection.year !== year)
      this.selection = { query: search.key, year, scanned: 0, matches: [] };
    const selection = this.selection;
    const words = search.terms;
    for (; selection.scanned < this.works.length; selection.scanned++) {
      const work = this.works[selection.scanned];
      if (year && year !== (work.year || "?"))
        continue;
      if (search.hasLinks && !search.accepts(work.doi, work.id))
        continue;
      if (words.length) {
        let text = this.searchText.get(work);
        if (text === undefined) {
          text = foldWorkText([work.title, work.doi, work.journal, work.id].join(" "));
          this.searchText.set(work, text);
        }
        if (!words.every(word => text.includes(word)))
          continue;
      }
      selection.matches.push(work);
    }
    return selection.matches;
  }
}
