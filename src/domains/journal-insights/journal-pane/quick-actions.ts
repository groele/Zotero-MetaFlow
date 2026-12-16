import type { CardContext } from "./types";
import { resolveAddonHost } from "../../../kernel/host-globals";
import {
  detectPreprintPlatformLabel,
  extractArxivID,
  extractPreprintDOI,
} from "../../../services/metadata/preprint-status";
import { isWritableItem } from "../../../services/transactions/item-write-policy";
import { getString } from "../../../utils/locale";
import { createLogger } from "../../../utils/logger";
import { ensureJournalPaneStyles } from "./styles";

const logger = createLogger("journal-pane-actions");

export function renderPreprintCard(
  { item, body, doc }: CardContext,
  refreshPane: (itemIDs?: number[]) => Promise<void>,
) {
  const arxivID = extractArxivID(item);
  const preprintDOI = extractPreprintDOI(item);
  body.replaceChildren();
  body.style.cssText = "padding:0;margin:0;box-sizing:border-box;";
  ensureJournalPaneStyles(doc || body.ownerDocument);

  const wrap = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  wrap.className = "metaref-journal-pane-wrap";

  const badgeRow = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  badgeRow.setAttribute("style", "display:flex;align-items:center;justify-content:space-between;margin:0 0 10px;gap:8px;");

  const badge = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
  badge.textContent = detectPreprintPlatformLabel(arxivID || preprintDOI);
  badge.setAttribute("style", "display:inline-flex;align-items:center;background:color-mix(in srgb, #b31b1b 15%, transparent);color:#b31b1b;border:1px solid color-mix(in srgb, #b31b1b 30%, transparent);padding:2px 8px;border-radius:4px;font-size:12px;font-weight:600;letter-spacing:0.3px;");
  badgeRow.append(badge);

  if (arxivID || preprintDOI) {
    const linkTarget = arxivID ? `https://arxiv.org/abs/${arxivID}` : `https://doi.org/${preprintDOI}`;
    const arxivLink = doc.createElementNS("http://www.w3.org/1999/xhtml", "a") as HTMLAnchorElement;
    arxivLink.textContent = arxivID ? `arXiv:${arxivID}` : `DOI:${preprintDOI}`;
    arxivLink.href = linkTarget;
    arxivLink.setAttribute("target", "_blank");
    arxivLink.setAttribute("rel", "noopener noreferrer");
    arxivLink.setAttribute("style", "font-size:12px;color:var(--accent-blue, #245ac7);text-decoration:none;font-family:ui-monospace, monospace;");
    arxivLink.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      Zotero.launchURL(linkTarget);
    });
    badgeRow.append(arxivLink);
  }
  wrap.append(badgeRow);

  const title = String(item.getField("title") || "").trim();
  if (title) {
    const titleElem = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
    titleElem.textContent = title;
    titleElem.setAttribute("style", "font-size:13px;font-weight:600;line-height:1.45;margin-bottom:8px;color:var(--fill-primary);");
    wrap.append(titleElem);
  }

  const desc = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  desc.textContent = getString("preprint-card-description") || "This item is an arXiv preprint. MetaFlow can locate the official publication DOI and convert it to a journal/conference paper in place while preserving existing notes and annotations.";
  desc.setAttribute("style", "font-size:12px;line-height:1.5;color:var(--fill-secondary);margin-bottom:12px;");
  wrap.append(desc);

  const writable = isWritableItem(item);
  const actionsWrap = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  actionsWrap.setAttribute("style", "display:flex;flex-direction:column;gap:6px;");

  const inPlaceLabel = `⚡ ${getString("preprint-card-inplace-button") || "Upgrade in Place (Keep Notes & Annotations)"}`;
  const inPlaceBtn = doc.createElementNS("http://www.w3.org/1999/xhtml", "button") as HTMLButtonElement;
  inPlaceBtn.type = "button";
  inPlaceBtn.disabled = !writable;
  inPlaceBtn.textContent = inPlaceLabel;
  inPlaceBtn.setAttribute("style", `display:flex;align-items:center;justify-content:center;gap:6px;width:100%;padding:8px 12px;font-size:13px;font-weight:600;border-radius:6px;background:color-mix(in srgb, var(--accent-blue, #245ac7) 12%, transparent);border:1px solid color-mix(in srgb, var(--accent-blue, #245ac7) 30%, transparent);color:var(--accent-blue, #245ac7);cursor:${writable ? "pointer" : "not-allowed"};${writable ? "" : "opacity:0.55;"}`);

  const relatedLabel = `🔗 ${getString("preprint-card-related-button") || "Create Linked Published Item"}`;
  const relatedBtn = doc.createElementNS("http://www.w3.org/1999/xhtml", "button") as HTMLButtonElement;
  relatedBtn.type = "button";
  relatedBtn.disabled = !writable;
  relatedBtn.textContent = relatedLabel;
  relatedBtn.setAttribute("style", `display:flex;align-items:center;justify-content:center;gap:6px;width:100%;padding:6px 12px;font-size:12px;font-weight:500;border-radius:6px;background:transparent;border:1px solid color-mix(in srgb, var(--fill-primary, currentColor) 18%, transparent);color:var(--fill-primary);cursor:${writable ? "pointer" : "not-allowed"};${writable ? "" : "opacity:0.55;"}`);

  const runUpgrade = async (mode: "in-place" | "related", btn: HTMLButtonElement, restoreText: string) => {
    if (btn.disabled || !isWritableItem(item))
      return;
    inPlaceBtn.disabled = true;
    relatedBtn.disabled = true;
    btn.textContent = `⏳ ${getString("rule-tool-update-metadata") || "Update metadata"}…`;
    try {
      const reviewPort = resolveAddonHost()?.kernel?.ports?.get?.("review-duplicates");
      if (reviewPort?.runReview)
        await reviewPort.runReview("tool-review-preprint", [item], true, { preprintMode: mode });
      else
        await addon.hooks.onLintInBatch("tool-update-metadata", [item], { review: true });
      await refreshPane([item.id]);
    }
    catch (err) {
      logger.error("Preprint conversion failed:", err);
    }
    finally {
      const canEdit = isWritableItem(item);
      if (inPlaceBtn.isConnected)
        inPlaceBtn.disabled = !canEdit;
      if (relatedBtn.isConnected)
        relatedBtn.disabled = !canEdit;
      if (btn.isConnected)
        btn.textContent = restoreText;
    }
  };

  inPlaceBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    void runUpgrade("in-place", inPlaceBtn, inPlaceLabel);
  });
  relatedBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    void runUpgrade("related", relatedBtn, relatedLabel);
  });

  actionsWrap.append(inPlaceBtn, relatedBtn);
  wrap.append(actionsWrap);
  body.replaceChildren(wrap);
}

export function renderSnapshotCard(
  { item, body, doc }: CardContext,
  refreshPane: (itemIDs?: number[]) => Promise<void>,
) {
  body.replaceChildren();
  body.style.cssText = "padding:0;margin:0;box-sizing:border-box;";
  ensureJournalPaneStyles(doc || body.ownerDocument);

  const wrap = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  wrap.className = "metaref-journal-pane-wrap";

  const badgeRow = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  badgeRow.setAttribute("style", "display:flex;align-items:center;justify-content:space-between;margin:0 0 10px;gap:8px;");

  const badge = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
  badge.textContent = `🌐 ${getString("snapshot-card-badge") || "Webpage Snapshot"}`;
  badge.setAttribute("style", "display:inline-flex;align-items:center;background:color-mix(in srgb, var(--accent-blue, #0284c7) 15%, transparent);color:var(--accent-blue, #0284c7);border:1px solid color-mix(in srgb, var(--accent-blue, #0284c7) 30%, transparent);padding:2px 8px;border-radius:4px;font-size:12px;font-weight:600;letter-spacing:0.3px;");
  badgeRow.append(badge);

  const url = String(item.getField("url") || "").trim();
  if (url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        const host = parsed.hostname;
        const link = doc.createElementNS("http://www.w3.org/1999/xhtml", "a") as HTMLAnchorElement;
        link.textContent = host;
        link.href = url;
        link.setAttribute("target", "_blank");
        link.setAttribute("rel", "noopener noreferrer");
        link.setAttribute("style", "font-size:12px;color:var(--accent-blue, #245ac7);text-decoration:none;font-family:ui-monospace, monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:140px;");
        link.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          Zotero.launchURL(url);
        });
        badgeRow.append(link);
      }
    }
    catch {
      // invalid URL string, skip host link
    }
  }
  wrap.append(badgeRow);

  const title = String(item.getField("title") || "").trim();
  if (title) {
    const titleElem = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
    titleElem.textContent = title;
    titleElem.setAttribute("style", "font-size:13px;font-weight:600;line-height:1.45;margin-bottom:8px;color:var(--fill-primary);");
    wrap.append(titleElem);
  }

  const desc = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  desc.textContent = getString("snapshot-card-description") || "This item is a webpage snapshot clipping. MetaFlow can sniff academic identifiers (DOI / arXiv ID / PMID) from the local HTML snapshot or original page, upgrading it to a formal scholarly paper with complete metadata.";
  desc.setAttribute("style", "font-size:12px;line-height:1.5;color:var(--fill-secondary);margin-bottom:12px;");
  wrap.append(desc);

  const writable = isWritableItem(item);
  const reviveBtn = doc.createElementNS("http://www.w3.org/1999/xhtml", "button") as HTMLButtonElement;
  reviveBtn.type = "button";
  reviveBtn.disabled = !writable;
  reviveBtn.textContent = `🌐 ${getString("snapshot-card-button") || "Sniff & Revive into Scholarly Paper…"}`;
  reviveBtn.setAttribute("style", `display:flex;align-items:center;justify-content:center;gap:6px;width:100%;padding:8px 12px;font-size:13px;font-weight:600;border-radius:6px;background:color-mix(in srgb, var(--accent-blue, #0284c7) 12%, transparent);border:1px solid color-mix(in srgb, var(--accent-blue, #0284c7) 30%, transparent);color:var(--accent-blue, #0284c7);cursor:${writable ? "pointer" : "not-allowed"};${writable ? "" : "opacity:0.55;"}`);
  reviveBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    if (reviveBtn.disabled || !isWritableItem(item))
      return;
    reviveBtn.disabled = true;
    reviveBtn.textContent = `⏳ ${getString("rule-tool-update-metadata") || "Update metadata"}…`;
    try {
      await addon.hooks.onLintInBatch("tool-update-metadata", [item], { review: true });
      await refreshPane([item.id]);
    }
    catch (err) {
      logger.error("Snapshot revival failed:", err);
    }
    finally {
      if (reviveBtn.isConnected) {
        reviveBtn.disabled = !isWritableItem(item);
        reviveBtn.textContent = `🌐 ${getString("snapshot-card-button") || "Sniff & Revive into Scholarly Paper…"}`;
      }
    }
  });
  wrap.append(reviveBtn);
  body.replaceChildren(wrap);
}
