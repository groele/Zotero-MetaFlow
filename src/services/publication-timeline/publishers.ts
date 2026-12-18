import type { StoredTimelineEntry } from "./store";
import { journalCatalog } from "./journal-catalog";

export const publishers: Record<string, [string, string]> = {
  annual: ["Annual Reviews", "#995233"],
  acs: ["ACS Publications", "#1976c5"],
  wiley: ["Wiley", "#24836d"],
  springer: ["Springer Nature", "#006b92"],
  aps: ["American Physical Society", "#7858bf"],
  aip: ["AIP Publishing", "#216baf"],
  optica: ["Optica Publishing Group", "#c95931"],
  aaas: ["AAAS", "#bc3547"],
  rsc: ["Royal Society of Chemistry", "#006ca9"],
  iop: ["IOP Publishing", "#a14484"],
  elsevier: ["Elsevier", "#df6820"],
  tsinghua: ["Tsinghua University Press", "#754093"],
  pnas: ["National Academy of Sciences", "#32698c"],
  ieee: ["IEEE", "#087cad"],
  mdpi: ["MDPI", "#416986"],
  frontiers: ["Frontiers", "#43884e"],
  taylor: ["Taylor & Francis", "#285598"],
  unknown: ["", "#8491a1"],
};

const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/^the\s+/, "").replaceAll("&", "and").replace(/[^\p{L}\p{N}]/gu, "");
const titles = new Map<string, string>();
const identifiers = new Map<string, string>();
for (const [group, title, ids, alias] of journalCatalog) {
  for (const name of [title, alias].filter(Boolean))
    titles.set(normalize(name), group);
  for (const id of ids.split(" ").filter(Boolean))
    identifiers.set(id.replace("-", ""), group);
}
const names: Record<string, string> = {
  americanchemicalsociety: "acs",
  americanchemicalsocietyacs: "acs",
  springernature: "springer",
  springernaturebv: "springer",
  springerscienceandbusinessmediallc: "springer",
  naturepublishinggroup: "springer",
  natureportfolio: "springer",
  springerverlag: "springer",
  johnwileyandsonsinc: "wiley",
  wileyvch: "wiley",
  wileyvchgmbh: "wiley",
  americanphysicalsocietyaps: "aps",
  americaninstituteofphysics: "aip",
  opticalsocietyofamerica: "optica",
  opticalsociety: "optica",
  opticapublishinggroup: "optica",
  elsevierbv: "elsevier",
  elsevierltd: "elsevier",
  cellpress: "elsevier",
  royalsocietyofchemistryrsc: "rsc",
  ioppublishing: "iop",
  americanassociationfortheadvancementofscienceaaas: "aaas",
  frontiersmediasa: "frontiers",
  multidisciplinarydigitalpublishinginstitute: "mdpi",
  informauklimited: "taylor",
  instituteofelectricalandelectronicsengineersieee: "ieee",
};
for (const [id, [label]] of Object.entries(publishers)) {
  if (label)
    names[normalize(label)] = id;
}
const prefixes: Record<string, string> = {
  "10.1146": "annual",
  "10.1021": "acs",
  "10.1038": "springer",
  "10.1002": "wiley",
  "10.1103": "aps",
  "10.1063": "aip",
  "10.1364": "optica",
  "10.1126": "aaas",
  "10.1039": "rsc",
  "10.1088": "iop",
  "10.1016": "elsevier",
  "10.1073": "pnas",
  "10.1109": "ieee",
  "10.3390": "mdpi",
  "10.3389": "frontiers",
};

export function publisherEvidence(entry: StoredTimelineEntry) {
  const ids = entry.publishing?.issn?.toUpperCase().match(/\b\d{4}-?\d{3}[\dX]\b/g) ?? [];
  const matches = new Set(ids.map(id => identifiers.get(id.replace("-", ""))).filter(Boolean));
  if (matches.size)
    return { rank: 4, id: matches.size === 1 ? [...matches][0]! : "unknown" };
  const publisher = normalize(entry.publishing?.publisher || "");
  if (Object.hasOwn(names, publisher))
    return { rank: 3, id: names[publisher] };
  const exact = titles.get(normalize(entry.journalTitle || ""));
  if (exact)
    return { rank: 2, id: exact };
  const prefix = entry.doi?.trim().match(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9})\/\S+/i)?.[1];
  if (prefix && prefixes[prefix] && !publisher)
    return { rank: 1, id: prefixes[prefix] };
  return { rank: 0, id: "unknown" };
}

export function journalPublishers(rows: { journal: string; entry: StoredTimelineEntry }[]) {
  const best = new Map<string, ReturnType<typeof publisherEvidence>>();
  for (const { journal, entry } of rows) {
    const next = publisherEvidence(entry);
    const prev = best.get(journal);
    if (!prev || next.rank > prev.rank)
      best.set(journal, next);
    else if (next.rank === prev.rank && next.id !== prev.id)
      best.set(journal, { rank: next.rank, id: "unknown" });
  }
  return new Map([...best].map(([key, ev]) => [key, `publisher:${key === "?" ? "unknown" : ev.id}`]));
}

export function withLocalIssn(entry: StoredTimelineEntry) {
  if (entry.publishing?.issn)
    return entry;
  try {
    const item = Zotero.Items.getByLibraryAndKey(entry.libraryID, entry.itemKey);
    const issn = item && !item.deleted && String(item.getField("ISSN") || "").trim();
    if (issn)
      return { ...entry, publishing: { ...entry.publishing, issn } };
  }
  catch {
    // Detached records retain their existing title and DOI evidence.
  }
  return entry;
}
