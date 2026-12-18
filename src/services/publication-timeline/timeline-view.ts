import type { TimelineEventEvidence } from "./parser";
import { resolveAddonHost } from "../../kernel/host-globals";
import { redrawItemValues } from "../../utils/item-value-refresh";
import { getString } from "../../utils/locale";
import { diffCalendarDays, parseTimelineDate } from "./dates";
import { flushTimelineStore, getTimelineEntrySync, resolveTimelineView, setManualTimelineOverride, undoManualTimelineOverride } from "./store";

const ns = "http://www.w3.org/1999/xhtml";
export const t = (key: string) => getString((`quick-${key}`) as any);
const label = (key: string) => getString((`timeline-pane-${key}`) as any);
export function add<K extends keyof HTMLElementTagNameMap>(parent: Element, tag: K, cls: string, text = "") {
  const node = parent.ownerDocument!.createElementNS(ns, tag) as HTMLElementTagNameMap[K];
  node.className = cls;
  node.textContent = text;
  parent.append(node);
  return node;
}
export function button(parent: Element, key: string, fn: () => void | Promise<void>) {
  const btn = add(parent, "button", "mf-small", t(key));
  btn.type = "button";
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      await fn();
    }
    catch {
      btn.title = t("failed");
      const last = btn.lastChild;
      if (last && last.nodeType === 3)
        last.nodeValue = t("failed");
      else if (!btn.children.length)
        btn.textContent = t("failed");
    }
    finally {
      btn.disabled = false;
    }
  });
  return btn;
}

export function timeline(body: HTMLElement, heading: HTMLElement, item: Zotero.Item, disabled: boolean) {
  const entry = getTimelineEntrySync(item.libraryID, item.key);
  if (!entry || (entry.doi || "") !== String(item.getField("DOI") || "").trim())
    return false;
  const view = resolveTimelineView(entry);
  const events = [view.received, ...view.revisions, view.accepted, view.online, view.published]
    .filter((e): e is TimelineEventEvidence => !!e?.date);
  if (!events.length)
    return false;
  const days = view.metrics.receivedToAcceptedDays;
  if (!view.metrics.hasDateInversion) {
    if (days !== null && days >= 0) {
      const badge = add(heading, "span", "mf-duration", getString("timeline-pane-days" as any, { args: { days } }));
      badge.title = getString("timeline-pane-summary" as any, { args: { days } });
    }
    else {
      const onlineSpan = diffCalendarDays(view.received?.date, view.online?.date);
      const pubFallback = onlineSpan !== null && onlineSpan >= 0 ? onlineSpan : view.metrics.receivedToPublishedDays;
      const issueSpan = diffCalendarDays(view.online?.date, view.published?.date);
      const fallbackDays = pubFallback !== null && pubFallback >= 0
        ? pubFallback
        : (issueSpan !== null && issueSpan > 0 ? issueSpan : null);
      if (fallbackDays !== null) {
        const badge = add(heading, "span", "mf-duration", `${getString("timeline-pane-days" as any, { args: { days: fallbackDays } })}*`);
        const zh = typeof Zotero !== "undefined" && String(Zotero.locale || "").startsWith("zh");
        badge.title = pubFallback !== null && pubFallback >= 0
          ? (zh ? "收稿至网络首发/出版（缺接收日期）" : "Received to online/published (no accepted date)")
          : (zh ? "网络首发至正式出版（缺收稿与接收日期）" : "Online to published issue (no received/accepted date)");
      }
    }
  }
  const list = add(body, "div", "mf-events");
  for (const [index, event] of events.entries()) {
    const row = add(list, "div", "mf-event");
    row.dataset.kind = event.kind;
    const name = event.kind === "revision" ? "revised" : event.kind;
    add(row, "span", "mf-name", label(name));
    add(row, "time", "mf-date", event.date);
    const gap = diffCalendarDays(events[index - 1]?.date, event.date);
    add(row, "span", "mf-gap", gap === null ? "—" : gap < 0 ? "⚠" : getString("timeline-pane-days" as any, { args: { days: gap } }));
    row.title = event.snippet || t(event.source);
  }
  if (view.metrics.hasDateInversion || ["needs-review", "doi-mismatch"].includes(view.effectiveStatus))
    add(body, "div", "mf-note", label("conflict"));
  const evidence = add(body, "details", "mf-evidence");
  add(evidence, "summary", "", t("evidence"));
  for (const event of events)
    add(evidence, "div", "mf-note", [event.date, t(event.source), event.snippet].filter(Boolean).join(" · "));
  if (disabled)
    return true;
  const fields = ["received", "revised", "accepted", "online", "published"] as const;
  const edit = add(body, "details", "mf-evidence");
  add(edit, "summary", "", t("correct"));
  const inputs = fields.map((key) => {
    const line = add(edit, "label", "mf-field", label(key));
    const input = add(line, "input", "");
    input.type = "text";
    input.placeholder = key === "revised" ? "YYYY-MM-DD, …" : "YYYY-MM-DD";
    input.value = key === "revised" ? view.revisions.map(r => r.date).join(", ") : view[key]?.date || "";
    return input;
  });
  const notice = add(edit, "div", "mf-note");
  const save = async (undo: boolean) => {
    if (!body.isConnected || item.deleted || !item.isEditable() || getTimelineEntrySync(item.libraryID, item.key) !== entry
      || (entry.doi || "") !== String(item.getField("DOI") || "").trim()) {
      notice.textContent = t("stale");
      return;
    }
    const [received, rev, accepted, online, published] = inputs.map(i => i.value.trim());
    const revisions = rev.split(/[,，]/).map(d => d.trim()).filter(Boolean);
    const dates = [received, ...revisions, accepted, online, published].filter(Boolean);
    if (!undo && (!dates.length || dates.some((d, i) => parseTimelineDate(d)?.iso !== d || (i && d < dates[i - 1])))) {
      notice.textContent = t("invalid");
      return;
    }
    if (undo)
      undoManualTimelineOverride(item.libraryID, item.key);
    else
      setManualTimelineOverride(item.libraryID, item.key, { received, revisions, accepted, online, published });
    await flushTimelineStore();
    await redrawItemValues([item.id]);
    const host = resolveAddonHost();
    await host?.kernel?.ports?.get?.("journal-insights")?.refreshPane?.([item.id]);
    heading.querySelector(".mf-duration")?.remove();
    body.replaceChildren();
    timeline(body, heading, item, disabled);
  };
  button(edit, "save", () => save(false));
  if (view.hasManualOverride)
    button(edit, "undo", () => save(true));
  return true;
}

export function visibleTimelineRows(container: Element | null) {
  const card = container?.querySelector<HTMLDetailsElement>("details[data-metaflow-timeline-card='true']");
  if (!card?.open)
    return [];
  const rows = [...card.querySelectorAll(".mf-event")].map(row => ({
    label: row.querySelector(".mf-name")?.textContent || "",
    value: [row.querySelector(".mf-date")?.textContent, row.querySelector(".mf-gap")?.textContent].filter(v => v && v !== "—").join("  ·  "),
  }));
  const duration = card.querySelector(".mf-duration")?.textContent;
  if (duration && rows.length)
    rows.push({ label: t("cycle"), value: duration });
  return rows;
}
