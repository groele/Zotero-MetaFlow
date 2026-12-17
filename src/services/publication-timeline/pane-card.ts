import { resolveAddonHost } from "../../kernel/host-globals";
import { getString } from "../../utils/locale";
import { getPref } from "../preferences/prefs";
import { isSubsystemEnabled } from "../preferences/subsystems";
import {
  flushTimelineStore,
  getTimelineEntrySync,
  resolveTimelineView,
  undoManualTimelineOverride,
} from "./store";

const XHTML = "http://www.w3.org/1999/xhtml";

export function renderReadOnlyTimelineCard(doc: Document, item: Zotero.Item): HTMLElement | null {
  if (!isSubsystemEnabled("timeline") || getPref("timeline.showInPane" as any, true) === false)
    return null;
  if (!item?.isRegularItem?.())
    return null;

  const entry = getTimelineEntrySync(item.libraryID, item.key);
  const el = (tag: string, content: string, style: string) => {
    const node = doc.createElementNS(XHTML, tag) as HTMLElement;
    node.textContent = content;
    node.setAttribute("style", style);
    return node;
  };
  const btnStyle = "font-size:11.5px;padding:2px 8px;border-radius:4px;border:1px solid var(--fill-quinary);background:transparent;cursor:pointer;color:inherit;";
  const makeExtractButton = () => {
    const btn = el("button", getString("timeline-pane-btn-extract" as any), btnStyle) as HTMLButtonElement;
    btn.type = "button";
    btn.addEventListener("click", () => {
      const host = resolveAddonHost();
      void host?.hooks?.onLintInBatch?.("tool-extract-publication-timeline", [item]);
    });
    return btn;
  };

  if (!entry) {
    if (item.itemType !== "journalArticle")
      return null;
    const hasDoi = Boolean(String(item.getField?.("DOI") || "").trim());
    const hasAttachments = (item.getAttachments?.() || []).length > 0;
    if (!hasDoi && !hasAttachments)
      return null;
    const prompt = doc.createElementNS(XHTML, "section") as HTMLElement;
    prompt.setAttribute("data-metaflow-timeline-card", "prompt");
    prompt.setAttribute("style", "padding:8px 12px;border:1px solid var(--fill-quinary);border-radius:8px;margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;");
    const info = doc.createElementNS(XHTML, "div") as HTMLElement;
    info.append(
      el("div", getString("timeline-pane-heading" as any), "font-size:12.5px;font-weight:600;"),
      el("div", getString("timeline-pane-not-extracted" as any), "font-size:11.5px;color:var(--fill-secondary);margin-top:2px;"),
    );
    prompt.append(info, makeExtractButton());
    return prompt;
  }

  const view = resolveTimelineView(entry);

  const section = doc.createElementNS(XHTML, "section") as HTMLElement;
  section.setAttribute("data-metaflow-timeline-card", "true");
  section.setAttribute("style", "padding:10px 12px;border:1px solid var(--fill-quinary);border-radius:8px;margin-top:8px;");

  const heading = el("div", getString("timeline-pane-heading" as any), "font-size:13px;font-weight:600;margin-bottom:6px;");
  section.append(heading);

  const rows: Array<{ label: string; date: string; snippet?: string; gap?: string }> = [];
  const intervalMap = new Map<string, string>();
  for (const iv of view.metrics.intervals) {
    if (iv.inverted)
      intervalMap.set(iv.to, getString("timeline-pane-inverted" as any));
    else if (iv.days !== null)
      intervalMap.set(iv.to, getString("timeline-pane-days" as any, { args: { days: iv.days } }));
  }

  if (view.received?.date)
    rows.push({ label: getString("timeline-pane-received" as any), date: view.received.date, snippet: view.received.snippet, gap: "—" });
  for (const rev of view.revisions) {
    if (rev.date)
      rows.push({ label: getString("timeline-pane-revised" as any), date: rev.date, snippet: rev.snippet, gap: intervalMap.get("revision") || "—" });
  }
  if (view.accepted?.date)
    rows.push({ label: getString("timeline-pane-accepted" as any), date: view.accepted.date, snippet: view.accepted.snippet, gap: intervalMap.get("accepted") || "—" });
  if (view.online?.date)
    rows.push({ label: getString("timeline-pane-online" as any), date: view.online.date, snippet: view.online.snippet, gap: intervalMap.get("online") || "—" });
  if (view.published?.date)
    rows.push({ label: getString("timeline-pane-published" as any), date: view.published.date, snippet: view.published.snippet, gap: intervalMap.get("published") || "—" });

  if (!rows.length) {
    section.append(
      el(
        "div",
        getString("timeline-pane-empty" as any, { args: { status: view.effectiveStatus } }),
        "font-size:12.5px;color:var(--fill-secondary);",
      ),
    );
  }
  else {
    for (const row of rows) {
      const line = doc.createElementNS(XHTML, "div") as HTMLElement;
      line.setAttribute("style", "display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:10px;font-size:12.5px;line-height:1.6;");
      if (row.snippet)
        line.setAttribute("title", row.snippet);
      line.append(
        el("span", row.label, "color:var(--fill-secondary);"),
        el("span", row.date, "font-family:ui-monospace,Consolas,monospace;font-weight:500;"),
        el("span", row.gap || "—", "color:var(--fill-secondary);min-width:44px;text-align:right;"),
      );
      section.append(line);
    }
  }

  if (view.metrics.receivedToAcceptedDays !== null) {
    const summaryText = getString(
      (view.hasManualOverride ? "timeline-pane-summary-manual" : "timeline-pane-summary") as any,
      { args: { days: view.metrics.receivedToAcceptedDays } },
    );
    section.append(el("div", summaryText, "margin-top:6px;font-size:12.5px;font-weight:600;color:var(--accent-blue);"));
  }
  if (view.hasCandidateConflict || view.metrics.hasDateInversion) {
    section.append(el("div", getString("timeline-pane-conflict" as any), "margin-top:4px;font-size:12px;color:var(--accent-orange);"));
  }

  const actions = doc.createElementNS(XHTML, "div") as HTMLElement;
  actions.setAttribute("style", "display:flex;gap:8px;margin-top:8px;");
  actions.append(makeExtractButton());

  if (view.hasManualOverride) {
    const undoBtn = el("button", getString("timeline-pane-btn-undo" as any), btnStyle) as HTMLButtonElement;
    undoBtn.type = "button";
    undoBtn.addEventListener("click", () => {
      undoManualTimelineOverride(item.libraryID, item.key);
      void flushTimelineStore().then(() => {
        const host = resolveAddonHost();
        void host?.kernel?.ports?.get?.("journal-insights")?.refreshPane?.([item.id]);
      });
    });
    actions.append(undoBtn);
  }
  section.append(actions);

  return section;
}
