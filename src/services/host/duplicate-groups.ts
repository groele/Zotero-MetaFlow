interface Detector {
  _findDuplicates: () => Promise<void>;
  _sets?: { findAll: (ids: true) => unknown };
  getSetItemsByItemID: (id: number) => unknown;
}

function validIDs(ids: unknown): ids is number[] {
  return Array.isArray(ids) && ids.every(id => Number.isSafeInteger(id) && id > 0);
}

// Zotero 10/11 getSearchObject() builds these same sets, then materializes a
// temporary table for the item tree. A batch plan only needs the in-memory sets.
// Keep the private contract in the host layer and refuse partial results.
export async function nativeDuplicateGroups(libraryID: number, signal?: AbortSignal): Promise<number[][]> {
  signal?.throwIfAborted();
  const DetectorClass = (Zotero as unknown as { Duplicates: new (id: number) => Detector }).Duplicates;
  if (typeof DetectorClass !== "function")
    throw new Error("Zotero duplicate detector unavailable");
  const detector = new DetectorClass(libraryID);
  if (typeof detector._findDuplicates !== "function" || typeof detector.getSetItemsByItemID !== "function")
    throw new Error("Unsupported Zotero duplicate detector");
  await detector._findDuplicates();
  signal?.throwIfAborted();
  const ids = detector._sets?.findAll?.(true);
  if (!validIDs(ids) || new Set(ids).size !== ids.length)
    throw new Error("Invalid Zotero duplicate index");
  const pending = new Set(ids);
  const groups: number[][] = [];
  for (const id of ids) {
    if (!pending.has(id))
      continue;
    signal?.throwIfAborted();
    const group = detector.getSetItemsByItemID(id);
    if (!validIDs(group) || !group.includes(id) || !group.every(member => pending.delete(member)))
      throw new Error("Inconsistent Zotero duplicate groups");
    if (group.length > 1)
      groups.push(group);
    if (groups.length % 32 === 0)
      await Zotero.Promise.delay(0);
  }
  signal?.throwIfAborted();
  return groups;
}
