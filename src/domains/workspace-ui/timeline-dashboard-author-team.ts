import type { PreparedAuthorPaper } from "../../services/authors/analysis-identities";
import type { ResearchTeamIdentityGroup } from "../../services/authors/research-team";
import type { AuthorPaperInput, AuthorStatRow } from "../../services/publication-timeline/author-stats-types";
import {
  analyzeResearchTeams,
  buildResearchTeamCSV,
  buildResearchTeamMarkdown,
  formatIdentityLabel,
  sanitizeTeamExportFileName,
} from "../../services/authors/research-team";
import { add, t } from "../../services/publication-timeline/timeline-view";

const INITIAL_PEER_LIMIT = 8;

async function copyText(owner: Window | null, text: string): Promise<void> {
  const win = owner as any;
  const helper = win?.Cc?.["@mozilla.org/widget/clipboardhelper;1"]?.getService?.(win?.Ci?.nsIClipboardHelper);
  if (helper?.copyString) {
    helper.copyString(text);
    return;
  }
  if (owner?.navigator?.clipboard?.writeText) {
    await owner.navigator.clipboard.writeText(text);
    return;
  }
  throw new Error("clipboard-unavailable");
}

function resolveChromeUtils(owner: Window | null): { importESModule?: (url: string) => any } | null {
  const fromOwner = (owner as any)?.ChromeUtils;
  if (fromOwner?.importESModule)
    return fromOwner;
  const fromGlobal = typeof ChromeUtils !== "undefined" ? ChromeUtils : null;
  return fromGlobal && typeof (fromGlobal as any).importESModule === "function" ? (fromGlobal as any) : null;
}

function renderCollaboratorsPane(
  parent: HTMLElement,
  author: AuthorStatRow,
  team: ResearchTeamIdentityGroup,
  drill: (keys: string[], label: string) => void,
) {
  const pane = add(parent, "div", "author-team-pane");
  const head = add(pane, "div", "author-detail-box-head");
  add(head, "span", "author-detail-box-title", t("teamPartners"));
  add(head, "span", "muted", `${t("teamSustained")} ${team.stats.sustainedCollaborators} / ${team.stats.uniqueCollaborators}`);

  if (!team.peers.length) {
    add(pane, "p", "muted", t("authorDetailCollabEmpty"));
    return;
  }

  let limit = INITIAL_PEER_LIMIT;
  const list = add(pane, "div", "author-team-list");
  const foot = add(pane, "div", "author-group-foot");

  const draw = () => {
    list.replaceChildren();
    foot.replaceChildren();
    for (const peer of team.peers.slice(0, limit)) {
      const btn = add(list, "button", "author-team-row");
      btn.type = "button";
      const top = add(btn, "div", "author-team-row-top");
      const nameWrap = add(top, "span", "author-team-row-name");
      add(nameWrap, "strong", "", peer.displayName);
      if (peer.identity)
        add(nameWrap, "span", "author-badge author-badge-verified", formatIdentityLabel(peer.identity, peer.identityKind));
      if (peer.isSustained)
        add(top, "span", "author-badge author-badge-verified", `${t("teamRun")} ${peer.longestRunYears} ${t("yearUnit")}`);
      add(top, "span", "pill-count", `n = ${peer.sharedPapers}`);

      const yearsText = peer.years.length ? peer.years.join(", ") : t("teamUndated");
      const parts = [yearsText];
      if (!peer.isSustained && peer.longestRunYears > 0)
        parts.push(`${t("teamRun")} ${peer.longestRunYears} ${t("yearUnit")}`);
      if (peer.sharedAffiliations.length)
        parts.push(`${t("teamSharedAff")}: ${peer.sharedAffiliations.join(", ")}`);
      add(btn, "span", "author-team-row-sub", parts.join(" · "));
      btn.onclick = () => drill(peer.itemKeys, `${author.displayName} × ${peer.displayName}`);
    }
    if (team.peers.length > limit) {
      const more = add(foot, "button", "author-view-btn", `${t("more")} (${limit} / ${team.peers.length})`);
      more.type = "button";
      more.onclick = () => {
        limit += INITIAL_PEER_LIMIT;
        draw();
      };
    }
  };
  draw();
}

function renderAnnualTopicsPane(
  parent: HTMLElement,
  author: AuthorStatRow,
  team: ResearchTeamIdentityGroup,
  drill: (keys: string[], label: string) => void,
) {
  const pane = add(parent, "div", "author-team-pane");
  const head = add(pane, "div", "author-detail-box-head");
  add(head, "span", "author-detail-box-title", t("teamAnnual"));
  if (team.stats.firstYear && team.stats.latestYear) {
    const span = team.stats.firstYear === team.stats.latestYear ? team.stats.firstYear : `${team.stats.firstYear}–${team.stats.latestYear}`;
    add(head, "span", "muted", span);
  }

  if (team.topicShift && (team.topicShift.stableTerms.length || team.topicShift.recentEmergingTerms.length || team.topicShift.earlierOnlyTerms.length)) {
    const shift = add(pane, "div", "author-team-shift");
    add(shift, "span", "author-detail-box-title", t("teamTopicShift"));
    if (team.topicShift.stableTerms.length)
      add(shift, "span", "muted", `${t("teamStableTerms")}: ${team.topicShift.stableTerms.map(x => `${x.term} (${x.years}${t("yearUnit")})`).join(", ")}`);
    if (team.topicShift.recentEmergingTerms.length)
      add(shift, "span", "muted", `${t("teamNewTerms")}: ${team.topicShift.recentEmergingTerms.join(", ")}`);
    if (team.topicShift.earlierOnlyTerms.length)
      add(shift, "span", "muted", `${t("teamEarlierTerms")}: ${team.topicShift.earlierOnlyTerms.join(", ")}`);
  }

  const list = add(pane, "div", "author-team-list");
  for (const row of team.annual) {
    const btn = add(list, "button", "author-team-row");
    btn.type = "button";
    const top = add(btn, "div", "author-team-row-top");
    add(top, "strong", "", row.year);
    add(top, "span", "pill-count", `n = ${row.paperCount}`);
    if (row.collaboratorCount > 0)
      add(top, "span", "muted", `${t("teamReturning")} ${row.returningCollaboratorCount} / ${row.collaboratorCount}`);

    if (row.terms.length) {
      const emergingSet = new Set(row.emergingTerms);
      const chips = add(btn, "div", "author-team-tags");
      for (const term of row.terms) {
        const isNew = emergingSet.has(term.term);
        add(chips, "span", isNew ? "author-team-chip author-team-chip-new" : "author-team-chip", `${isNew ? "+" : ""}${term.term} ×${term.count}`);
      }
    }
    else {
      add(btn, "span", "author-team-row-sub", t("teamNoTitles"));
    }

    if (row.affiliations.length)
      add(btn, "span", "author-team-row-sub", row.affiliations.join(" · "));
    btn.onclick = () => drill(row.itemKeys, `${author.displayName} · ${row.year}`);
  }

  if (team.undatedItemKeys.length) {
    const undated = add(list, "button", "author-team-row");
    undated.type = "button";
    const top = add(undated, "div", "author-team-row-top");
    add(top, "strong", "", t("teamUndated"));
    add(top, "span", "pill-count", `n = ${team.undatedItemKeys.length}`);
    undated.onclick = () => drill(team.undatedItemKeys, `${author.displayName} · ${t("teamUndated")}`);
  }
}

export function renderResearchTeam(
  parent: HTMLElement,
  author: AuthorStatRow,
  inputs: readonly AuthorPaperInput[],
  includeAdvisor: boolean,
  drill: (keys: string[], label: string) => void,
  evidence?: ReadonlyMap<string, PreparedAuthorPaper>,
) {
  const box = add(parent, "div", "author-detail-box author-team-box");
  const head = add(box, "div", "author-detail-box-head");
  add(head, "span", "author-detail-box-title", t("teamTitle"));

  const keys = new Set(author.itemKeys);
  const analysis = analyzeResearchTeams(author.key, inputs.filter(p => keys.has(p.itemKey)), {
    includeThesisAdvisor: includeAdvisor,
    evidence,
    authorName: author.displayName,
  });

  const actions = add(head, "div", "author-actions author-team-actions");
  const copyBtn = add(actions, "button", "author-view-btn", t("teamCopy"));
  copyBtn.type = "button";
  copyBtn.disabled = !analysis.groups.length;
  copyBtn.onclick = async () => {
    copyBtn.disabled = true;
    try {
      await copyText(parent.ownerDocument?.defaultView ?? null, buildResearchTeamMarkdown(author.displayName, analysis));
      if (copyBtn.isConnected)
        copyBtn.textContent = t("teamCopied");
    }
    catch {
      if (copyBtn.isConnected)
        copyBtn.textContent = t("teamError");
    }
    finally {
      if (copyBtn.isConnected)
        copyBtn.disabled = false;
    }
  };

  const save = add(actions, "button", "author-view-btn", t("teamExport"));
  save.type = "button";
  save.disabled = !analysis.groups.length;
  save.onclick = async () => {
    save.disabled = true;
    try {
      const owner = parent.ownerDocument?.defaultView ?? null;
      const cu = resolveChromeUtils(owner);
      if (!owner || !cu?.importESModule)
        throw new Error("filepicker-unavailable");
      const { FilePicker } = cu.importESModule("chrome://zotero/content/modules/filePicker.mjs");
      const picker = new FilePicker();
      picker.init(owner, t("teamExport"), picker.modeSave ?? 1);
      picker.appendFilter("CSV", "*.csv");
      picker.defaultString = sanitizeTeamExportFileName(author.displayName);
      const rv = await picker.show();
      if ((rv === picker.returnOK || rv === picker.returnReplace) && picker.file) {
        await Zotero.File.putContentsAsync(picker.file, `\uFEFF${buildResearchTeamCSV(author.displayName, analysis)}`);
        if (save.isConnected)
          save.textContent = t("saved");
      }
    }
    catch {
      if (save.isConnected)
        save.textContent = t("teamError");
    }
    finally {
      if (save.isConnected)
        save.disabled = false;
    }
  };

  add(box, "div", "muted author-team-note", t("teamEvidence"));

  const cov = analysis.coverage;
  const meta = add(box, "div", "author-detail-badges author-team-meta");
  add(meta, "span", cov.identifiedPapers > 0 ? "author-badge author-badge-verified" : "author-badge author-badge-warn", `${t("teamCoverage")} ${cov.identifiedPapers} / ${cov.totalPapers}`);
  add(meta, "span", "author-badge", `${t("teamTitled")} ${cov.titledPapers} / ${cov.totalPapers}`);
  add(meta, "span", "author-badge", `${t("teamAffiliated")} ${cov.affiliatedPapers} / ${cov.totalPapers}`);

  if (cov.hasConflictingVerifiedIds)
    add(box, "span", "author-badge author-badge-warn", t("teamConflict"));
  else if (cov.hasIdentitySplit)
    add(box, "span", "author-badge author-badge-warn", t("teamSplit"));
  else if (cov.totalPapers > 0 && cov.identifiedPapers === 0)
    add(box, "span", "author-badge author-badge-warn", t("teamNameOnlyWarn"));

  if (!analysis.groups.length) {
    add(box, "p", "muted", t("teamEmpty"));
    return;
  }

  for (const team of analysis.groups) {
    const group = add(box, "details", "author-team-group");
    group.open = analysis.groups.length === 1;
    const idLabel = formatIdentityLabel(team.identity, team.identityKind, t("teamNameOnly"));
    const span = team.stats.firstYear && team.stats.latestYear
      ? (team.stats.firstYear === team.stats.latestYear ? team.stats.firstYear : `${team.stats.firstYear}–${team.stats.latestYear}`)
      : t("teamUndated");
    const summary = add(group, "summary", "author-team-summary");
    add(summary, "span", team.identityKind === "name-only" ? "author-badge author-badge-warn" : "author-badge author-badge-verified", idLabel);
    add(summary, "span", "author-detail-box-title", `${team.stats.paperCount} ${t("authorColTotal")} · ${span}`);
    if (team.stats.maxConsecutiveRunYears > 0)
      add(summary, "span", "muted", `${t("teamMaxRun")} ${team.stats.maxConsecutiveRunYears} ${t("yearUnit")}`);

    const inner = add(group, "div", "author-team-body");
    const strip = add(inner, "div", "author-detail-box-head");
    const allBtn = add(strip, "button", "author-view-btn author-view-primary", `${t("authorDetailAllPapers")} (${team.stats.paperCount})`);
    allBtn.type = "button";
    allBtn.onclick = () => drill(team.records.map(r => r.itemKey), `${author.displayName} · ${idLabel}`);
    add(strip, "span", "muted", `${t("authorDetailShared")} ${team.stats.collaborativePapers} · ${t("authorDetailSolo")} ${team.stats.soloPapers}`);

    const grid = add(inner, "div", "author-team-grid");
    renderCollaboratorsPane(grid, author, team, drill);
    renderAnnualTopicsPane(grid, author, team, drill);
  }
}
