import type { AuthorLookupProvider } from "../../services/authors/author-lookup";
import type { AuthorProfile } from "../../services/authors/author-profile";
import type { AuthorStatRow } from "../../services/publication-timeline/author-stats";
import { buildAuthorLookupURL } from "../../services/authors/author-lookup";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { renderProfileEvidence } from "./timeline-dashboard-author-evidence";
import { renderBoxPlot } from "./timeline-dashboard-charts";

export interface AuthorDetailRenderOptions {
  author: AuthorStatRow | null;
  profile?: AuthorProfile;
  totalAuthors: number;
  providers: readonly AuthorLookupProvider[];
  labelMap: Record<AuthorLookupProvider, string>;
  days: (v: number | null) => string;
  onDrillKeys: (keys: string[], label: string) => void;
  onClose?: () => void;
  onResetFilters?: () => void;
  avatarColor: (name: string) => string;
  initials: (name: string) => string;
}

function renderAnnualBreakdown(parent: HTMLElement, author: AuthorStatRow, onDrillKeys: (keys: string[], label: string) => void) {
  const box = add(parent, "div", "author-detail-box");
  const head = add(box, "div", "author-detail-box-head");
  add(head, "span", "author-detail-box-title", t("authorDetailAnnual"));
  add(head, "span", "muted", t("authorDetailAnnualHint"));

  const years = author.annualBreakdown.slice(-12);
  if (!years.length) {
    add(box, "p", "muted", t("authorDetailAnnualEmpty"));
    return;
  }

  const maxTotal = Math.max(1, ...years.map(y => y.total));
  const cols = add(box, "div", "author-annual-cols");
  cols.style.gridTemplateColumns = `repeat(${years.length},minmax(28px,1fr))`;

  for (const row of years) {
    const isPeak = author.peakYear === row.year && row.total > 0;
    const btn = add(cols, "button", isPeak ? "author-year-col is-peak" : "author-year-col");
    btn.type = "button";
    const corrNote = row.verifiedCorresponding > 0 ? ` · ${t("authorColCorr")} ${row.verifiedCorresponding}` : "";
    btn.title = `${author.displayName} · ${row.year}: ${row.total} (${t("authorRoleSolo")} ${row.solo} / ${t("authorColFirst")} ${row.firstMulti} / ${t("authorColCo")} ${row.co} / ${t("authorColLast")} ${row.last}${corrNote})`;
    add(btn, "span", "author-year-val", row.verifiedCorresponding > 0 ? `${row.total}✓` : String(row.total));
    const track = add(btn, "div", "author-year-track");
    const stack = add(track, "div", "author-year-stack");
    const totalPct = Math.max(14, Math.round((row.total / maxTotal) * 100));
    stack.style.height = `${totalPct}%`;
    for (const [count, cls] of [[row.solo, "author-seg-solo"], [row.firstMulti, "author-seg-first"], [row.co, "author-seg-co"], [row.last, "author-seg-last"]] as const) {
      if (count > 0) {
        const seg = add(stack, "span", `author-year-seg ${cls}`);
        seg.style.flexGrow = String(count);
      }
    }
    add(btn, "span", "author-year-lbl", row.year.length === 4 ? row.year.slice(-2) : row.year);
    btn.onclick = () => onDrillKeys(row.itemKeys, `${author.displayName} · ${row.year}`);
  }
}

function renderCollaborationAndCycle(
  parent: HTMLElement,
  author: AuthorStatRow,
  days: (v: number | null) => string,
  onDrillKeys: (keys: string[], label: string) => void,
) {
  const box = add(parent, "div", "author-detail-box");
  const head = add(box, "div", "author-detail-box-head");
  add(head, "span", "author-detail-box-title", t("authorDetailCollab"));
  add(head, "span", "muted", `${t("authorDetailUniqueCoauthors")} ${author.uniqueCoauthorCount}`);

  const split = add(box, "div", "author-collab-split");
  const soloPct = author.totalPapers ? Math.round((author.soloPaperCount / author.totalPapers) * 100) : 0;
  const collabPct = author.totalPapers ? 100 - soloPct : 0;
  const bar = add(split, "div", "author-collab-bar");
  if (author.collaborativePaperCount > 0)
    add(bar, "span", "author-seg author-seg-last").style.width = `${collabPct}%`;
  if (author.soloPaperCount > 0)
    add(bar, "span", "author-seg author-seg-solo").style.width = `${soloPct}%`;
  add(split, "span", "muted", `${t("authorDetailShared")} ${author.collaborativePaperCount} (${collabPct}%) · ${t("authorDetailSolo")} ${author.soloPaperCount} (${soloPct}%)`);

  const topPeers = author.topCoauthors.slice(0, 5);
  if (!topPeers.length) {
    add(box, "p", "muted", t("authorDetailCollabEmpty"));
  }
  else {
    const list = add(box, "div", "author-collab-list");
    const maxShared = Math.max(1, topPeers[0].sharedPapers);
    for (const peer of topPeers) {
      const btn = add(list, "button", "author-collab-row");
      btn.type = "button";
      btn.title = `${author.displayName} × ${peer.displayName}: ${peer.sharedPapers}`;
      add(btn, "span", "author-collab-name", peer.displayName);
      const track = add(btn, "span", "author-collab-track");
      add(track, "span", "author-collab-fill").style.width = `${Math.max(8, Math.round((peer.sharedPapers / maxShared) * 100))}%`;
      add(btn, "span", "author-bar-count", String(peer.sharedPapers));
      btn.onclick = () => onDrillKeys(peer.itemKeys, `${author.displayName} × ${peer.displayName}`);
    }
  }

  if (!author.cycleCount)
    return;
  const cycleBox = add(box, "div", "author-cycle-box");
  const cHead = add(cycleBox, "div", "author-detail-box-head");
  add(cHead, "span", "author-detail-box-title", t("authorDetailCycle"));
  add(cHead, "span", "muted", `n = ${author.cycleCount} / ${author.totalPapers}`);

  const pills = add(cycleBox, "div", "author-cycle-pills");
  if (author.cycleCount > 0 && author.medianCycleDays !== null) {
    add(pills, "span", "author-badge author-badge-verified", `${t("median")} ${days(author.medianCycleDays)}`);
    if (author.cycleCount >= 4 && author.q1CycleDays !== null && author.q3CycleDays !== null)
      add(pills, "span", "author-badge", `${t("authorExactIqr")} ${author.q1CycleDays}–${author.q3CycleDays} (${author.iqrCycleDays ?? 0})`);
  }
  else {
    add(pills, "span", "author-badge author-badge-warn", t("authorDetailCycleEmpty"));
  }
  if (author.fallbackCycleCount > 0)
    add(pills, "span", "author-badge author-badge-warn", `${t("authorFallbackExcluded")} ${author.fallbackCycleCount}`);
  if (author.missingCycleCount > 0)
    add(pills, "span", "author-badge", `${t("authorMissingCycle")} ${author.missingCycleCount}`);

  if (author.cycleCount >= 4) {
    renderBoxPlot(cycleBox, {
      n: author.cycleCount,
      min: author.fastestCycleDays,
      q1: author.q1CycleDays,
      median: author.medianCycleDays,
      q3: author.q3CycleDays,
      max: author.slowestCycleDays,
    });
  }
}

export function renderAuthorDetailCard(container: HTMLElement, options: AuthorDetailRenderOptions) {
  container.replaceChildren();
  const { author, totalAuthors, providers, labelMap, days, onDrillKeys, onClose, onResetFilters, avatarColor, initials } = options;

  if (!author) {
    const empty = add(container, "div", "author-empty-box");
    add(empty, "span", "muted", totalAuthors > 0 ? t("authorNoMatch") : t("authorEmpty"));
    if (totalAuthors > 0 && onResetFilters) {
      const reset = add(empty, "button", "author-view-btn author-view-primary", t("authorResetFilters"));
      reset.type = "button";
      reset.onclick = onResetFilters;
    }
    return;
  }

  const head = add(container, "div", "author-detail-head");
  const idWrap = add(head, "div", "author-detail-id");
  const lookupName = author.key.includes("##") ? author.displayName.slice(0, author.displayName.lastIndexOf(" · ")) : author.displayName;
  const avatar = add(idWrap, "span", "author-detail-avatar", initials(lookupName));
  avatar.style.background = avatarColor(author.displayName);

  const meta = add(idWrap, "div", "author-detail-meta");
  const nameRow = add(meta, "div", "author-detail-name-row");
  add(nameRow, "span", "author-detail-name", lookupName);
  add(nameRow, "span", "pill-count", `${t("authorColTotal")} ${author.totalPapers} · ${t("authorCreditFracShort")} ${author.fractionalPapers}`);
  if (author.verifiedOrcid) {
    const orcidBtn = add(nameRow, "button", "author-badge author-badge-verified author-badge-btn", `ORCID ${author.verifiedOrcid}`);
    orcidBtn.type = "button";
    orcidBtn.onclick = () => {
      const url = buildAuthorLookupURL("orcid", lookupName, author.verifiedOrcid || undefined);
      if (url)
        Zotero.launchURL?.(url);
    };
  }

  const alex = options.profile?.openAlexId;
  if (alex) {
    const link = add(nameRow, "button", "author-badge author-badge-btn", `OpenAlex ${alex}`);
    link.type = "button";
    link.onclick = () => Zotero.launchURL?.(`https://openalex.org/${alex}`);
  }
  const badges = add(meta, "div", "author-detail-badges");
  for (const [role, count] of [["authorRoleSolo", author.soloPaperCount], ["authorColFirst", author.firstMultiAuthorCount], ["authorColCo", author.coAuthorCount], ["authorColLast", author.lastAuthorCount]] as const) {
    if (count)
      add(badges, "span", "author-badge", `${t(role)} ${count}`);
  }
  if (author.verifiedCorrespondingCount > 0)
    add(badges, "span", "author-badge author-badge-verified", `${t("authorDetailVerified")} ${author.verifiedCorrespondingCount} / ${author.totalPapers}`);

  const actions = add(head, "div", "author-actions");
  for (const prov of providers) {
    if ((prov === "orcid" && author.verifiedOrcid) || (prov === "openalex" && alex))
      continue;
    const btn = add(actions, "button", "author-view-btn", labelMap[prov]);
    btn.type = "button";
    btn.onclick = () => {
      const url = buildAuthorLookupURL(prov, lookupName, prov === "orcid" ? (author.verifiedOrcid || undefined) : undefined);
      if (url)
        Zotero.launchURL?.(url);
    };
  }
  if (author.verifiedCorrespondingCount > 0) {
    const corrBtn = add(actions, "button", "author-view-btn", `${t("authorDetailCorrPapers")} (${author.verifiedCorrespondingCount})`);
    corrBtn.type = "button";
    corrBtn.onclick = () => onDrillKeys(author.verifiedCorrespondingItemKeys, `${author.displayName} · ${t("authorColCorr")}`);
  }
  const allBtn = add(actions, "button", "author-view-btn", `${t("authorDetailAllPapers")} (${author.totalPapers})`);
  allBtn.type = "button";
  allBtn.onclick = () => onDrillKeys(author.itemKeys, author.displayName);
  if (onClose) {
    const closeBtn = add(actions, "button", "author-view-btn author-detail-close", t("authorDetailClose"));
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", t("authorDetailClose"));
    closeBtn.onclick = onClose;
  }

  if (options.profile)
    renderProfileEvidence(container, author, options.profile, onDrillKeys);
  const grid = add(container, "div", "author-detail-grid");
  if (author.annualBreakdown.length > 1)
    renderAnnualBreakdown(grid, author, onDrillKeys);
  if (author.uniqueCoauthorCount || author.cycleCount)
    renderCollaborationAndCycle(grid, author, days, onDrillKeys);
}
