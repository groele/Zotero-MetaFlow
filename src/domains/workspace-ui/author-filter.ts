import type { AuthorIdentityEvidence, AuthorSortKey, AuthorStatRow } from "../../services/publication-timeline/author-stats-types";
import { add, t } from "../../services/publication-timeline/timeline-view";
import { getString } from "../../utils/locale";

type IdentityStatus = AuthorIdentityEvidence["status"];
export type IdentityFilter = "all" | IdentityStatus;
export type RoleFilter = "all" | "solo" | "first" | "co" | "last" | "corresponding";
const scopes = ["all", "verified", "name", "review"] as const;
const texts = new WeakMap<AuthorStatRow, string>();

export function filterText(id: string, args: Record<string, number | string> = {}) {
  return getString(`author-filter-${id}` as Parameters<typeof getString>[0], { args });
}

export function identityStatus(row: Pick<AuthorStatRow, "key" | "identityEvidence" | "verifiedOrcid">): IdentityStatus {
  if (row.identityEvidence)
    return row.identityEvidence.status;
  if (row.key.endsWith("##?"))
    return "review";
  return row.verifiedOrcid ? "verified" : "name";
}

export function foldAuthorText(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss").replace(/ø/g, "o").replace(/ł/g, "l").replace(/https?:\/\/(?:www\.)?(?:orcid\.org|openalex\.org)\//g, "").replace(/(\d{4})[-‐‑– ](\d{4})[-‐‑– ](\d{4})[-‐‑– ](\d{3}[\dx])/g, "$1$2$3$4").replace(/[\s,，·]+/g, " ").trim();
}

function searchableText(row: AuthorStatRow) {
  const cached = texts.get(row);
  if (cached !== undefined)
    return cached;
  const identity = row.identityEvidence;
  const text = foldAuthorText([
    row.displayName,
    ...identity?.aliases ?? [],
    ...row.affiliations,
    ...row.topJournals.map(j => j.name),
    identity?.orcid || row.verifiedOrcid,
    identity?.openAlexId,
    identity?.orcid || row.verifiedOrcid ? "orcid" : "",
    identity?.openAlexId ? "openalex" : "",
  ].join(" "));
  texts.set(row, text);
  return text;
}

export function filterAuthors(authors: readonly AuthorStatRow[], query: string, role: RoleFilter, minPapers: number, identity: IdentityFilter) {
  const words = foldAuthorText(query).split(" ").filter(Boolean);
  const counts: Record<IdentityFilter, number> = { all: 0, verified: 0, name: 0, review: 0 };
  const filtered: AuthorStatRow[] = [];
  for (const row of authors) {
    if (row.totalPapers < minPapers
      || (role === "solo" && !row.soloPaperCount)
      || (role === "first" && !row.firstMultiAuthorCount)
      || (role === "co" && !row.coAuthorCount)
      || (role === "last" && !row.lastAuthorCount)
      || (role === "corresponding" && !row.verifiedCorrespondingCount)) {
      continue;
    }
    if (words.length) {
      const haystack = searchableText(row);
      if (!words.every(word => haystack.includes(word)))
        continue;
    }
    const status = identityStatus(row);
    counts[status]++;
    counts.all++;
    if (identity === "all" || status === identity)
      filtered.push(row);
  }
  return { filtered, counts };
}

export function renderIdentityFilters(parent: HTMLElement, onSelect: (next: IdentityFilter) => void) {
  const row = add(parent, "div", "author-filter-row");
  const group = add(row, "div", "author-filter-options");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", filterText("title"));
  const buttons = scopes.map((status) => {
    const btn = add(group, "button", "author-filter-option");
    btn.type = "button";
    btn.dataset.identity = status;
    add(btn, "span", "", filterText(status));
    const count = add(btn, "strong", "");
    btn.onclick = () => onSelect(status);
    return { btn, count, status };
  });
  const hint = add(row, "span", "author-filter-note");
  return (current: IdentityFilter, counts: Record<IdentityFilter, number>, visible: boolean) => {
    row.hidden = !visible;
    if (!visible)
      return;
    hint.textContent = filterText(`note-${current}`);
    for (const { btn, count, status } of buttons) {
      count.textContent = String(counts[status]);
      btn.setAttribute("aria-pressed", String(status === current));
      btn.disabled = status !== "all" && status !== current && !counts[status];
      btn.title = filterText(`note-${status}`);
    }
  };
}

export function bylineLabel(author: AuthorStatRow) {
  const identity = author.identityEvidence;
  const orcid = identity?.orcid ?? author.verifiedOrcid;
  const openAlex = identity?.openAlexId;
  const pieces = author.displayName.split(" · ");
  const suffix = pieces.at(-1)!;
  const distinct = pieces.length > 1 && (suffix === orcid || suffix === openAlex || author.key.endsWith(`##${suffix}`));
  const name = distinct ? pieces.slice(0, -1).join(" · ") : author.displayName;
  const status = identityStatus(author);
  const id = orcid ? `ORCID ${orcid}` : openAlex ? `OpenAlex ${openAlex}` : "";
  const compact = distinct ? `${name} · ${suffix === "?" ? filterText("review") : suffix}` : name;
  return { name, status, id, compact };
}

export function renderByline(parent: HTMLElement, author: AuthorStatRow) {
  const { name, status, id } = bylineLabel(author);
  const evidence = author.identityEvidence;
  const block = add(parent, "span", "author-filter-byline");
  add(block, "span", "author-filter-name", name);
  const badge = add(block, "span", "author-filter-evidence", status === "verified" && id ? id : filterText(status));
  badge.dataset.identity = status;
  const details = [filterText(`note-${status}`), id];
  if (evidence?.openAlexId && evidence.orcid)
    details.push(`OpenAlex ${evidence.openAlexId}`);
  if (evidence?.linkedPapers)
    details.push(filterText("linked", { linked: evidence.linkedPapers, total: author.totalPapers }));
  if (evidence?.aliases.length)
    details.push(evidence.aliases.join(" · "));
  details.push(...author.affiliations);
  block.title = details.filter(Boolean).join("\n");
  if (status === "review" && id)
    add(block, "span", "author-filter-secondary", id);
  else if (status !== "verified" && author.affiliations.length)
    add(block, "span", "author-filter-secondary", author.affiliations[0]);
}

export function authorSortHeaders(table: HTMLElement, onSort: (key: AuthorSortKey) => void) {
  const row = add(add(table, "thead", ""), "tr", "");
  const sortable = new Map<AuthorSortKey, { th: HTMLElement; button: HTMLButtonElement; label: string }>();
  for (const [labelKey, cls, key] of [
    ["authorColName", "", null],
    ["authorColTotal", "author-num", "total"],
    ["authorCreditFracShort", "author-num", "fractional"],
    ["authorColRolesDisjoint", "author-num", "first"],
    ["authorColCorr", "author-num", "corresponding"],
    ["authorColJournals", "", null],
    ["authorColCycle", "author-num", "cycle"],
    ["authorColYears", "author-num", "year"],
    ["authorColAction", "author-num", null],
  ] as const) {
    const th = add(row, "th", key ? `${cls} author-th-sort`.trim() : cls);
    th.setAttribute("scope", "col");
    const label = t(labelKey);
    if (!key) {
      th.textContent = label;
      continue;
    }
    const button = add(th, "button", "author-filter-sort", label);
    button.type = "button";
    button.onclick = () => onSort(key);
    sortable.set(key, { th, button, label });
  }
  return (key: AuthorSortKey, asc: boolean) => {
    for (const [k, { th, button, label }] of sortable) {
      const active = key === k;
      button.textContent = active ? `${label} ${asc ? "▲" : "▼"}` : label;
      button.setAttribute("aria-label", filterText("sort", { label, order: filterText((active ? !asc : k === "cycle") ? "asc" : "desc") }));
      if (active)
        th.setAttribute("aria-sort", asc ? "ascending" : "descending");
      else
        th.removeAttribute("aria-sort");
    }
  };
}
