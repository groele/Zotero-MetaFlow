export interface ItemFieldChange {
  field: string;
  before: unknown;
  after: unknown;
}

/** Zotero exports ordinary field text verbatim. Keep the existing JSON semantics for structured values. */
export function sameSnapshotValue(a: unknown, b: unknown): boolean {
  if (a === b)
    return true;
  if (typeof a === "string" && typeof b === "string")
    return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Record only writes made through one rule, leaving intervening external edits intact. */
export class ItemMutationJournal {
  private writes?: Map<string, { before: unknown; after: unknown }>;
  private lastSnapshot?: Record<string, unknown>;
  private pendingYield = false;

  constructor(private item: Pick<Zotero.Item, "toJSON" | "fromJSON">) {}

  capture = (mutate: () => unknown) => {
    const before = this.lastSnapshot ?? (this.item.toJSON() as Record<string, unknown>);
    if (!this.pendingYield) {
      this.pendingYield = true;
      void Promise.resolve().then(() => {
        this.pendingYield = false;
        this.lastSnapshot = undefined;
      });
    }
    try {
      return mutate();
    }
    finally {
      const after = this.item.toJSON() as Record<string, unknown>;
      this.lastSnapshot = after;
      for (const field of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (!sameSnapshotValue(before[field], after[field])) {
          const writes = this.writes ??= new Map();
          const previous = writes.get(field);
          // A discontinuity belongs to an external writer, and becomes the rollback baseline.
          writes.set(field, { before: previous && sameSnapshotValue(before[field], previous.after) ? previous.before : before[field], after: after[field] });
        }
      }
    }
  };

  reset(): void {
    this.writes?.clear();
    this.lastSnapshot = undefined;
    this.pendingYield = false;
  }

  restore(): void {
    if (!this.writes?.size)
      return;
    const current = this.item.toJSON() as Record<string, unknown>;
    const restored = { ...current };
    for (const [field, value] of this.writes) {
      if (!sameSnapshotValue(current[field], value.after))
        continue;
      if (value.before === undefined)
        delete restored[field];
      else
        restored[field] = value.before;
    }
    if (JSON.stringify(current) !== JSON.stringify(restored)) {
      this.item.fromJSON(restored, { strict: true });
      this.lastSnapshot = restored;
    }
    else {
      this.lastSnapshot = current;
    }
  }

  changes(): ItemFieldChange[] {
    if (!this.writes?.size)
      return [];
    const current = this.lastSnapshot ?? (this.item.toJSON() as Record<string, unknown>);
    return [...this.writes].filter(([field, value]) => sameSnapshotValue(current[field], value.after)
      && !sameSnapshotValue(value.before, value.after)).map(([field, value]) => ({ field, before: value.before ?? null, after: value.after ?? null }));
  }
}
