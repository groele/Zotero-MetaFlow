import type { StoredTimelineEntry } from "../../../services/publication-timeline/store";
import { resolveAddonHost } from "../../../kernel/host-globals";
import { getPref } from "../../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../../services/preferences/subsystems";
import { journalCycleSummary } from "../../../services/publication-timeline/dashboard-data";
import { effectiveCycleDays, excluded } from "../../../services/publication-timeline/stats";
import { journalEntriesSync, journalKey, loadTimelineStore, resolveTimelineView } from "../../../services/publication-timeline/store";
import { currentTimelineEntry } from "../../../services/publication-timeline/timeline-summary";
import { getString } from "../../../utils/locale";

const HTML_NS = "http://www.w3.org/1999/xhtml";
const text = (key: string, args: Record<string, string | number> = {}) => getString(`journal-summary-${key}` as any, { args });
type Cycle = ReturnType<typeof journalCycleSummary>;
// Store edits invalidate the journal index. Weak keys release the old snapshot and its statistics.
const cache = new WeakMap<readonly StoredTimelineEntry[], { libraryID: number; title: string; value: Cycle }>();

export function cycleForJournal(entries: readonly StoredTimelineEntry[], libraryID: number, publication: string) {
  const previous = cache.get(entries);
  const title = journalKey(publication);
  if (previous && previous.libraryID === libraryID && previous.title === title)
    return previous.value;
  const value = journalCycleSummary(entries, libraryID, publication);
  cache.set(entries, { libraryID, title, value });
  return value;
}

function comparison(item: Zotero.Item, publication: string, cycle: Cycle) {
  if (cycle.n < 10 || cycle.median === null)
    return "";
  const entry = currentTimelineEntry(item);
  if (!entry || journalKey(entry.journalTitle) !== journalKey(publication))
    return "";
  const view = resolveTimelineView(entry);
  const days = excluded(view) ? null : effectiveCycleDays(view);
  if (days === null)
    return "";
  const delta = Math.round((days - cycle.median) * 10) / 10;
  return text(delta === 0 ? "same" : delta > 0 ? "longer" : "shorter", { days, delta: Math.abs(delta) });
}

export async function appendJournalCycleSummary(
  doc: Document,
  container: HTMLElement,
  item: Zotero.Item,
  publication: string,
  isCurrent: () => boolean,
): Promise<void> {
  const visible = () => isSubsystemEnabled("timeline") && getPref("timeline.showInPane", true) !== false;
  if (item.itemType !== "journalArticle" || !publication || !visible())
    return;
  try {
    await loadTimelineStore();
  }
  catch {
    return;
  }
  if (!isCurrent() || !visible())
    return;
  const entries = journalEntriesSync(item.libraryID, publication);
  if (!entries.length)
    return;
  const cycle = cycleForJournal(entries, item.libraryID, publication);
  if (!cycle.total)
    return;
  const add = (parent: HTMLElement, cls: string, content = "") => {
    const child = doc.createElementNS(HTML_NS, "span") as HTMLElement;
    child.className = cls;
    child.textContent = content;
    parent.append(child);
    return child;
  };
  const card = doc.createElementNS(HTML_NS, "div") as HTMLElement;
  card.className = "mf-journal-cycle";
  const head = add(card, "mf-cycle-head");
  add(head, "mf-cycle-label", text("median"));
  if (cycle.median !== null) {
    card.setAttribute("data-journal-cycle-median", "true");
    add(head, "mf-cycle-days", getString("journal-insights-cycle-value" as any, { args: { median: String(cycle.median) } }));
  }
  else {
    card.dataset.incomplete = "true";
    add(head, "mf-cycle-days", text("unknown"));
  }
  const coverage = add(card, "mf-cycle-coverage");
  add(coverage, "mf-cycle-sample", text("coverage", { count: cycle.n, total: cycle.total }));
  if (cycle.n && cycle.n < 10)
    add(coverage, "mf-cycle-small", text("small"));
  if (!cycle.n)
    add(card, "mf-cycle-detail", text("no-cycle"));
  if (cycle.n >= 10 && cycle.q1 !== null && cycle.q3 !== null)
    add(card, "mf-cycle-detail", text("spread", { low: cycle.q1, high: cycle.q3 }));
  const current = comparison(item, publication, cycle);
  if (current)
    add(card, "mf-cycle-compare", current);
  const target = container.querySelector("[data-journal-rankings], [data-journal-indexes]");
  container.insertBefore(card, target);
  if (getPref("timeline.showStats", true) === false)
    return;
  const action = text("open", { journal: publication });
  card.setAttribute("role", "button");
  card.setAttribute("tabindex", "0");
  card.title = action;
  card.setAttribute("aria-label", [action, ...Array.from(card.children, node => node.textContent)].join(" · "));
  const openStats = () => {
    if (!card.isConnected || !isCurrent() || !visible() || getPref("timeline.showStats", true) === false)
      return;
    resolveAddonHost()?.kernel?.bus?.emit("timeline:open-stats", {
      libraryID: item.libraryID,
      journal: publication,
      tab: cycle.n ? "overview" : "audit",
      collectionID: null,
      window: doc.defaultView || undefined,
    });
  };
  card.onclick = openStats;
  card.onkeydown = (input) => {
    const event = input as KeyboardEvent;
    if (!event.repeat && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openStats();
    }
  };
}
