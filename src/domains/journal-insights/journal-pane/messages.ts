import type { BatchResult } from "../../../services/lint/runner";
import { isJournalFeedback } from "../../../services/journals/journal-feedback";
import { getString } from "../../../utils/locale";

type Messages = { level?: string; message: string }[];
type MessageMap = Map<number, Messages>;
const MAX_MESSAGES = 128;

export function rememberMessages(target: MessageMap, id: number, entries: Messages) {
  target.delete(id);
  target.set(id, entries);
  if (target.size > MAX_MESSAGES)
    target.delete(target.keys().next().value!);
}

export function applyJournalMessages(target: MessageMap, itemIDs: number[], result?: BatchResult) {
  // Only the last 128 distinct keys can survive. Keep their last-occurrence
  // ordering and make a single pass over the potentially much larger report.
  const grouped: MessageMap = new Map();
  for (let i = itemIDs.length - 1; i >= 0 && grouped.size < MAX_MESSAGES; i--) {
    if (!grouped.has(itemIDs[i]))
      grouped.set(itemIDs[i], []);
  }
  for (const record of result?.records ?? []) {
    const messages = grouped.get(record.itemID);
    if (messages && isJournalFeedback(record))
      messages.push({ level: record.level, message: record.message });
  }
  for (const [id, messages] of [...grouped].reverse()) {
    if (result && !messages.length && !result.cancelled)
      messages.push({ level: "info", message: getString("journal-rankings-query-complete") });
    if (result?.cancelled)
      messages.push({ level: "warning", message: getString("journal-rankings-cancelled") });
    rememberMessages(target, id, messages);
  }
}
