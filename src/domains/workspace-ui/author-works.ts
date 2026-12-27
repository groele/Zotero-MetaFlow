import type { PreparedAuthorPaper } from "../../services/authors/analysis-identities";
import type { AuthorSession } from "../../services/authors/author-session";
import type { AuthorStatRow } from "../../services/publication-timeline/author-stats";
import { observeHostPrefs } from "../../kernel/pref-service";
import { AuthorWorksIndex, onlineIdentity } from "../../services/authors/author-works-index";
import { AuthorWorksError } from "../../services/authors/author-works-online";
import { getPref } from "../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../services/preferences/subsystems";
import { add } from "../../services/publication-timeline/timeline-view";
import { getString } from "../../utils/locale";
import { renderLibraryWorks } from "./author-library-works";
import { authorWorksStyle } from "./author-works-style";

const label = (key: string, args: Record<string, string | number> = {}) => getString(`author-works-${key}` as Parameters<typeof getString>[0], { args });

function action(parent: HTMLElement, key: string, run: () => void) {
  const button = add(parent, "button", "mf-work-action", key === "expand" ? "" : label(key));
  button.type = "button";
  button.onclick = run;
  return button;
}

function watchLifetime(root: HTMLElement, controller: AbortController, scope?: AbortSignal) {
  const win = root.ownerDocument!.defaultView!;
  const stop = () => controller.abort();
  scope?.addEventListener("abort", stop, { once: true, signal: controller.signal });
  if (!win.MutationObserver)
    return;
  const observer = new win.MutationObserver(() => {
    if (!root.isConnected)
      stop();
  });
  // The host can remove an entire tab, a shadow tree, or just the focused author.
  let node: Node | null = root;
  while (node) {
    observer.observe(node, { childList: true });
    node = node.parentNode ?? (node as ShadowRoot).host ?? null;
  }
  controller.signal.addEventListener("abort", () => observer.disconnect(), { once: true });
}

export function appendAuthorWorks(
  parent: HTMLElement,
  author: AuthorStatRow,
  evidence: ReadonlyMap<string, PreparedAuthorPaper>,
  drill: ((keys: string[], label: string) => void) | undefined,
  signal?: AbortSignal,
  back?: () => void,
  workspace?: AuthorSession,
) {
  const win = parent.ownerDocument?.defaultView;
  if (!win?.AbortController || signal?.aborted || !isSubsystemEnabled("authors") || getPref("authors.works.enabled", true) === false)
    return;
  const root = add(parent, "div", "mf-author-works");
  const profile = parent.querySelector?.(".author-profile-evidence");
  if (profile?.parentNode === parent)
    parent.insertBefore(root, profile);
  add(root, "style", "", authorWorksStyle);
  const toggle = action(root, "expand", togglePanel);
  toggle.classList.add("mf-work-toggle");
  const panel = add(root, "div", "mf-work-panel");
  let lifetime: AbortController | undefined;
  function togglePanel() {
    if (back) {
      lifetime?.abort();
      back();
      return;
    }
    setOpen(Boolean(panel.hidden));
  }
  function setOpen(open: boolean) {
    panel.hidden = !open;
    toggle.textContent = back ? label("back", { name: author.displayName }) : label(open ? "collapse" : "expand", { n: author.totalPapers });
    toggle.setAttribute("aria-expanded", String(open));
    if (!open) {
      lifetime?.abort();
      panel.replaceChildren();
      return;
    }
    if (!win || signal?.aborted)
      return;
    const controller: AbortController = new win.AbortController();
    lifetime = controller;
    watchLifetime(root, controller, signal);
    const tabs = add(panel, "div", "mf-work-controls");
    const library = add(panel, "div", "mf-work-library");
    const remote = add(panel, "div", "mf-work-online");
    const identity = onlineIdentity(author.identityEvidence);
    const allow = getPref("authors.onlineWorks.enabled", true) !== false;
    let online: ReturnType<typeof createOnlinePanel> | undefined;
    const localTab = action(tabs, "local", () => choose(false));
    const remoteTab = action(tabs, "lookup", () => choose(true));
    remoteTab.hidden = !allow;
    remoteTab.disabled = !identity;
    const hint = add(panel, "div", "mf-work-hint", label(identity ? "privacy" : "unresolved"));
    panel.insertBefore(hint, library);
    const session = controller.signal;
    function choose(useOnline: boolean) {
      if (session.aborted || (useOnline && (!identity || !allow)))
        return;
      library.hidden = useOnline;
      remote.hidden = !useOnline;
      localTab.setAttribute("aria-pressed", String(!useOnline));
      remoteTab.setAttribute("aria-pressed", String(useOnline));
      hint.hidden = !allow || useOnline;
      if (useOnline && identity) {
        if (!online)
          online = createOnlinePanel(remote, new AuthorWorksIndex(identity), session);
        else
          online.show();
      }
      else {
        online?.stop();
      }
    }
    choose(false);
    renderLibraryWorks(library, author, evidence, drill, session, workspace);
  }
  setOpen(Boolean(back));
}

function createOnlinePanel(parent: HTMLElement, index: AuthorWorksIndex, session: AbortSignal) {
  const win = parent.ownerDocument!.defaultView!;
  let request: AbortController | undefined;
  let notice = "";
  let offset = 0;
  const size = 20;
  const tools = add(parent, "div", "mf-work-controls");
  const search = add(tools, "input", "mf-work-search");
  search.type = "search";
  search.placeholder = label("search");
  search.setAttribute("aria-label", search.placeholder);
  const year = add(tools, "select", "mf-work-year");
  year.setAttribute("aria-label", label("years"));
  const status = add(parent, "div", "mf-work-count");
  status.setAttribute("role", "status");
  const message = add(parent, "div", "mf-work-hint");
  const actions = add(parent, "div", "mf-work-controls");
  const more = action(actions, "next", () => void run(false));
  const all = action(actions, "remaining", () => void run(true));
  const cancel = action(actions, "stop", stop);
  const list = add(parent, "div", "mf-work-list");
  const pages = add(parent, "div", "mf-work-controls");
  const prev = action(pages, "prev", () => {
    offset = Math.max(0, offset - size);
    show();
  });
  const range = add(pages, "span", "mf-work-hint");
  const next = action(pages, "page", () => {
    offset += size;
    show();
  });
  let yearCount = -1;
  function updateYears() {
    if (yearCount === index.years.size)
      return;
    yearCount = index.years.size;
    const selected = year.value;
    year.replaceChildren();
    add(year, "option", "", label("years")).value = "";
    const years = [...index.years].filter(value => value !== "?").sort().reverse();
    for (const value of years)
      add(year, "option", "", value).value = value;
    if (index.years.has("?"))
      add(year, "option", "", label("unknown")).value = "?";
    year.value = selected;
  }
  function progress() {
    const count = index.works.length;
    const total = index.total;
    const requiresKey = index.needsKey && !String(getPref("authors.openAlexApiKey", "") || "").trim();
    status.textContent = total === null
      ? label(request ? "loading" : "openalex")
      : label(index.done && !index.skipped && count === total ? "complete" : "progress", { count, total });
    message.textContent = notice || (requiresKey ? label("key-required") : index.done && count !== total ? label("partial") : label("coverage"));
    if (index.skipped)
      message.textContent += ` ${label("skipped", { n: index.skipped })}`;
    more.hidden = all.hidden = index.done || Boolean(request);
    more.textContent = label(notice ? "retry" : "next");
    all.hidden ||= !index.needsKey;
    more.disabled = all.disabled = requiresKey;
    cancel.hidden = !request;
    actions.hidden = index.done;
  }
  let visible: typeof index.works = [];
  let emptyNotice = false;
  function show() {
    if (session.aborted)
      return;
    const rows = index.filter(search.value, year.value);
    if (offset >= rows.length)
      offset = 0;
    updateYears();
    progress();
    // The index is append-only. Keep existing links, focus and scroll while the visible prefix is unchanged.
    const batch = rows.slice(offset, offset + size);
    const noMatch = !rows.length && index.works.length > 0;
    if (emptyNotice !== noMatch || !visible.every((work, i) => batch[i] === work)) {
      list.replaceChildren();
      list.scrollTop = 0;
      visible = [];
    }
    for (const work of batch.slice(visible.length)) {
      const row = add(list, "div", "mf-work-row");
      const title = add(row, "button", "mf-work-title", work.title || work.doi || work.id);
      title.type = "button";
      title.title = label("view");
      title.onclick = () => Zotero.launchURL?.(work.url);
      add(row, "div", "mf-work-hint", [work.year, work.journal, work.doi || work.id].filter(Boolean).join(" · "));
      if (work.retracted || work.pulled)
        add(row, "span", "mf-work-warning", label(work.retracted ? "retracted" : "pulled"));
    }
    if (noMatch && !emptyNotice)
      add(list, "div", "mf-work-hint", label("no-match"));
    visible = batch;
    emptyNotice = noMatch;
    pages.hidden = !rows.length;
    range.textContent = `${offset + 1}–${Math.min(offset + size, rows.length)} / ${rows.length}`;
    prev.disabled = offset === 0;
    next.disabled = offset + size >= rows.length;
  }
  function stop() {
    if (!request)
      return;
    request.abort();
    request = undefined;
    notice = label("stopped");
    show();
  }
  async function run(loadAll: boolean) {
    if (request || session.aborted || !parent.isConnected)
      return;
    const controller = new win.AbortController();
    request = controller;
    notice = "";
    progress();
    try {
      await index.load(controller.signal, loadAll, show);
    }
    catch (error) {
      if (!controller.signal.aborted)
        notice = label(`error-${error instanceof AuthorWorksError ? error.code : "network"}`);
    }
    finally {
      if (request === controller && !session.aborted) {
        request = undefined;
        progress();
      }
    }
  }
  session.addEventListener("abort", stop, { once: true });
  observeHostPrefs(["authors.openAlexApiKey"], () => {
    stop();
    notice = "";
    progress();
  }, session);
  search.oninput = year.onchange = () => {
    offset = 0;
    show();
  };
  updateYears();
  void run(false);
  return { show, stop };
}
