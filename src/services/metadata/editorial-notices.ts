import { normalizeDOI } from "./tool-update-metadata/policy";

const labels = {
  retracted: "Retracted",
  concern: "Expression of Concern",
  correction: "Correction",
} as const;

export interface EditorialNotice {
  kind: keyof typeof labels;
  doi?: string;
}

export interface CrossrefEditorialRelations {
  incoming: EditorialNotice[];
  outgoing: EditorialNotice[];
}

interface CrossrefUpdate {
  type?: string;
  label?: string;
  DOI?: string;
}

export interface CrossrefEditorialWork {
  "DOI"?: string;
  "updated-by"?: CrossrefUpdate[];
  "update-to"?: CrossrefUpdate[];
  "relation"?: Record<string, { "id"?: string; "id-type"?: string }[]>;
}

function kindFromText(value?: string): EditorialNotice["kind"] | undefined {
  switch (typeof value === "string" ? value.trim().toLowerCase().replace(/[_-]+/g, " ") : "") {
    case "retraction":
    case "retracted":
    case "withdrawal":
    case "removal":
      return "retracted";
    case "expression of concern":
      return "concern";
    case "erratum":
    case "corrigendum":
    case "correction":
      return "correction";
  }
}

function noticeKey({ kind, doi }: EditorialNotice): string {
  return `${kind}:${doi || ""}`;
}

function distinctNotices(notices: EditorialNotice[]): EditorialNotice[] {
  const unique = [...new Map(notices.map(notice => [noticeKey(notice), notice])).values()];
  return (Object.keys(labels) as EditorialNotice["kind"][]).flatMap(kind => unique.filter(notice => notice.kind === kind));
}

export function extractCrossrefEditorialRelations(work: CrossrefEditorialWork): CrossrefEditorialRelations | undefined {
  const articleDOI = normalizeDOI(work.DOI);
  if (!articleDOI)
    return;
  const read = (updates?: CrossrefUpdate[]) => (Array.isArray(updates) ? updates : []).flatMap((entry): EditorialNotice[] => {
    const kind = kindFromText(entry?.type) || kindFromText(entry?.label);
    const doi = normalizeDOI(entry?.DOI) || undefined;
    return kind && doi !== articleDOI ? [{ kind, doi }] : [];
  });
  const incoming = read(work["updated-by"]);
  const retractedBy = work.relation?.["is-retracted-by"];
  for (const entry of Array.isArray(retractedBy) ? retractedBy : []) {
    const doi = normalizeDOI(entry?.id);
    if (doi && doi !== articleDOI)
      incoming.push({ kind: "retracted", doi });
  }
  const outgoing = read(work["update-to"]);
  if (incoming.length || outgoing.length)
    return { incoming: distinctNotices(incoming), outgoing: distinctNotices(outgoing) };
}

function parseNoticeLine(line: string): EditorialNotice | undefined {
  const match = /^Editorial Notice:[ \t]*(Retracted|Expression of Concern|Correction)(?:[ \t]+\((.+)\))?[ \t]*$/i.exec(line);
  const kind = kindFromText(match?.[1]);
  if (kind)
    return { kind, doi: normalizeDOI(match?.[2]) || undefined };
}

export function readEditorialNotices(extra: string, itemDOI?: string): EditorialNotice[] {
  const currentDOI = normalizeDOI(itemDOI);
  const notices = extra.split(/\r?\n/).flatMap((line) => {
    const notice = parseNoticeLine(line);
    return notice && (!currentDOI || notice.doi !== currentDOI) ? [notice] : [];
  });
  return distinctNotices(notices);
}

export function mergeCrossrefEditorialExtra(extra: string, relations: CrossrefEditorialRelations): string {
  const outgoing = new Set(relations.outgoing.filter(notice => notice.doi).map(noticeKey));
  const lines = extra ? extra.split(/\r?\n/) : [];
  const existing = new Set<string>();
  const kept = lines.filter((line) => {
    const notice = parseNoticeLine(line);
    if (!notice)
      return true;
    const key = noticeKey(notice);
    if (outgoing.has(key) || existing.has(key))
      return false;
    existing.add(key);
    return true;
  });
  const additions = relations.incoming.filter(notice => !existing.has(noticeKey(notice)));
  if (kept.length === lines.length && !additions.length)
    return extra;
  return [...kept, ...additions.map(({ kind, doi }) => `Editorial Notice: ${labels[kind]}${doi ? ` (${doi})` : ""}`)].join(extra.includes("\r\n") ? "\r\n" : "\n");
}
