import type {
  AuthorCreditMode,
  AuthorStatRow,
  InstitutionComparisonSummary,
  JournalComparisonSummary,
} from "../../services/publication-timeline/author-stats-types";
import { computeAnnualHeatmapMatrix } from "../../services/publication-timeline/author-group-stats";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { bylineLabel, foldAuthorText } from "./author-filter";
import { avatarColor, initials } from "./timeline-dashboard-author-panels";

function heatLevel(count: number, maxCount: number): string {
  if (!count)
    return "0";
  const ratio = count / Math.max(1, maxCount);
  return ratio >= 0.75 ? "4" : ratio >= 0.5 ? "3" : ratio >= 0.25 ? "2" : "1";
}

function fmtCredit(value: number, mode: AuthorCreditMode): string {
  return mode === "fractional" ? value.toFixed(2).replace(/\.?0+$/, "") : String(value);
}

export function renderMultiAuthorHeatmap(
  container: HTMLElement,
  authors: readonly AuthorStatRow[],
  options: {
    selectedAuthorKey: string | null;
    creditMode: AuthorCreditMode;
    limit: number;
    onShowMore?: () => void;
    onToggleAuthor: (author: AuthorStatRow) => void;
    onDrillKeys: (keys: string[], label: string) => void;
  },
) {
  container.replaceChildren();
  const visible = authors.slice(0, options.limit);
  const matrix = computeAnnualHeatmapMatrix(authors, 12);
  if (!authors.length) {
    add(container, "p", "muted", t("authorNoMatch"));
    return;
  }
  if (!matrix.years.length) {
    add(container, "p", "muted", t("authorDetailAnnualEmpty"));
    if (matrix.missingYearPaperCount > 0) {
      const btn = add(container, "button", "author-cov-link", `${t("authorMissingYear")} (${matrix.missingYearPaperCount})`);
      btn.type = "button";
      btn.onclick = () => options.onDrillKeys(matrix.missingYearItemKeys, t("authorMissingYear"));
    }
    return;
  }

  const wrap = add(container, "div", "author-heat-wrap");
  const table = add(wrap, "table", "author-heat-table");
  const thead = add(table, "thead", "");
  const hRow = add(thead, "tr", "");
  add(hRow, "th", "author-heat-name-col", t("authorColName"));
  for (const year of matrix.years) {
    const th = add(hRow, "th", "author-heat-yr-col", year);
    th.title = year;
  }
  add(hRow, "th", "author-num", options.creditMode === "fractional" ? t("authorCreditFracShort") : t("authorColTotal"));

  const tbody = add(table, "tbody", "");
  const totalTr = add(tbody, "tr", "author-heat-total-row");
  add(totalTr, "th", "author-heat-name-col", t("authorHeatmapYearTotals"));
  for (const yt of matrix.yearTotals) {
    const td = add(totalTr, "td", "author-heat-td");
    const btn = add(td, "button", "author-heat-total-btn", String(yt.uniquePaperCount));
    btn.type = "button";
    btn.disabled = yt.uniquePaperCount === 0;
    btn.setAttribute("aria-label", `${t("authorHeatmapYearTotals")} · ${yt.year}: ${yt.uniquePaperCount}`);
    btn.title = `${t("authorHeatmapYearTotals")} · ${yt.year}: ${yt.uniquePaperCount} ${t("authorColTotal")}`;
    btn.onclick = () => options.onDrillKeys(yt.itemKeys, `${t("authorHeatmapYearTotals")} · ${yt.year}`);
  }
  const allUnique = new Set(authors.flatMap(a => a.itemKeys));
  add(totalTr, "td", "author-num author-heat-sum", String(allUnique.size));

  for (const author of visible) {
    const isSelected = author.key === options.selectedAuthorKey;
    const tr = add(tbody, "tr", isSelected ? "is-selected" : "");
    const nameTd = add(tr, "td", "author-heat-name-col");
    const nameBtn = add(nameTd, "button", "author-heat-author-btn", bylineLabel(author).compact);
    nameBtn.type = "button";
    nameBtn.setAttribute("aria-expanded", String(isSelected));
    nameBtn.title = `${author.displayName} · ${t("authorDetailInspect")}`;
    nameBtn.onclick = () => options.onToggleAuthor(author);

    const byYear = new Map(author.annualBreakdown.map(b => [b.year, b]));
    for (const year of matrix.years) {
      const td = add(tr, "td", "author-heat-td");
      const bucket = byYear.get(year);
      const count = bucket?.total ?? 0;
      const cell = add(td, "button", "author-heat-cell", count ? String(count) : "");
      cell.type = "button";
      cell.dataset.level = heatLevel(count, matrix.maxCellCount);
      cell.disabled = !count;
      const corrSuffix = bucket && bucket.verifiedCorresponding > 0 ? ` · ${t("authorColCorr")} ${bucket.verifiedCorresponding}` : "";
      const tip = count && bucket
        ? `${author.displayName} · ${year}: ${count} (${t("authorRoleSolo")} ${bucket.solo} / ${t("authorColFirst")} ${bucket.firstMulti} / ${t("authorColCo")} ${bucket.co} / ${t("authorColLast")} ${bucket.last}${corrSuffix})`
        : `${author.displayName} · ${year}: 0`;
      cell.title = tip;
      cell.setAttribute("aria-label", tip);
      if (count && bucket)
        cell.onclick = () => options.onDrillKeys(bucket.itemKeys, `${author.displayName} · ${year}`);
    }
    const totalVal = options.creditMode === "fractional" ? author.fractionalPapers : author.totalPapers;
    add(tr, "td", "author-num", fmtCredit(totalVal, options.creditMode));
  }

  const foot = add(container, "div", "author-group-foot");
  if (matrix.missingYearPaperCount > 0) {
    const missBtn = add(foot, "button", "author-cov-link", `${t("authorMissingYear")} (${matrix.missingYearPaperCount})`);
    missBtn.type = "button";
    missBtn.onclick = () => options.onDrillKeys(matrix.missingYearItemKeys, t("authorMissingYear"));
  }
  if (authors.length > options.limit && options.onShowMore) {
    const more = add(foot, "button", "author-view-btn", `${t("more")} (${visible.length} / ${authors.length})`);
    more.type = "button";
    more.onclick = options.onShowMore;
  }
}

export function renderAlignedRoleBars(
  container: HTMLElement,
  authors: readonly AuthorStatRow[],
  options: {
    selectedAuthorKey: string | null;
    creditMode: AuthorCreditMode;
    limit: number;
    onShowMore?: () => void;
    onToggleAuthor: (author: AuthorStatRow) => void;
  },
) {
  container.replaceChildren();
  const visible = authors.slice(0, options.limit);
  if (!visible.length) {
    add(container, "p", "muted", t("authorNoMatch"));
    return;
  }
  const metric = (a: AuthorStatRow) => (options.creditMode === "fractional" ? a.fractionalPapers : a.totalPapers);
  const maxVal = Math.max(0.01, ...visible.map(metric));

  const head = add(container, "div", "author-bar-head");
  add(head, "span", "", "#");
  add(head, "span", "", t("authorColName"));
  add(head, "span", "", t("authorRoleDisjointLabel"));
  add(head, "span", "author-num", t("authorColCorrShort"));
  add(head, "span", "author-num", options.creditMode === "fractional" ? t("authorCreditFracShort") : t("authorColTotal"));

  visible.forEach((author, idx) => {
    const isSelected = author.key === options.selectedAuthorKey;
    const rowBtn = add(container, "button", isSelected ? "author-bar-row is-selected" : "author-bar-row");
    rowBtn.type = "button";
    rowBtn.setAttribute("aria-expanded", String(isSelected));
    const roleTip = `${author.displayName}: ${t("authorRoleSolo")} ${author.soloPaperCount} / ${t("authorColFirst")} ${author.firstMultiAuthorCount} / ${t("authorColCo")} ${author.coAuthorCount} / ${t("authorColLast")} ${author.lastAuthorCount} · ${t("authorColCorr")} ${author.verifiedCorrespondingCount}`;
    rowBtn.title = roleTip;
    rowBtn.setAttribute("aria-label", roleTip);
    add(rowBtn, "span", `author-rank${idx < 3 ? ` author-rank-${idx + 1}` : ""}`, `#${idx + 1}`);
    const nw = add(rowBtn, "span", "author-name-wrap");
    const label = bylineLabel(author);
    add(nw, "span", "author-avatar", initials(label.name)).style.background = avatarColor(author.key);
    add(nw, "span", "author-bar-name", label.compact);

    const track = add(rowBtn, "span", "author-stack-track");
    const scale = (metric(author) / maxVal) * 100;
    const tot = Math.max(1, author.totalPapers);
    const segments: ReadonlyArray<[number, string]> = [
      [author.soloPaperCount, "author-seg-solo"],
      [author.firstMultiAuthorCount, "author-seg-first"],
      [author.coAuthorCount, "author-seg-co"],
      [author.lastAuthorCount, "author-seg-last"],
    ];
    for (const [cnt, cls] of segments) {
      if (cnt > 0)
        add(track, "span", `author-seg ${cls}`).style.width = `${Math.max(2, (cnt / tot) * scale)}%`;
    }

    const corrCell = add(rowBtn, "span", "author-corr-col");
    if (author.verifiedCorrespondingCount > 0)
      add(corrCell, "span", "author-rpill author-rpill-v", `✓${author.verifiedCorrespondingCount}`);
    else
      add(corrCell, "span", "muted", "—");

    add(rowBtn, "span", "author-bar-count", fmtCredit(metric(author), options.creditMode));
    rowBtn.onclick = () => options.onToggleAuthor(author);
  });

  if (authors.length > options.limit && options.onShowMore) {
    const foot = add(container, "div", "author-group-foot");
    const more = add(foot, "button", "author-view-btn", `${t("more")} (${visible.length} / ${authors.length})`);
    more.type = "button";
    more.onclick = options.onShowMore;
  }
}

export function renderInstitutionComparisonPanel(
  container: HTMLElement,
  summary: InstitutionComparisonSummary,
  options: {
    query: string;
    days: (v: number | null) => string;
    onDrillKeys: (keys: string[], label: string) => void;
  },
) {
  container.replaceChildren();
  const cov = add(container, "div", "author-group-cov");
  add(cov, "span", "", `${t("authorInstCoverage")}: ${summary.papersWithKnownInstitution} / ${summary.scopedPapers} (${summary.knownCoveragePct}%) · ${t("authorInstUnknown")} ${summary.papersUnknownInstitution}`);
  add(cov, "span", "muted", t("authorInstSourceNote"));
  if (summary.unknownItemKeys.length) {
    const unkBtn = add(cov, "button", "author-cov-link", `${t("authorInstUnknown")} (${summary.unknownItemKeys.length})`);
    unkBtn.type = "button";
    unkBtn.onclick = () => options.onDrillKeys(summary.unknownItemKeys, t("authorInstUnknown"));
  }

  const q = foldAuthorText(options.query);
  const rows = summary.institutions.filter(r =>
    !q || foldAuthorText(r.name).includes(q) || foldAuthorText(r.countryCode || "").includes(q) || r.topJournals.some(j => foldAuthorText(j.name).includes(q)),
  );
  if (!rows.length) {
    add(container, "p", "muted", summary.institutions.length ? t("authorNoMatch") : t("authorInstEmpty"));
    return;
  }

  const table = add(add(container, "div", "author-table-wrap"), "table", "author-table");
  const hRow = add(add(table, "thead", ""), "tr", "");
  for (const [key, cls] of [
    ["authorInstColName", ""],
    ["authorColTotal", "author-num"],
    ["authorCreditFracShort", "author-num"],
    ["authorTotal", "author-num"],
    ["authorColCorr", "author-num"],
    ["authorColCycle", "author-num"],
    ["authorColYears", "author-num"],
    ["authorColAction", "author-num"],
  ] as const)
    add(hRow, "th", cls, t(key));

  const tbody = add(table, "tbody", "");
  for (const inst of rows.slice(0, 80)) {
    const tr = add(tbody, "tr", "");
    const nameTd = add(tr, "td", "");
    add(nameTd, "span", "", inst.name);
    if (inst.countryCode)
      add(nameTd, "span", "author-badge author-country-badge", inst.countryCode);
    add(tr, "td", "author-num", String(inst.totalPapers));
    add(tr, "td", "author-num", fmtCredit(inst.fractionalPapers, "fractional"));
    add(tr, "td", "author-num", String(inst.authorCount));
    add(tr, "td", "author-num", inst.verifiedCorrespondingPapers > 0 ? String(inst.verifiedCorrespondingPapers) : "—");
    add(tr, "td", "author-num", inst.medianCycleDays !== null ? `${options.days(inst.medianCycleDays)} (n=${inst.cycleCount})` : "—");
    const ySpan = inst.firstYear && inst.latestYear ? (inst.firstYear === inst.latestYear ? inst.firstYear : `${inst.firstYear}–${inst.latestYear}`) : "—";
    add(tr, "td", "author-num", ySpan);
    const btn = add(add(tr, "td", "author-num"), "button", "author-view-btn author-view-primary", t("authorViewPapers"));
    btn.type = "button";
    btn.onclick = () => options.onDrillKeys(inst.itemKeys, inst.name);
  }
}

export function renderJournalComparisonPanel(
  container: HTMLElement,
  summary: JournalComparisonSummary,
  options: {
    query: string;
    days: (v: number | null) => string;
    onDrillKeys: (keys: string[], label: string) => void;
  },
) {
  container.replaceChildren();
  const cov = add(container, "div", "author-group-cov");
  add(cov, "span", "", `${t("authorJournalCoverage")}: ${summary.papersWithKnownJournal} / ${summary.scopedPapers} (${summary.knownCoveragePct}%) · ${t("authorJournalUnknown")} ${summary.papersUnknownJournal}`);
  if (summary.unknownItemKeys.length) {
    const unkBtn = add(cov, "button", "author-cov-link", `${t("authorJournalUnknown")} (${summary.unknownItemKeys.length})`);
    unkBtn.type = "button";
    unkBtn.onclick = () => options.onDrillKeys(summary.unknownItemKeys, t("authorJournalUnknown"));
  }

  const q = foldAuthorText(options.query);
  const rows = summary.journals.filter(r => !q || foldAuthorText(r.name).includes(q));
  if (!rows.length) {
    add(container, "p", "muted", summary.journals.length ? t("authorNoMatch") : t("authorJournalEmpty"));
    return;
  }

  const table = add(add(container, "div", "author-table-wrap"), "table", "author-table");
  const hRow = add(add(table, "thead", ""), "tr", "");
  for (const [key, cls] of [
    ["sort-name", ""],
    ["authorColTotal", "author-num"],
    ["authorTotal", "author-num"],
    ["authorAvg", "author-num"],
    ["coauthorRate", "author-num"],
    ["authorColCorr", "author-num"],
    ["authorColCycle", "author-num"],
    ["authorColYears", "author-num"],
    ["authorColAction", "author-num"],
  ] as const)
    add(hRow, "th", cls, t(key));

  const tbody = add(table, "tbody", "");
  for (const j of rows.slice(0, 80)) {
    const tr = add(tbody, "tr", "");
    add(tr, "td", "author-journal-col", j.name).title = j.name;
    add(tr, "td", "author-num", String(j.totalPapers));
    add(tr, "td", "author-num", String(j.authorCount));
    add(tr, "td", "author-num", String(j.avgAuthorsPerPaper));
    add(tr, "td", "author-num", `${j.collaborationRate}%`);
    add(tr, "td", "author-num", j.verifiedCorrespondingPapers > 0 ? String(j.verifiedCorrespondingPapers) : "—");
    const cycleTd = add(tr, "td", "author-num");
    if (j.medianCycleDays !== null) {
      const iqr = j.cycleCount >= 4 && j.q1CycleDays !== null && j.q3CycleDays !== null ? ` · IQR ${j.q1CycleDays}–${j.q3CycleDays}` : "";
      add(cycleTd, "span", "", options.days(j.medianCycleDays));
      add(cycleTd, "span", "author-cycle-sub", `n=${j.cycleCount}${iqr}`);
    }
    else {
      cycleTd.textContent = "—";
    }
    const ySpan = j.firstYear && j.latestYear ? (j.firstYear === j.latestYear ? j.firstYear : `${j.firstYear}–${j.latestYear}`) : "—";
    add(tr, "td", "author-num", ySpan);
    const btn = add(add(tr, "td", "author-num"), "button", "author-view-btn author-view-primary", t("authorViewPapers"));
    btn.type = "button";
    btn.onclick = () => options.onDrillKeys(j.itemKeys, j.name);
  }
}
