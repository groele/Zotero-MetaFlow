export interface AuthorScopeOption {
  id: string;
  libraryID: number;
  collectionID: number | null;
  name: string;
  depth: number;
}

function belongsTo(col: Zotero.Collection, libraryID: number) {
  return col && !col.deleted && (!col.libraryID || col.libraryID === libraryID);
}

export function listLibraryCollections(libraryID: number): AuthorScopeOption[] {
  try {
    const all = Zotero.Collections?.getByLibrary?.(libraryID, true);
    if (!Array.isArray(all) || !all.length)
      return [];
    const byParent = new Map<number, Zotero.Collection[]>();
    for (const col of all) {
      if (!belongsTo(col, libraryID))
        continue;
      const parent = Number(col.parentID) || 0;
      const siblings = byParent.get(parent) ?? [];
      siblings.push(col);
      byParent.set(parent, siblings);
    }
    const options: AuthorScopeOption[] = [];
    const visited = new Set<number>();
    const stack: { col: Zotero.Collection; depth: number }[] = [];
    function addChildren(parent: number, depth: number) {
      const siblings = byParent.get(parent);
      if (!siblings)
        return;
      siblings.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
      for (let i = siblings.length - 1; i >= 0; i--)
        stack.push({ col: siblings[i], depth });
    }
    addChildren(0, 0);
    while (stack.length) {
      const { col, depth } = stack.pop()!;
      if (visited.has(col.id))
        continue;
      visited.add(col.id);
      options.push({ id: `collection:${col.id}`, libraryID, collectionID: col.id, name: String(col.name || `#${col.id}`), depth });
      addChildren(col.id, depth + 1);
    }
    return options;
  }
  catch { return []; }
}

const yieldTick = () => typeof setTimeout === "function" ? new Promise<void>(resolve => setTimeout(resolve, 0)) : Promise.resolve();

/** Stop obsolete scans before item hydration, including inside a single large collection. */
export async function collectCollectionItems(
  collection: Zotero.Collection,
  libraryID: number,
  isStale: () => boolean,
  recursive = Boolean(Zotero.Prefs?.get?.("recursiveCollections")),
) {
  const entries: (number | Zotero.Item)[] = [];
  const ids = new Set<number>();
  const seen = new Set<number>([collection.id]);
  const queue = [collection];
  let started = Date.now();
  let count = 0;
  for (let position = 0; position < queue.length; position++) {
    const col = queue[position];
    if (isStale())
      return null;
    if (!belongsTo(col, libraryID))
      continue;
    const raw: unknown = col.getChildItems?.(true, false);
    if (isStale())
      return null;
    if (Array.isArray(raw)) {
      for (const entry of raw) {
        if (typeof entry === "number") {
          if (Number.isSafeInteger(entry) && entry > 0 && !ids.has(entry)) {
            ids.add(entry);
            entries.push(entry);
          }
        }
        else if (entry && typeof entry === "object") {
          entries.push(entry);
        }
        if (++count >= 2048) {
          await yieldTick();
          if (isStale())
            return null;
          count = 0;
          started = Date.now();
        }
      }
    }
    if (!recursive)
      break;
    const subs = col.getChildCollections?.(false, false);
    if (Array.isArray(subs)) {
      for (const child of subs) {
        if (!belongsTo(child, libraryID) || seen.has(child.id))
          continue;
        seen.add(child.id);
        queue.push(child);
      }
    }
    if (position + 1 < queue.length && ((position + 1) % 128 === 0 || Date.now() - started >= 8)) {
      await yieldTick();
      count = 0;
      started = Date.now();
    }
  }
  return isStale() ? null : entries;
}
