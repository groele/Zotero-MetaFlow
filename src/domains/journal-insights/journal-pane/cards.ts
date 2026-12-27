import type { JournalInsights } from "../../../services/journals/journal-insights";
import type { EditorialNotice } from "../../../services/metadata/editorial-notices";
import type { CardContext, CardRenderOptions } from "./types";
import { isEasyScholarFieldEnabled } from "../../../services/journals/easyscholar";
import { cachedJournalInsights, getJournalInsights } from "../../../services/journals/journal-insights";
import { presentJournalInsights } from "../../../services/journals/journal-insights-presentation";
import { isJournalIndexEnabled } from "../../../services/journals/journal-permissions";
import { journalRankingRows } from "../../../services/journals/journal-ranking-rows";
import { readEditorialNotices } from "../../../services/metadata/editorial-notices";
import {
  isUnconvertedArxivPreprint,
  isUnconvertedBiorxivPreprint,
  isUnrevivedSnapshot,
  supportsRankings,
  supportsSection,
} from "../../../services/metadata/preprint-status";
import { getPref } from "../../../services/preferences/prefs";
import { isWritableItem } from "../../../services/transactions/item-write-policy";
import { getString } from "../../../utils/locale";
import { createLogger } from "../../../utils/logger";
import { appendJournalCycleSummary } from "./cycle-summary";
import {
  computeJournalCardCacheKey,
  getCachedJournalCardClone,
  storeCachedJournalCardTemplate,
} from "./fragment-cache";
import { renderPreprintCard, renderSnapshotCard } from "./quick-actions";
import { appendRankingEvidence, rankingEvidenceText } from "./ranking-evidence";
import { isJournalPaneItemCurrent } from "./section-context";

import { setupRefreshButton, setupShareButton } from "./share-button";
import { ensureJournalPaneStyles } from "./styles";

export type { CardContext, CardRenderOptions } from "./types";

const logger = createLogger("journal-pane-cards");

export async function renderJournalPaneCard(
  context: _ZoteroTypes.ItemPaneManagerSection.SectionHookArgs,
  options: CardRenderOptions,
) {
  const { item, body, doc } = context;
  if (item && !isJournalPaneItemCurrent(body, item))
    return;
  if (!item || !supportsSection(item)) {
    body.replaceChildren();
    return;
  }

  const cardCtx: CardContext = { item, body, doc };

  // 1. 若为未转正的 arXiv / bioRxiv / medRxiv 预印本，渲染专属快捷转正卡片
  if (isUnconvertedArxivPreprint(item) || isUnconvertedBiorxivPreprint(item)) {
    renderPreprintCard(cardCtx, options.refreshJournalPane);
    return;
  }

  // 2. 若为未复活的剪藏网页快照，渲染专属一键嗅探复活卡片
  if (isUnrevivedSnapshot(item)) {
    renderSnapshotCard(cardCtx, options.refreshJournalPane);
    return;
  }

  // 3. 常规期刊 / 会议文献指标面板渲染
  await renderInsightsCard(cardCtx, options);
}

async function renderInsightsCard(
  { item, body, doc }: CardContext,
  options: CardRenderOptions,
) {
  const token = {};
  options.renders.set(body, token);
  let result: JournalInsights | undefined;
  try {
    result = cachedJournalInsights(item) ?? await getJournalInsights(item);
  }
  catch (error) {
    logger.error("Failed to load journal insights in render:", error);
    if (!addon.data.alive || options.renders.get(body) !== token || !isJournalPaneItemCurrent(body, item))
      return;
    body.replaceChildren();
    body.style.cssText = "padding:0;margin:0;box-sizing:border-box;";
    ensureJournalPaneStyles(doc || body.ownerDocument);
    const errWrap = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
    errWrap.className = "metaref-journal-pane-wrap";
    const errNotice = doc.createElementNS("http://www.w3.org/1999/xhtml", "div") as HTMLElement;
    errNotice.textContent = getString("journal-rankings-refresh-failed");
    errNotice.setAttribute("style", "font-size:12px;color:var(--accent-orange);");
    errWrap.append(errNotice);
    body.append(errWrap);
    return;
  }
  if (!addon.data.alive || options.renders.get(body) !== token || !isJournalPaneItemCurrent(body, item))
    return;

  body.style.cssText = "padding:0;margin:0;box-sizing:border-box;";
  ensureJournalPaneStyles(doc || body.ownerDocument);

  const issn = String(item.getField("ISSN") || "").trim();
  const rows = item.itemType === "journalArticle"
    ? presentJournalInsights(result, Zotero.locale).map((row, index) => {
        const matchBasis = index === 0 ? result.esiBasis : result.natureBasis;
        return matchBasis === "ISSN" && row.basis && issn
          ? { ...row, basis: getString("journal-insights-match-issn-detail", { args: { issn } }) }
          : row;
      }).filter((_row, index) => isJournalIndexEnabled(index === 0 ? "esi" : "nature"))
    : [];

  const publication = String(item.getField(item.itemType === "conferencePaper" ? "proceedingsTitle" : "publicationTitle") || "").trim();
  const extraText = String(item.getField("extra") || "");
  const rankings = journalRankingRows(extraText, item, getPref("easyscholar.showFieldProvenance" as any, true) !== false);
  const savedESI = rankings.find(row => row.key === "esi");
  if (isJournalIndexEnabled("esi") && rows.length && savedESI && !result.categories.length) {
    rows[0] = { ...rows[0], value: savedESI.value, matched: true, basis: "", source: getString("journal-insights-saved-source") };
  }
  const matchBases = [...new Set(rows.map(row => row.basis).filter(Boolean))];
  const sciRanking = rankings.find(row => row.key === "sci" && isEasyScholarFieldEnabled(row.key));
  const hasIndexResults = rows.length > 0 || Boolean(sciRanking);
  const displayedRankings = rankings.filter(row => row.key !== "sci" && isEasyScholarFieldEnabled(row.key) && (item.itemType !== "journalArticle" || row.key !== "esi"));

  const evidence: Record<string, string> = {};
  const showSavedESI = isJournalIndexEnabled("esi") && (result.esiSource === "saved" || !result.categories.length);
  for (const row of [...displayedRankings, sciRanking, showSavedESI && savedESI]) {
    if (row && row.evidence)
      evidence[row.key] = `${getString(row.labelID as any)} · ${rankingEvidenceText(row.evidence)}`;
  }
  const itemTitle = String(item.getField("title") || "").trim();
  const headingText = publication || itemTitle || getString("journal-insights-unnamed");
  const badgeKind = extraText.includes("MetaFlow preprint")
    ? "preprint"
    : extraText.includes("MetaFlow revived from")
      ? "revived"
      : "";
  const notices = readEditorialNotices(extraText, item.getField("DOI"));
  const editable = Boolean(supportsRankings(item) && isWritableItem(item));
  const messages = options.queryMessages.get(item.id)?.filter(message => message.message !== getString("journal-rankings-query-complete")) || [];

  const cardCacheKey = computeJournalCardCacheKey({
    evidence,
    locale: String(Zotero.locale || ""),
    itemType: item.itemType,
    headingText,
    badgeKind,
    notices,
    supportsRankings: supportsRankings(item),
    editable,
    messages,
    displayedRankings,
    sciRanking,
    rows,
    matchBases,
    issn,
  });

  // 微秒级内存卡片缓存 (Fragment Cache)：同刊或未变条目切换直接克隆 DOM 模板，仅挂载当前条目交互句柄
  let container = getCachedJournalCardClone(doc, cardCacheKey);
  if (!container) {
    container = buildJournalCardTemplate(doc, {
      evidence,
      item,
      headingText,
      badgeKind,
      notices,
      hasIndexResults,
      messages,
      displayedRankings,
      sciRanking,
      rows,
      matchBases,
      issn,
    });
    storeCachedJournalCardTemplate(doc, cardCacheKey, container);
  }

  await appendJournalCycleSummary(doc, container, item, publication, () =>
    Boolean(addon.data.alive && options.renders.get(body) === token && isJournalPaneItemCurrent(body, item)));
  if (!addon.data.alive || options.renders.get(body) !== token || !isJournalPaneItemCurrent(body, item))
    return;
  const actionGroup = container.querySelector<HTMLElement>("[data-journal-actions='true']");
  if (actionGroup) {
    actionGroup.replaceChildren();
    if (editable)
      actionGroup.append(setupRefreshButton(doc, item));
    actionGroup.append(setupShareButton(doc, { publication, displayedRankings, sciRanking, rows, matchBases, issn }));
  }
  for (const noticeLink of container.querySelectorAll<HTMLAnchorElement>("[data-editorial-notice-link='true']")) {
    noticeLink.addEventListener("click", (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      Zotero.launchURL(noticeLink.href);
    });
  }
  container.setAttribute("data-card-cache-key", cardCacheKey);
  container.setAttribute("data-card-item-id", String(item.id));
  body.replaceChildren(container);
}

function buildJournalCardTemplate(
  doc: Document,
  data: {
    evidence: Record<string, string>;
    item: Zotero.Item;
    headingText: string;
    badgeKind: string;
    notices: EditorialNotice[];
    hasIndexResults: boolean;
    messages: { level?: string; message: string }[];
    displayedRankings: { key: string; labelID: string; value: string }[];
    sciRanking?: { key: string; labelID: string; value: string };
    rows: { label: string; value: string; matched?: boolean; basis?: string; source: string; warning?: string }[];
    matchBases: string[];
    issn: string;
  },
): HTMLElement {
  const { item, headingText, badgeKind, notices, hasIndexResults, messages, displayedRankings, sciRanking, rows, matchBases, issn } = data;
  const text = (tag: string, value: string, style = "") => {
    const node = doc.createElementNS("http://www.w3.org/1999/xhtml", tag);
    node.textContent = value;
    node.setAttribute("style", style);
    return node;
  };
  const container = doc.createElementNS("http://www.w3.org/1999/xhtml", "div") as HTMLElement;
  container.className = "metaref-journal-pane-wrap";

  const headerRow = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  headerRow.setAttribute("style", "display:flex;align-items:center;justify-content:space-between;margin:0 0 12px;gap:8px;");
  const journalTitle = text("h2", headingText, "font-size:14px;font-weight:600;margin:0;line-height:1.5;white-space:pre-wrap;flex:1;min-width:0;");
  journalTitle.setAttribute("data-journal-title", "true");

  if (badgeKind === "preprint") {
    const badge = text("span", getString("preprint-converted-badge") || "Converted from arXiv", "display:inline-flex;align-items:center;margin-left:8px;font-size:11px;font-weight:600;padding:1px 6px;border-radius:4px;background:color-mix(in srgb, #2e7d32 15%, transparent);color:#2e7d32;border:1px solid color-mix(in srgb, #2e7d32 30%, transparent);vertical-align:middle;");
    journalTitle.append(badge);
  }
  else if (badgeKind === "revived") {
    const badge = text("span", getString("snapshot-revived-badge") || "Revived from Snapshot", "display:inline-flex;align-items:center;margin-left:8px;font-size:11px;font-weight:600;padding:1px 6px;border-radius:4px;background:color-mix(in srgb, var(--accent-blue, #0284c7) 15%, transparent);color:var(--accent-blue, #0284c7);border:1px solid color-mix(in srgb, var(--accent-blue, #0284c7) 30%, transparent);vertical-align:middle;");
    journalTitle.append(badge);
  }

  const actionGroup = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
  actionGroup.setAttribute("data-journal-actions", "true");
  actionGroup.setAttribute("style", "display:inline-flex;align-items:center;gap:6px;flex-shrink:0;");
  headerRow.append(journalTitle, actionGroup);
  container.append(headerRow);

  for (const { kind: noticeKind, doi: noticeDOI } of notices) {
    const color = noticeKind === "retracted" ? "#c62828" : "#d97706";
    const banner = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
    banner.setAttribute("data-editorial-notice", noticeKind);
    banner.setAttribute("role", "alert");
    banner.setAttribute("style", `display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 12px;padding:6px 10px;border-radius:6px;font-size:12px;font-weight:600;background:color-mix(in srgb, ${color} 12%, transparent);color:${color};border:1px solid color-mix(in srgb, ${color} 28%, transparent);`);
    const labelID = noticeKind === "retracted" ? "editorial-notice-retracted" : noticeKind === "concern" ? "editorial-notice-concern" : "editorial-notice-correction";
    banner.append(text("span", getString(labelID)));
    if (noticeDOI) {
      const link = doc.createElementNS("http://www.w3.org/1999/xhtml", "a") as HTMLAnchorElement;
      link.setAttribute("data-editorial-notice-link", "true");
      link.textContent = noticeDOI;
      link.href = `https://doi.org/${noticeDOI}`;
      link.setAttribute("style", `color:${color};text-decoration:underline;font-family:ui-monospace,monospace;font-size:11px;flex-shrink:0;`);
      banner.append(link);
    }
    container.append(banner);
  }

  if (supportsRankings(item) || hasIndexResults) {
    const rankingSection = text("section", "", "margin:0;");
    rankingSection.setAttribute("title", getString("journal-rankings-saved-note"));
    rankingSection.setAttribute("data-journal-rankings", "true");
    rankingSection.append(text("h3", getString("journal-rankings-heading"), "font-size:14px;margin:0 0 12px;font-weight:600;"));
    if (messages.length) {
      const status = text("div", "", "font-size:12px;margin-bottom:10px;");
      status.setAttribute("data-journal-update-status", "true");
      status.setAttribute("role", "status");
      for (const message of messages)
        status.append(text("div", message.message, `color:${message.level === "warning" || message.level === "error" ? "var(--accent-orange)" : "var(--fill-secondary)"};`));
      rankingSection.append(status);
    }
    if (displayedRankings.length) {
      const fields = text("dl", "", "margin:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:12px 24px;");
      for (const ranking of displayedRankings) {
        const label = text("dt", getString(ranking.labelID as any), "margin:0;font-size:13px;color:var(--fill-secondary);");
        const value = text("dd", ranking.value, "margin:0;min-width:0;font-size:14px;font-weight:600;white-space:pre-wrap;text-align:right;");
        value.setAttribute("data-journal-ranking", ranking.key);
        if (data.evidence[ranking.key])
          value.setAttribute("title", data.evidence[ranking.key]);
        fields.append(label, value);
      }
      rankingSection.append(fields);
    }
    else {
      rankingSection.append(text("div", getString("journal-rankings-empty"), "font-size:12px;color:var(--fill-secondary);"));
    }
    container.append(rankingSection);
  }

  const indexSection = text("section", "", "margin-top:16px;padding-top:12px;border-top:1px solid var(--fill-quinary);");
  indexSection.setAttribute("data-journal-indexes", "true");
  if (hasIndexResults)
    indexSection.append(text("h3", getString("journal-indexing-heading"), "font-size:14px;margin:0 0 12px;font-weight:600;"));
  const results = text("dl", "", "margin:0;display:grid;gap:12px;");
  if (sciRanking) {
    const node = text("div", "", "display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);column-gap:24px;align-items:baseline;");
    const value = text("dd", sciRanking.value, "margin:0;min-width:0;font-size:14px;font-weight:600;text-align:right;white-space:pre-wrap;");
    value.setAttribute("data-journal-ranking", sciRanking.key);
    if (data.evidence[sciRanking.key])
      value.setAttribute("title", data.evidence[sciRanking.key]);
    node.append(text("dt", getString(sciRanking.labelID as any), "margin:0;font-size:13px;color:var(--fill-secondary);"), value);
    results.append(node);
  }
  for (const row of rows) {
    const node = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
    node.setAttribute("data-journal-result", row.label);
    node.setAttribute("style", "display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);column-gap:24px;align-items:baseline;");
    const value = text("dd", "", "margin:0;min-width:0;text-align:right;");
    value.append(text("div", row.value, row.matched ? "font-size:14px;font-weight:600;" : "font-size:13px;color:var(--fill-secondary);"));
    node.append(text("dt", row.label, "margin:0;font-size:13px;color:var(--fill-secondary);"), value);
    if (row.warning)
      node.append(text("div", row.warning, "grid-column:1 / -1;font-size:12px;line-height:1.6;color:var(--accent-orange);margin-top:4px;"));
    results.append(node);
  }
  if (hasIndexResults)
    indexSection.append(results);
  if (matchBases.length) {
    const basis = text("div", "", "font-size:12px;color:var(--fill-secondary);margin-top:12px;min-width:0;");
    basis.setAttribute("data-journal-shared-basis", "true");
    for (const matchBasis of matchBases) {
      const line = text("div", "", "display:flex;gap:16px;align-items:baseline;white-space:nowrap;overflow:hidden;line-height:1.6;");
      line.setAttribute("title", matchBasis);
      if (issn && matchBasis === getString("journal-insights-match-issn-detail", { args: { issn } })) {
        line.append(text("span", getString("journal-insights-match-detail", { args: { basis: getString("journal-insights-basis-ISSN") } }), "flex-shrink:0;"));
        const number = text("span", issn, "flex:1;min-width:0;text-align:right;overflow:hidden;text-overflow:ellipsis;");
        number.setAttribute("data-journal-issn", "true");
        line.append(number);
      }
      else {
        line.append(text("span", matchBasis, "min-width:0;overflow:hidden;text-overflow:ellipsis;"));
      }
      basis.append(line);
    }
    indexSection.append(basis);
  }
  const sources = text("details", "", "margin-top:14px;font-size:12px;color:var(--fill-secondary);line-height:1.6;");
  sources.setAttribute("data-journal-sources", "true");
  sources.append(text("summary", getString("journal-insights-source"), "cursor:pointer;"), ...rows.map(row => text("div", row.source, "margin-top:4px;")));
  const note = text("div", getString("journal-insights-scope-note"), "margin-top:8px;");
  note.setAttribute("title", getString("journal-insights-boundary"));
  sources.append(note);
  if (rows.length)
    indexSection.append(sources);
  if (hasIndexResults)
    container.append(indexSection);
  appendRankingEvidence(doc, container, data.evidence);
  return container;
}
