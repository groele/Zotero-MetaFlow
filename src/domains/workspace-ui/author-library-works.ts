import type { PreparedAuthorPaper } from "../../services/authors/analysis-identities";
import type { ScopedAuthorPaper } from "../../services/authors/author-scope-loader";
import type { AuthorPaperInput, AuthorStatRow } from "../../services/publication-timeline/author-stats-types";
import { AuthorSession } from "../../services/authors/author-session";
import { foldWorkText, workSearch } from "../../services/authors/work-search";
import { normalizeDOI } from "../../services/metadata/tool-update-metadata/policy";
import { getPref } from "../../services/preferences/prefs";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { getString } from "../../utils/locale";
import { identityStatus } from "./author-filter";
import { libraryWorksStyle } from "./author-library-style";

export type WorksAuthor = Pick<AuthorStatRow, "key" | "displayName" | "identityEvidence" | "verifiedOrcid" | "itemKeys" | "totalPapers">;
type Paper = AuthorPaperInput & Partial<Pick<ScopedAuthorPaper, "libraryID" | "doi" | "yearSource">>;
interface Work { paper: Paper; kind: "current" | "linked" | "candidate"; byline: string; title?: string; query?: string }
type Evidence = ReadonlyMap<string, PreparedAuthorPaper>;
const pageSize = 20;
const text = (key: string, args: Record<string, string | number> = {}) => getString(`author-library-${key}` as Parameters<typeof getString>[0], { args });
const workYear = (work: Work) => /^[1-9]\d{3}$/.test(work.paper.year) ? work.paper.year : "";
const byYear = (a: Work, b: Work) => workYear(b).localeCompare(workYear(a)) || (a.paper.title || "").localeCompare(b.paper.title || "");

function currentWorks(author: WorksAuthor, evidence: Evidence) {
  const works: Work[] = [];
  for (const key of new Set(author.itemKeys)) {
    const row = evidence.get(key);
    if (!row || row.paper.itemKey !== key)
      continue;
    const byline = row.authors.find(a => a.key === author.key)?.byline || "";
    works.push({ paper: row.paper, kind: "current", byline });
  }
  return works.sort(byYear);
}

// Identity keys may change after the scope expands. Reconcile stable IDs, never
// grant membership from spelling alone, and keep conflicting identifiers apart.
export function matchLibraryWorks(author: WorksAuthor, evidence: Evidence, rows: readonly PreparedAuthorPaper[]) {
  const ev = author.identityEvidence;
  const orcid = ev?.orcid || author.verifiedOrcid;
  const alex = ev?.openAlexId;
  const trusted = identityStatus(author) === "verified";
  const names = new Set([author.key.split("##")[0]]);
  const keys = new Set(author.itemKeys);
  for (const key of keys) {
    const initial = evidence.get(key)?.authors.find(a => a.key === author.key);
    if (initial?.originalKey)
      names.add(initial.originalKey);
  }
  const works: Work[] = [];
  for (const { paper, authors } of rows) {
    const old: Paper | undefined = keys.has(paper.itemKey) ? evidence.get(paper.itemKey)?.paper : undefined;
    if (old && old.libraryID !== (paper as Paper).libraryID)
      continue;
    const sameRecord = old && normalizeDOI(old.doi || "") === normalizeDOI((paper as Paper).doi || "");
    let match: Work | undefined;
    for (const signature of authors) {
      const candidate = signature.identityEvidence;
      if ((orcid && candidate?.orcid && orcid !== candidate.orcid) || (alex && candidate?.openAlexId && alex !== candidate.openAlexId))
        continue;
      const sameID = (orcid && orcid === candidate?.orcid) || (alex && alex === candidate?.openAlexId);
      const sameName = names.has(signature.originalKey || signature.key.split("##")[0]);
      const linked = sameID && trusted && candidate?.status === "verified";
      if (!sameName && !linked)
        continue;
      const kind = sameRecord ? "current" : linked ? "linked" : "candidate";
      match = { paper, kind, byline: signature.byline || signature.displayName };
      if (kind !== "candidate")
        break;
    }
    if (match)
      works.push(match);
  }
  return works.sort(byYear);
}

function liveItem(item: Zotero.Item | false | null | undefined, paper: Paper): item is Zotero.Item {
  return Boolean(item && !item.deleted && item.key === paper.itemKey && item.libraryID === paper.libraryID
    && normalizeDOI(String(item.getField("DOI") || "")) === normalizeDOI(paper.doi || ""));
}

function workTitle(work: Work) {
  if (work.title !== undefined)
    return work.title;
  const { paper } = work;
  work.title = paper.title?.trim() || "";
  if (!work.title && paper.libraryID) {
    try {
      const item = Zotero.Items.getByLibraryAndKey?.(paper.libraryID, paper.itemKey);
      if (liveItem(item, paper))
        work.title = String(item.getField("title") || "").trim();
    }
    catch {
      // An unavailable item can still be identified by its DOI or item key.
    }
  }
  return work.title || (work.title = paper.doi || text("untitled", { key: paper.itemKey }));
}

async function locate(parent: HTMLElement, paper: Paper, stale: () => boolean) {
  if (stale() || !paper.libraryID)
    return;
  const item = typeof Zotero.Items.getByLibraryAndKeyAsync === "function"
    ? await Zotero.Items.getByLibraryAndKeyAsync(paper.libraryID, paper.itemKey)
    : Zotero.Items.getByLibraryAndKey(paper.libraryID, paper.itemKey);
  if (stale())
    return;
  if (!liveItem(item, paper))
    throw new Error("Stale item");
  const owner = parent.ownerDocument?.defaultView;
  const win = owner?.ZoteroPane ? owner : Zotero.getMainWindow();
  win.Zotero_Tabs?.select("zotero-pane");
  win.focus?.();
  await win.ZoteroPane.selectItem(item.id);
}

export function renderLibraryWorks(
  parent: HTMLElement,
  author: WorksAuthor,
  evidence: Evidence,
  drill: ((keys: string[], label: string) => void) | undefined,
  signal: AbortSignal,
  workspace = new AuthorSession(null),
): void {
  if (signal.aborted)
    return;
  const current = currentWorks(author, evidence);
  const ids = new Set(current.map(work => work.paper.libraryID));
  const libraryID = ids.size === 1 ? current[0].paper.libraryID : undefined;
  let active = current;
  let filtered: Work[] = [];
  let generation = 0;
  let navigation = 0;
  const years = { current: "", library: "" };
  let page = 0;
  let candidates = false;
  let pending = false;
  const root = add(parent, "div", "author-library-works");
  add(root, "style", "", libraryWorksStyle);
  const detached = () => signal.aborted || root.parentNode !== parent || root.isConnected === false;
  const action = (host: HTMLElement, label: string, fn: () => void, cls = "") => {
    const btn = add(host, "button", `author-view-btn ${cls}`.trim(), label);
    btn.type = "button";
    btn.onclick = () => {
      if (!detached())
        fn();
    };
    return btn;
  };
  const toolbar = add(root, "div", "author-library-tools");
  const localBtn = action(toolbar, text(drill ? "scope" : "single"), () => switchScope(false), "author-library-current");
  const wholeBtn = action(toolbar, text("whole"), () => switchScope(true), "author-library-whole");
  wholeBtn.title = text(libraryID ? "local-only" : "unavailable");
  const search = add(toolbar, "input", "sample-search");
  search.type = "search";
  search.placeholder = text("search");
  search.setAttribute("aria-label", search.placeholder);
  const year = add(toolbar, "select", "author-library-year");
  year.setAttribute("aria-label", text("years"));
  const summary = add(root, "div", "author-library-tools");
  const status = add(summary, "span", "muted author-library-count");
  status.setAttribute("role", "status");
  const toggle = action(summary, "", () => {
    candidates = !candidates;
    filter();
  }, "author-library-candidates");
  const inspect = action(summary, text("inspect"), () => {
    if (active === current && ids.size === 1 && filtered.length)
      drill?.(filtered.map(work => work.paper.itemKey), author.displayName);
  }, "author-library-inspect");
  const note = add(root, "div", "muted author-library-note");
  const list = add(root, "div", "author-library-list");
  list.setAttribute("role", "list");
  const more = action(root, "", () => drawPage(), "author-library-more");

  function drawPage() {
    const token = generation;
    const stale = () => detached() || token !== generation || Boolean(parent.hidden);
    for (const work of filtered.slice(page, page + pageSize)) {
      const row = add(list, "div", "author-library-row");
      row.dataset.kind = work.kind;
      row.setAttribute("role", "listitem");
      const date = add(row, "span", "author-library-date", workYear(work) || "—");
      date.title = text(!workYear(work) ? "unknown" : work.paper.yearSource === "timeline" ? "axis" : "item-year");
      const detail = add(row, "div", "author-library-detail");
      const link = action(detail, workTitle(work), () => {
        const request = ++navigation;
        const superseded = () => stale() || request !== navigation;
        link.disabled = true;
        void locate(parent, work.paper, superseded).catch(() => {
          if (!superseded())
            status.textContent = text("stale");
        }).finally(() => {
          if (!detached())
            link.disabled = false;
        });
      }, "author-library-title");
      link.disabled = !work.paper.libraryID;
      link.title = `${t("locateItem")} · ${link.textContent}`;
      const details = [work.paper.journal, work.byline, work.paper.doi].filter(Boolean).join(" · ");
      if (details)
        add(detail, "span", "muted author-library-meta", details);
      if (active !== current)
        add(row, "span", "author-library-tag", text(work.kind));
    }
    page = Math.min(filtered.length, page + pageSize);
    more.hidden = page >= filtered.length;
    more.textContent = text("more", { shown: page, total: filtered.length });
  }

  function filter() {
    if (detached() || pending)
      return;
    navigation++;
    const query = workSearch(search.value);
    const { terms } = query;
    let total = 0;
    let alternate = 0;
    filtered = [];
    for (const work of active) {
      const visible = (work.kind === "candidate") === candidates;
      if (visible)
        total++;
      if (year.value && (workYear(work) || "?") !== year.value)
        continue;
      if (query.hasLinks && !query.accepts(work.paper.doi))
        continue;
      if (terms.length) {
        work.query ??= foldWorkText([workTitle(work), work.paper.journal, work.paper.doi, work.byline].join(" "));
        if (!terms.every(term => work.query!.includes(term)))
          continue;
      }
      if (visible)
        filtered.push(work);
      else
        alternate++;
    }
    toggle.hidden = !alternate && !candidates;
    toggle.textContent = text(candidates ? "show-linked" : "show-candidates", { count: alternate });
    inspect.hidden = !drill || active !== current || ids.size !== 1 || !filtered.length;
    status.textContent = text(candidates ? "candidate-count" : "count", { count: filtered.length, total });
    note.textContent = text(candidates ? "caution" : identityStatus(author) === "verified" ? "hint" : "name-only");
    list.replaceChildren();
    list.scrollTop = 0;
    if (!filtered.length)
      add(list, "div", "muted", text("none"));
    page = 0;
    drawPage();
  }

  function present(works: Work[]) {
    pending = false;
    candidates = false;
    active = works;
    localBtn.setAttribute("aria-pressed", String(works === current));
    wholeBtn.setAttribute("aria-pressed", String(works !== current));
    wholeBtn.disabled = !libraryID;
    search.disabled = year.disabled = false;
    year.replaceChildren();
    add(year, "option", "", text("years")).value = "";
    for (const value of [...new Set(works.map(workYear))].sort().reverse())
      add(year, "option", "", value || text("unknown")).value = value || "?";
    year.value = works === current ? years.current : years.library;
    filter();
  }

  async function switchScope(expand: boolean) {
    const token = ++generation;
    if (!expand || !libraryID)
      return present(current);
    const stale = () => detached() || token !== generation;
    let leftTab = false;
    const cancelled = () => {
      leftTab ||= Boolean(parent.hidden);
      return leftTab || stale();
    };
    pending = true;
    wholeBtn.disabled = search.disabled = year.disabled = true;
    toggle.hidden = inspect.hidden = more.hidden = true;
    status.textContent = text("loading");
    note.textContent = text("local-only");
    list.replaceChildren();
    try {
      const data = await workspace.wholeLibrary(libraryID, getPref("authors.columns.includeThesisAdvisor", false) === true, cancelled);
      if (stale())
        return;
      if (leftTab || parent.hidden)
        return present(current);
      if (!data || data.scope.scopeKind !== "library" || data.scope.libraryID !== libraryID)
        throw new Error("Library query incomplete");
      present(matchLibraryWorks(author, evidence, data.prepared));
    }
    catch {
      if (!stale()) {
        present(current);
        if (!leftTab && !parent.hidden)
          status.textContent = text("failed");
      }
    }
  }

  search.oninput = filter;
  year.onchange = () => {
    years[active === current ? "current" : "library"] = year.value;
    filter();
  };
  present(current);
  if (!drill && libraryID)
    void switchScope(true);
}
