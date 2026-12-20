import { resolveAddonHost } from "../../../kernel/host-globals";
import { getPref } from "../../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../../services/preferences/subsystems";
import { journalCycleSummary } from "../../../services/publication-timeline/dashboard-data";
import { getAllTimelineEntriesSync, loadTimelineStore } from "../../../services/publication-timeline/store";
import { getString } from "../../../utils/locale";

const HTML_NS = "http://www.w3.org/1999/xhtml";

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
  let entries = getAllTimelineEntriesSync();
  if (!entries.length) {
    await loadTimelineStore().catch(() => {});
    if (!isCurrent() || !visible())
      return;
    entries = getAllTimelineEntriesSync();
  }
  const cycle = journalCycleSummary(entries, item.libraryID, publication);
  if (!cycle.n || cycle.median === null)
    return;
  const rankingSection = container.querySelector<HTMLElement>("[data-journal-rankings='true']");
  if (!rankingSection)
    return;
  let dl = rankingSection.querySelector<HTMLElement>("dl");
  if (!dl) {
    rankingSection.querySelector(":scope > div:not([data-journal-update-status])")?.remove();
    dl = doc.createElementNS(HTML_NS, "dl") as HTMLElement;
    dl.setAttribute("style", "margin:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:12px 24px;");
    rankingSection.append(dl);
  }
  const dt = doc.createElementNS(HTML_NS, "dt");
  dt.textContent = getString("journal-insights-cycle-label" as any);
  dt.setAttribute("style", "margin:0;font-size:13px;color:var(--fill-secondary);align-self:baseline;");
  const dd = doc.createElementNS(HTML_NS, "dd") as HTMLElement;
  dd.setAttribute("data-journal-cycle-median", "true");
  dd.setAttribute("style", "margin:0;min-width:0;display:flex;align-items:baseline;justify-content:flex-end;gap:6px;white-space:nowrap;font-variant-numeric:tabular-nums;");
  const val = doc.createElementNS(HTML_NS, "span");
  val.textContent = getString("journal-insights-cycle-value" as any, { args: { median: String(cycle.median) } });
  val.setAttribute("style", "font-size:14px;font-weight:650;color:var(--accent-blue, #2f6fed);");
  const pill = doc.createElementNS(HTML_NS, "span");
  pill.textContent = `n=${cycle.n}`;
  pill.setAttribute("style", "font-size:11px;font-weight:550;color:var(--fill-secondary);background:color-mix(in srgb, var(--fill-quinary) 75%, transparent);padding:1px 6px;border-radius:999px;line-height:1.4;");
  dd.append(pill, val);
  dd.setAttribute("title", getString("journal-insights-cycle-tooltip" as any, {
    args: { count: cycle.n, total: cycle.total, q1: String(cycle.q1 ?? "—"), q3: String(cycle.q3 ?? "—") },
  }));
  dl.prepend(dt, dd);
  if (getPref("timeline.showStats", true) === false)
    return;
  dd.setAttribute("role", "button");
  dd.setAttribute("tabindex", "0");
  dd.style.cursor = "pointer";
  const openStats = () => {
    if (!dd.isConnected || !visible() || getPref("timeline.showStats", true) === false)
      return;
    resolveAddonHost()?.kernel?.bus?.emit("timeline:open-stats", {
      libraryID: item.libraryID,
      journal: publication,
      window: doc.defaultView || undefined,
    });
  };
  dd.addEventListener("click", openStats);
  dd.addEventListener("keydown", (e: Event) => {
    if ((e as KeyboardEvent).key === "Enter" || (e as KeyboardEvent).key === " ") {
      e.preventDefault();
      openStats();
    }
  });
}
