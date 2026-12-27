import type { ArticleEvent } from "./timeline-summary";
import { resolveAddonHost } from "../../kernel/host-globals";
import { redrawItemValues } from "../../utils/item-value-refresh";
import { getString } from "../../utils/locale";
import { parseTimelineDate } from "./dates";
import { flushTimelineStore, resolveTimelineView, setManualTimelineOverride, undoManualTimelineOverride } from "./store";
import { currentTimelineEntry, openTimelinePdf, timelineSummary } from "./timeline-summary";

const ns = "http://www.w3.org/1999/xhtml";
export const t = (key: string) => getString((`quick-${key}`) as any);
const label = (key: string) => getString((`timeline-pane-${key}`) as any);
const journalText = (key: string, args: Record<string, string | number> = {}) => getString((`journal-summary-${key}`) as any, { args });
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
  const entry = currentTimelineEntry(item);
  if (!entry)
    return false;
  const view = resolveTimelineView(entry);
  const { rows, days, missing, review } = timelineSummary(view);
  if (!rows.length)
    return false;
  const badge = add(heading, "span", "mf-duration");
  if (days === null) {
    badge.dataset.kind = review ? "review" : "partial";
    badge.textContent = journalText(review ? "review" : "partial");
    badge.title = journalText(review ? "excluded" : "missing-cycle");
  }
  else {
    badge.dataset.kind = "valid";
    badge.dataset.value = getString("timeline-pane-days" as any, { args: { days } });
    badge.textContent = journalText("duration", { days });
    badge.title = getString((view.hasManualOverride ? "timeline-pane-summary-manual" : "timeline-pane-summary") as any, { args: { days } });
  }
  const list = add(body, "div", "mf-events mf-article-events");
  list.setAttribute("role", "list");
  const eventName = (row: ArticleEvent) => row.ordinal ? `${label(row.label)} ${row.ordinal}` : label(row.label);
  for (const data of rows) {
    const { event, gap } = data;
    const row = add(list, "div", "mf-event");
    row.setAttribute("role", "listitem");
    row.dataset.kind = event.kind;
    add(row, "span", "mf-name", eventName(data));
    const date = add(row, "time", "mf-date", event.date);
    date.dateTime = event.date!;
    const interval = add(row, "span", "mf-gap", gap === null ? "—" : `+${getString("timeline-pane-days" as any, { args: { days: gap } })}`);
    if (gap !== null) {
      interval.title = journalText("gap", { days: gap });
      interval.setAttribute("aria-label", interval.title);
    }
    row.title = [t(event.source), event.snippet].filter(Boolean).join(" · ");
  }
  if (review)
    add(body, "div", "mf-event-notes", journalText("excluded")).dataset.kind = "review";
  if (missing.length)
    add(body, "div", "mf-event-notes", journalText("missing", { stages: missing.map(label).join(" · ") }));
  if (view.hasManualOverride)
    add(body, "div", "mf-event-notes", journalText("manual"));
  const evidence = add(body, "details", "mf-evidence");
  add(evidence, "summary", "", t("evidence"));
  for (const data of rows) {
    const { event } = data;
    const source = add(evidence, "div", "mf-event-source");
    add(source, "strong", "", [eventName(data), event.date, t(event.source)].join(" · "));
    if (event.snippet && event.snippet !== event.date)
      add(source, "div", "mf-note", event.snippet);
  }
  if (entry.auto?.attachmentKey && rows.some(r => ["pdf", "fulltext"].includes(r.event.source))) {
    const open = button(evidence, "open", async () => {
      if (!await openTimelinePdf(item, entry, () => evidence.isConnected))
        open.textContent = t("stale");
    });
    open.textContent = journalText("open-pdf");
  }
  if (disabled || item.isEditable?.() === false)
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
    if (!body.isConnected || !item.isEditable() || currentTimelineEntry(item) !== entry) {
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
  const duration = card.querySelector(".mf-duration[data-kind='valid']")?.getAttribute("data-value");
  if (duration && rows.length)
    rows.push({ label: t("cycle"), value: duration });
  return rows;
}
