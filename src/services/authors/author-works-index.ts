import type { AuthorIdentityEvidence } from "../publication-timeline/author-stats-types";
import type { OnlineAuthorWork } from "./author-works-online";
import { normalizeValidOrcid } from "./author-lookup";
import { AuthorWorksError, fetchAuthorWorksPage } from "./author-works-online";
import { normalizeOpenAlexAuthorId } from "./research-team";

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
  private cursor?: string;
  private authorId?: string;
  private active?: AbortSignal;
  readonly works: OnlineAuthorWork[] = [];
  total: number | null = null;
  done = false;
  skipped = 0;

  constructor(
    private readonly identity: NonNullable<ReturnType<typeof onlineIdentity>>,
    private readonly fetchPage = fetchAuthorWorksPage,
  ) {}

  get needsKey() {
    return Boolean(this.cursor && !this.done);
  }

  async load(signal: AbortSignal, all: boolean, changed: () => void) {
    if (signal.aborted || this.done || (this.active && !this.active.aborted))
      return;
    this.active = signal;
    try {
      do {
        const page = await this.fetchPage({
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
        for (const work of page.works) {
          if (!this.ids.has(work.id)) {
            this.ids.add(work.id);
            this.works.push(work);
          }
        }
        this.cursor = page.nextCursor ?? undefined;
        this.done = !this.cursor || this.works.length >= this.total;
        if (this.cursor)
          this.previous.add(this.cursor);
        changed();
        if (!all)
          break;
      } while (!signal.aborted && !this.done);
    }
    finally {
      if (this.active === signal)
        this.active = undefined;
    }
  }

  filter(query: string, year: string) {
    const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return this.works.filter((work) => {
      if (year && year !== work.year)
        return false;
      if (!words.length)
        return true;
      const text = `${work.title} ${work.doi} ${work.journal} ${work.id}`.toLowerCase();
      return words.every(word => text.includes(word));
    });
  }
}
