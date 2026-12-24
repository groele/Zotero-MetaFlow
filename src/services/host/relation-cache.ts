// Zotero 10/11 caches new predicate IDs before a transaction commits.
// A rollback can leave an ID in memory that no longer exists in the database.
// Reload via the host inside a fresh serialized transaction, before item reloads.
export async function refreshAfterRelationRollback(): Promise<void> {
  const host = Zotero as unknown as {
    RelationPredicates?: { init?: () => Promise<void> };
    logError?: (error: unknown) => void;
  };
  const predicates = host.RelationPredicates;
  if (typeof predicates?.init !== "function")
    return;
  try {
    await Zotero.DB.executeTransaction(async () => {
      await predicates.init!();
    });
  }
  catch (error) {
    // Keep the original write failure and allow item recovery to proceed.
    host.logError?.(error);
  }
}
