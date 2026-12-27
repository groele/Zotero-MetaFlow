import type { TrackingChange } from "../../services/metadata/publication-tracker";
import type { SubmissionIssue } from "../../services/metadata/submission-audit";
import type { TrackEntry } from "../../services/storage/tracking-data";
import { getString } from "../../utils/locale";

export const message = (name: string, args: Record<string, unknown> = {}) => getString(`maintenance-${name}` as any, { args });
export function element<K extends keyof HTMLElementTagNameMap>(doc: Document, name: K, text?: string) {
  const node = doc.createElementNS("http://www.w3.org/1999/xhtml", name) as HTMLElementTagNameMap[K];
  if (text)
    node.textContent = text;
  return node;
}
export type ResultRow = SubmissionIssue & { record?: TrackEntry; proposal?: TrackingChange["fields"] };

export function resultFor(item: Zotero.Item, row: TrackEntry, proposal?: TrackingChange["fields"]): ResultRow {
  const level = row.status === "conflict" || row.notices?.length
    ? "review"
    : (row.status === "current" && !row.missing?.length) || row.status === "version" ? "ready" : "waiting";
  return { item, record: row, proposal, level: level === "ready" ? "fix" : level, message: message(row.status || "unchecked") };
}

function describe(record: TrackEntry, proposal?: TrackingChange["fields"]) {
  const lines = [];
  if (record.checked)
    lines.push(new Date(record.checked).toLocaleString());
  for (const name of ["online", "printed"] as const) {
    if (record[name])
      lines.push(message(name, { date: record[name] }));
  }
  if (record.locks?.length)
    lines.push(`${message("lock")} · ${record.locks.map(k => message(k)).join(", ")}`);
  if (record.sources?.length) {
    for (const pair of record.sources) {
      const [source, level] = pair.split("=");
      const status = ["retracted", "correction", "concern", "clean", "unchecked", "warning"].includes(level) ? level : "unchecked";
      lines.push(`${source === "openalex" ? "OpenAlex" : "Crossref"} · ${message(status)}`);
    }
  }
  if (record.missing?.length)
    lines.push(message("missing", { sources: record.missing.join(", ") }));
  if (!record.missing?.length && !record.sources?.length)
    lines.push(message("unchecked"));
  for (const [name, values] of [["last", record.changes], ["proposed", proposal && Object.entries(proposal).map(([k, v]) => `${k}=${v}`)], ["suppressed", record.suppressed]] as const) {
    if (values?.length)
      lines.push(message(name, { values: values.join(" · ") }));
  }
  return lines.join("  /  ");
}

export function displayResults(host: HTMLElement, results: ResultRow[], history: boolean, locate: (item: Zotero.Item) => void, findPublished?: (item: Zotero.Item, doi: string) => void) {
  const doc = host.ownerDocument!;
  const filters = element(doc, "div");
  filters.className = "mf-line";
  const list = element(doc, "div");
  list.className = "mf-results";
  const pages = element(doc, "div");
  pages.className = "mf-line";
  const makeButton = (label: string, click: () => void) => {
    const button = element(doc, "button", label);
    button.type = "button";
    button.onclick = click;
    return button;
  };
  let selected = results;
  const limit = 40;
  function render(offset: number) {
    list.replaceChildren();
    pages.replaceChildren();
    if (!selected.length)
      list.append(element(doc, "p", message(history ? "empty-history" : "empty")));
    for (const result of selected.slice(offset, offset + limit)) {
      const { item, record, proposal } = result;
      const row = element(doc, "section");
      const title = makeButton(String(item.getField("title") || item.key), () => locate(item));
      title.className = "mf-link";
      row.append(title, element(doc, "div", result.message));
      if (record) {
        row.append(element(doc, "small", describe(record, proposal)));
        const link = (doi: string, label: string) => {
          if (/^10\.\d{4,9}\/\S+$/.test(doi))
            row.append(makeButton(`${label} · ${doi}`, () => Zotero.launchURL(`https://doi.org/${encodeURIComponent(doi).replace(/%2F/g, "/")}`)));
          else
            row.append(element(doc, "strong", label));
        };
        if (record.status === "version" && record.publishedDOI) {
          const doi = record.publishedDOI;
          link(doi, message("version"));
          if (findPublished)
            row.append(makeButton(message("locate-version"), () => findPublished(item, doi)));
        }
        for (const notice of record.notices || []) {
          const split = notice.indexOf(":");
          const kind = notice.slice(0, split);
          if (["retracted", "correction", "concern"].includes(kind))
            link(notice.slice(split + 1), message(kind));
        }
      }
      list.append(row);
    }
    if (selected.length > limit) {
      const prev = makeButton(message("prev"), () => render(offset - limit));
      prev.disabled = !offset;
      const next = makeButton(message("next"), () => render(offset + limit));
      next.disabled = offset + limit >= selected.length;
      pages.append(prev, element(doc, "span", `${1 + offset}–${Math.min(offset + limit, selected.length)} / ${selected.length}`), next);
    }
    list.scrollTop = 0;
  }
  for (const filter of ["all", "review", "fix", "waiting"]) {
    const rows = filter === "all" ? results : results.filter(row => row.level === filter);
    const label = message(history && filter === "fix" ? "ready" : filter);
    const button = makeButton(`${label}  ${rows.length}`, () => {
      selected = rows;
      for (const node of Array.from(filters.children))
        node.setAttribute("aria-pressed", String(node === button));
      render(0);
    });
    button.disabled = !rows.length;
    button.setAttribute("aria-pressed", String(filter === "all"));
    filters.append(button);
  }
  host.replaceChildren(filters, list, pages);
  render(0);
}
