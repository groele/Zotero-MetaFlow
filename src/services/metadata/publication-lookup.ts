import { getString } from "../../utils/locale";
import { runWithDeadline } from "../../utils/rule-execution";

type PublicationSearch = (search: Zotero.Search) => Promise<number[]>;
const fixtures = typeof __env__ !== "undefined" && __env__ !== "production"
  ? new WeakMap<Zotero.Item, PublicationSearch>()
  : undefined;

/** Isolate a controlled read to one preprint without patching host searches. */
export function usePublicationSearch(item: Zotero.Item, search: PublicationSearch) {
  if (!fixtures || fixtures.has(item))
    throw new Error("Publication search fixture unavailable");
  fixtures.set(item, search);
  return () => {
    if (fixtures.get(item) === search)
      fixtures.delete(item);
  };
}

/** Only the read may detach. A write transaction must finish or roll back before releasing the queue. */
export function findPublishedItems(item: Zotero.Item, doi: string, signal?: AbortSignal) {
  return runWithDeadline(async (read) => {
    const search = new Zotero.Search({ libraryID: item.libraryID });
    search.addCondition("DOI", "is", doi);
    const fixture = fixtures?.get(item);
    const ids = await (fixture ? fixture(search) : search.search());
    read.throwIfAborted();
    const candidates = await Zotero.Items.getAsync(ids);
    read.throwIfAborted();
    return candidates.filter(candidate => candidate.id !== item.id && !candidate.deleted && candidate.isRegularItem() && ["journalArticle", "conferencePaper"].includes(candidate.itemType));
  }, signal, 15_000, getString("review-publication-lookup-timeout"));
}
