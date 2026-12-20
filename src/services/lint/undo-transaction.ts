import type { FieldChange } from "./reporter";
import { ItemMutationJournal } from "../transactions/item-mutation-journal";

export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
}

/** Keep the uninterrupted history ending at the last committed value of each field. */
export function committedChanges(changes: FieldChange[]): FieldChange[] {
  const chains = new Map<string, FieldChange[]>();
  const stopped = new Set<string>();
  for (let i = changes.length - 1; i >= 0; i--) {
    const change = changes[i];
    const field = change.field;
    if (stopped.has(field) || field === "relations")
      continue;
    const chain = chains.get(field);
    if (change.status === "reverted") {
      stopped.add(field);
      continue;
    }
    if (!chain) {
      if (change.saved)
        chains.set(field, [change]);
      continue;
    }
    if ((!change.saved && change.status && change.status !== "intermediate")
      || !sameValue(chain[chain.length - 1].before, change.after)) {
      stopped.add(field);
      continue;
    }
    chain.push(change);
  }
  const selected = new Set([...chains.values()].flat());
  return changes.filter(change => selected.has(change));
}

/** A failed save must not leave a pending undo in Zotero's shared item object. */
export async function saveRevert(item: Zotero.Item, apply: () => boolean): Promise<boolean> {
  const journal = new ItemMutationJournal(item);
  try {
    if (!journal.capture(apply)) {
      journal.restore();
      return false;
    }
    await item.saveTx();
    return true;
  }
  catch (error) {
    journal.restore();
    throw error;
  }
}
