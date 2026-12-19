import { resolveAddonHost } from "../../kernel/host-globals";
import { getString } from "../../utils/locale";
import { getPref } from "../preferences/prefs";
import { isSubsystemEnabled } from "../preferences/subsystems";
import { getTimelineEntrySync } from "./store";
import { ensureTimelineStyles } from "./timeline-styles";
import { add, t, timeline } from "./timeline-view";

const expanded = new WeakMap<Document, boolean>();

export function renderReadOnlyTimelineCard(doc: Document, item: Zotero.Item): HTMLElement | null {
  if (!isSubsystemEnabled("timeline") || getPref("timeline.showInPane" as any, true) === false || !item?.isRegularItem?.())
    return null;
  const entry = getTimelineEntrySync(item.libraryID, item.key);
  if (!entry && (item.itemType !== "journalArticle" || (!String(item.getField?.("DOI") || "").trim() && !item.getAttachments?.().length)))
    return null;
  ensureTimelineStyles(doc);
  const section = doc.createElementNS("http://www.w3.org/1999/xhtml", "details") as HTMLDetailsElement;
  section.className = "mf-history";
  section.setAttribute("data-metaflow-timeline-card", entry ? "true" : "prompt");
  section.open = expanded.get(doc) ?? false;
  section.addEventListener("toggle", () => {
    if (section.isConnected)
      expanded.set(doc, section.open);
  });
  const header = add(section, "summary", "mf-heading", getString("timeline-pane-heading" as any));
  const content = add(section, "div", "mf-content");
  const body = add(content, "div", "");
  const disabled = item.isEditable?.() === false || !!item.deleted;
  if (!timeline(body, header, item, disabled))
    add(body, "div", "mf-note", getString("timeline-pane-not-extracted" as any));
  const btn = add(content, "button", "mf-small", getString("timeline-pane-btn-extract" as any));
  btn.type = "button";
  btn.disabled = disabled;
  let info: HTMLDivElement | null = null;
  btn.addEventListener("click", async () => {
    const host = resolveAddonHost();
    btn.disabled = true;
    info ??= add(content, "div", "mf-note");
    info.textContent = t("running");
    try {
      const result = await host?.hooks?.onLintInBatch?.("tool-extract-publication-timeline", [item]);
      info.textContent = result?.records?.map((r: { message: string }) => r.message).join(" ") || t("failed");
    }
    catch {
      info.textContent = t("failed");
    }
    finally {
      btn.disabled = disabled;
    }
  });
  return section;
}
