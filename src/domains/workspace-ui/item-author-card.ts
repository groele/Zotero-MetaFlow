import type { CachedAuthorResearch, CanonicalPaperAuthor } from "../../services/authors/author-attribution";
import type { VerifiedAuthorMetadata } from "../../services/metadata/research-metadata";
import { prepareAuthorIdentities } from "../../services/authors/analysis-identities";
import { extractDedupedPaperAuthors, extractValidatedVerifiedOrcid, readCachedOpenAlexResearchByDOI, resolveVerifiedPaperAttribution } from "../../services/authors/author-attribution";
import { AUTHOR_LOOKUP_PROVIDERS, buildAuthorLookupURL } from "../../services/authors/author-lookup";
import { paperFromHostItem } from "../../services/authors/author-scope-loader";
import { AuthorSession } from "../../services/authors/author-session";
import { readItemCreators } from "../../services/authors/primary-creators";
import { normalizeOpenAlexAuthorId } from "../../services/authors/research-team";
import { getPref } from "../../services/preferences/prefs";
import { isSubsystemEnabled } from "../../services/preferences/subsystems";
import { add } from "../../services/publication-timeline/timeline-view";
import { cacheLabel, profileLabel as label } from "./author-profile-label";

import { appendAuthorWorks } from "./author-works";

const CARD_STYLE = `
.mf-author-card{--ap-ink:var(--fill-primary,CanvasText);--ap-dim:var(--fill-secondary,GrayText);--ap-line:var(--fill-quaternary,color-mix(in srgb,CanvasText 15%,transparent));--ap-accent:var(--color-accent,LinkText);color:var(--ap-ink);border-block-start:1px solid var(--ap-line);margin-block:8px 0;font:inherit;min-width:0;text-align:start;line-height:1.45}
.mf-author-card summary{display:flex;align-items:center;gap:7px;padding:8px 2px;list-style:none;cursor:pointer;font-size:13px;font-weight:600;line-height:1.4}
.mf-author-card summary::before{content:"";inline-size:6px;block-size:6px;border-inline-end:1.5px solid;border-block-end:1.5px solid;transform:rotate(-45deg);color:var(--ap-dim);margin-inline:2px 4px;flex:none}
.mf-author-card[open] summary::before{transform:rotate(45deg) translate(-1px,-1px)}
.mf-author-card .mf-byline-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;text-align:end;color:var(--ap-dim);font-weight:400}
.mf-author-card .mf-byline-note{font-size:12px;color:var(--ap-dim);overflow-wrap:anywhere}
.mf-author-card .mf-byline-row{display:grid;grid-template-columns:22px minmax(0,1fr);gap:7px;padding:8px 0;border-block-start:1px solid var(--ap-line)}
.mf-author-card .mf-byline-order{color:var(--ap-dim);text-align:center;font-variant-numeric:tabular-nums}
.mf-author-card .mf-byline-heading,.mf-author-card .mf-byline-links,.mf-author-card .mf-byline-tools{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 8px;min-width:0;overflow-wrap:anywhere}
.mf-author-card .mf-byline-heading{font-weight:600;font-size:13px}
.mf-author-card .mf-byline-tools{margin:0 0 6px;justify-content:space-between}
.mf-author-card .mf-byline-badge{color:var(--ap-accent);font-size:12px;font-weight:500}
.mf-author-card .mf-byline-risk{color:var(--color-orange-70,#93460a);font-size:12px;font-weight:600}
@media(prefers-color-scheme:dark){.mf-author-card .mf-byline-risk{color:var(--color-orange-30,#ffb97b)}}
.mf-author-card .mf-byline-tools button[aria-pressed=true]{font-weight:600;text-decoration:underline;text-underline-offset:3px}
.mf-author-card .mf-byline-row>div{min-width:0}
.mf-author-card button.mf-byline-link{box-sizing:border-box;max-width:100%;min-width:0;min-height:22px;background:transparent;color:var(--ap-accent);border:0;padding:1px 0;font:inherit;font-size:12px;text-align:start;overflow-wrap:anywhere;white-space:normal;cursor:pointer}
.mf-author-card button.mf-byline-link:hover{text-decoration:underline}
.mf-author-card :is(button,summary):focus-visible{outline:2px solid var(--ap-accent);outline-offset:2px}
.mf-author-card .mf-author-works{--text:var(--ap-ink);--accent:var(--ap-accent);--muted:var(--ap-dim);--rule:var(--ap-line);--paper:var(--material-background,Canvas);--warn:var(--accent-orange,var(--ap-ink));--ok:var(--ap-accent);--tint:color-mix(in srgb,var(--ap-accent) 7%,transparent);--tint-border:var(--ap-line)}
.mf-author-card .mf-work-toggle[aria-expanded=true]::before{transform:rotate(135deg)}
.mf-author-card .mf-author-works .muted{color:var(--ap-dim)}
.mf-author-card .mf-byline-list{max-height:340px;overflow-y:auto;scrollbar-gutter:stable;padding-inline:2px}
`;

function action(parent: HTMLElement, text: string, run: () => void) {
  const button = add(parent, "button", "mf-byline-link", text);
  button.type = "button";
  button.onclick = run;
  return button;
}

function renderSignature(parent: HTMLElement, author: CanonicalPaperAuthor, position: number, inspect: ((author: CanonicalPaperAuthor) => void) | undefined, metadata?: VerifiedAuthorMetadata, compared = false) {
  const row = add(parent, "div", "mf-byline-row");
  add(row, "span", "mf-byline-order", String(position));
  const content = add(row, "div", "");
  const name = add(content, "div", "mf-byline-heading");
  add(name, "span", "", author.displayName);
  if (author.role) {
    const role = Zotero.CreatorTypes?.getLocalizedString?.(author.role as any);
    if (role)
      add(name, "span", "mf-byline-note", role);
  }
  const issue = author.matchIssue ?? (author.ambiguous ? "ambiguous" : undefined);
  if (author.collective)
    add(name, "span", "mf-byline-note", label("collective"));
  else if (issue)
    add(name, "span", "mf-byline-risk", label(`issue-${issue}`));
  else if (metadata)
    add(name, "span", "mf-byline-badge", label(`method-${metadata.matchMethod || "full"}`));
  else if (compared)
    add(name, "span", "mf-byline-note", label("local-only"));
  if (metadata?.explicitCorresponding)
    add(name, "span", "mf-byline-badge", label("corresponding"));
  if (metadata?.affiliations.length)
    add(content, "div", "mf-byline-note", metadata.affiliations.map(aff => aff.name).join(" · "));
  if (author.collective)
    return;
  const links = add(content, "div", "mf-byline-links");
  if (inspect && !author.role) {
    const works = action(links, label("works"), () => inspect(author));
    works.classList.add("mf-byline-works");
    works.setAttribute("aria-label", label("works-name", { name: author.displayName }));
  }
  const orcid = extractValidatedVerifiedOrcid(metadata);
  const alex = normalizeOpenAlexAuthorId(metadata?.openAlexID);
  if (orcid)
    action(links, `ORCID ${orcid}`, () => Zotero.launchURL(`https://orcid.org/${orcid}`));
  if (alex)
    action(links, `OpenAlex ${alex}`, () => Zotero.launchURL(`https://openalex.org/${alex}`));
  const selected = getPref("authors.lookup.provider" as any, "scholar");
  const provider = AUTHOR_LOOKUP_PROVIDERS.find(p => p === selected) ?? "scholar";
  if ((provider === "orcid" && orcid) || (provider === "openalex" && alex))
    return;
  const url = buildAuthorLookupURL(provider, author.displayName);
  if (url) {
    const search = action(links, label("search"), () => Zotero.launchURL(url));
    search.title = label("search-name", { name: author.displayName, provider });
    search.setAttribute("aria-label", search.title);
  }
}

function renderByline(wrap: HTMLElement, authors: CanonicalPaperAuthor[], data: CachedAuthorResearch | null, inspect?: (author: CanonicalPaperAuthor) => void) {
  wrap.replaceChildren();
  const attribution = resolveVerifiedPaperAttribution(authors, data);
  const tools = add(wrap, "div", "mf-byline-tools");
  tools.setAttribute("role", "group");
  tools.setAttribute("aria-label", label("matching"));
  const count = attribution?.verifiedCorrespondingKeys.size || 0;
  add(tools, "span", "mf-byline-note", data ? cacheLabel(data.cacheExpiresAt) : label("local"));
  if (data)
    add(tools, "span", "mf-byline-note", label("byline-count", { n: attribution?.matchedByKey.size ?? 0, total: authors.length }));
  const flagged = authors.filter(a => a.ambiguous || a.matchIssue).length;
  const list = add(wrap, "div", "mf-byline-list");
  let filter = "";
  let limit = 8;
  const draw = () => {
    list.replaceChildren();
    let shown = 0;
    for (const [index, author] of authors.entries()) {
      const metadata = attribution?.matchedByKey.get(author.key);
      if (filter === "corresponding" && !metadata?.explicitCorresponding)
        continue;
      if (filter === "flagged" && !(author.ambiguous || author.matchIssue))
        continue;
      if (shown === limit) {
        const total = filter === "corresponding" ? count : filter === "flagged" ? flagged : authors.length;
        action(list, label("more", { count: total - shown }), () => {
          limit += 16;
          draw();
        });
        break;
      }
      renderSignature(list, author, index + 1, inspect, metadata, Boolean(data));
      shown++;
    }
  };
  const buttons = new Map<string, { button: HTMLButtonElement; title: string }>();
  for (const [id, n] of [["corresponding", count], ["flagged", flagged]] as const) {
    if (!n || n === authors.length)
      continue;
    const title = label(`only-${id}`, { count: n });
    const button = action(tools, title, () => {
      filter = filter === id ? "" : id;
      limit = 8;
      for (const [key, action] of buttons) {
        action.button.textContent = filter === key ? label("all") : action.title;
        action.button.setAttribute("aria-pressed", String(filter === key));
      }
      list.scrollTop = 0;
      draw();
    });
    button.setAttribute("aria-pressed", "false");
    buttons.set(id, { button, title });
  }
  draw();
  if (data)
    add(wrap, "div", "mf-byline-note", label("source-note"));
}

function itemDOI(item: Zotero.Item) {
  try {
    return String(item.getField("DOI") || "").trim();
  }
  catch {
    return "";
  }
}

export function appendItemAuthorCard(parent: Element, item: Zotero.Item, signal?: AbortSignal) {
  if (signal?.aborted || !isSubsystemEnabled("authors") || getPref("authors.showItemCard" as any, true) === false)
    return;
  const creators = readItemCreators(item);
  const authors = extractDedupedPaperAuthors(creators, item.itemType, { includeThesisAdvisor: getPref("authors.columns.includeThesisAdvisor" as any, false) === true }, true);
  if (!authors.length)
    return;
  const card = add(parent, "details", "mf-author-card");
  const summary = add(card, "summary", "");
  add(summary, "span", "", label(authors.some(author => author.role) ? "contributors" : "byline", { count: authors.length }));
  add(summary, "span", "mf-byline-name", authors[0].displayName);
  add(card, "style", "", CARD_STYLE);
  const wrap = add(card, "div", "");
  const revision = item.dateModified;
  const doi = itemDOI(item);
  const canInspect = getPref("authors.works.enabled", true) !== false && item.key && item.libraryID;
  const live = () => card.isConnected && !signal?.aborted && !item.deleted && revision === item.dateModified && doi === itemDOI(item);
  let workspace: AuthorSession | undefined;
  let loaded = false;
  signal?.addEventListener("abort", () => workspace?.dispose(), { once: true });
  let selected: CanonicalPaperAuthor | undefined;
  let cache: CachedAuthorResearch | null = null;
  function byline() {
    selected = undefined;
    renderByline(wrap, authors, cache, canInspect ? inspect : undefined);
  }
  function inspect(signature: CanonicalPaperAuthor) {
    if (!live() || !card.open)
      return;
    const paper = { ...paperFromHostItem(item.libraryID, item), researchMetadata: cache };
    const options = { includeThesisAdvisor: getPref("authors.columns.includeThesisAdvisor", false) === true };
    const prepared = prepareAuthorIdentities([paper], options);
    const match = prepared[0].authors.find(a => a.originalKey === signature.key);
    if (!match)
      return;
    // Keep the same resolved identity, without computing every coauthor pair
    // and the unrelated annual and journal statistics for this one lookup.
    const row = {
      key: match.key,
      displayName: match.displayName,
      identityEvidence: match.identityEvidence,
      verifiedOrcid: extractValidatedVerifiedOrcid(prepared[0].verifiedAttr?.matchedByKey.get(match.key)),
      itemKeys: [paper.itemKey],
      totalPapers: 1,
    };
    selected = signature;
    wrap.replaceChildren();
    workspace ??= signal ? new AuthorSession() : new AuthorSession(null);
    appendAuthorWorks(wrap, row, new Map([[paper.itemKey, prepared[0]]]), undefined, signal, byline, workspace);
    wrap.querySelector<HTMLButtonElement>(".mf-work-toggle")?.focus();
  }
  card.addEventListener("toggle", async () => {
    if (!card.open) {
      workspace?.dispose();
      workspace = undefined;
      if (selected) {
        wrap.replaceChildren();
        selected = undefined;
        loaded = false;
      }
      return;
    }
    if (loaded || signal?.aborted)
      return;
    loaded = true;
    byline();
    if (!doi)
      return;
    const data = await readCachedOpenAlexResearchByDOI(doi, creators).catch(() => null);
    if (data && live()) {
      cache = data;
      if (selected)
        inspect(selected);
      else
        byline();
    }
  }, { signal });
}
