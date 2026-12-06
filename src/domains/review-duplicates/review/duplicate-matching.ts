import type { TransformedData } from "../../../services/metadata/tool-update-metadata/services/base-service";
import { firstCreator, normalizeArxiv, normalizeISBN } from "../../../services/metadata/review-policy";
import { normalizeDOI } from "../../../services/metadata/tool-update-metadata/policy";

export interface DuplicateRecord {
  id: number;
  libraryID: number;
  data: TransformedData;
  preprint: boolean;
}
export type DuplicateReason = "doi" | "title" | "arxiv" | "pmid" | "pmcid" | "isbn" | "preprint-published";

export interface DuplicatePair {
  left: DuplicateRecord;
  right: DuplicateRecord;
  reason: DuplicateReason;
  mergeable: boolean;
}

export type DuplicateMatchEvent = { kind: "checkpoint"; stage: "index" | "match"; processed: number } | { kind: "pair"; pair: DuplicatePair };

function normalizeComparisonTitle(title?: string): string {
  return (title || "").normalize("NFKC").replace(/<[^>]*>/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function extractYear(date?: string): number | undefined {
  const m = date?.match(/\b(1[5-9]\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : undefined;
}

function extractExtraIdentifier(extra: string | undefined, pattern: RegExp): string {
  if (!extra)
    return "";
  return extra.match(pattern)?.[1]?.trim() || "";
}

function extractISBN(data: TransformedData): string {
  if (data.itemType !== "book" && data.itemType !== "bookSection")
    return "";
  const raw = String(data.ISBN || "");
  if (!raw)
    return "";
  const match = raw.match(/(?:97[89][ -]?)?(?:\d[ -]?){9}[\dX]/i)?.[0];
  return match ? normalizeISBN(match) : "";
}

function reasonFromBucketKey(key: string): DuplicateReason {
  if (key.includes(":doi:"))
    return "doi";
  if (key.includes(":arxiv:"))
    return "arxiv";
  if (key.includes(":pmid:"))
    return "pmid";
  if (key.includes(":pmcid:"))
    return "pmcid";
  if (key.includes(":isbn:"))
    return "isbn";
  if (key.includes(":prepub:"))
    return "preprint-published";
  return "title";
}

function isPreprintPublishedPairValid(a: DuplicateRecord, b: DuplicateRecord, yearA?: number, yearB?: number): boolean {
  if (a.preprint === b.preprint)
    return false;
  if (yearA !== undefined && yearB !== undefined && Math.abs(yearA - yearB) > 2)
    return false;
  return true;
}

export function duplicatePairs(selected: Set<number>, records: DuplicateRecord[]): DuplicatePair[] {
  const pairs: DuplicatePair[] = [];
  for (const event of duplicateMatchEvents(selected, records)) {
    if (event.kind === "pair")
      pairs.push(event.pair);
  }
  return pairs;
}

export interface DuplicateMatchOptions {
  compact?: boolean;
  accept?: (pair: DuplicatePair) => boolean;
  merge?: (pair: DuplicatePair) => boolean;
}

export function* duplicateMatchEvents(selected: Set<number>, records: DuplicateRecord[], options: DuplicateMatchOptions = {}): Generator<DuplicateMatchEvent> {
  let selectedTitles: Set<string> | undefined;
  let selectedPreprintTitles: Set<string> | undefined;
  let hasPreprintRecords = false;
  let hasPublishedRecords = false;
  for (const record of records) {
    if (record.preprint)
      hasPreprintRecords = true;
    else
      hasPublishedRecords = true;
    if (hasPreprintRecords && hasPublishedRecords)
      break;
  }
  const checkPreprintPublished = hasPreprintRecords && hasPublishedRecords;

  if (selected.size > 0 && selected.size < records.length && records.length > 64) {
    selectedTitles = new Set<string>();
    if (checkPreprintPublished)
      selectedPreprintTitles = new Set<string>();
    for (const record of records) {
      if (!selected.has(record.id))
        continue;
      const normalizedTitle = normalizeComparisonTitle(record.data.title);
      const year = record.data.date?.match(/\b\d{4}\b/)?.[0] || "";
      if (normalizedTitle.length >= 12) {
        if (year)
          selectedTitles.add(`${normalizedTitle}::${year}`);
        if (selectedPreprintTitles)
          selectedPreprintTitles.add(normalizedTitle);
      }
    }
  }

  const indexed: { record: DuplicateRecord; doi: string; arxiv: string; year?: number; keys: string[] }[] = [];
  const buckets = new Map<string, typeof indexed>();

  for (const record of records) {
    const doi = normalizeDOI(record.data.DOI);
    const arxiv = normalizeArxiv(record.data.url || "") || normalizeArxiv(record.data.DOI || "");
    const extra = String(record.data.extra || "");
    const pmid = extractExtraIdentifier(extra, /(?:^|\n)\s*PMID\s*[:#]\s*(\d{5,9})\b/i);
    const pmcid = extractExtraIdentifier(extra, /(?:^|\n)\s*PMCID\s*[:#]\s*(PMC\d{4,10})\b/i).toUpperCase();
    const isbn = extractISBN(record.data);

    const normalizedTitle = normalizeComparisonTitle(record.data.title);
    const year = extractYear(record.data.date);
    const isSel = selected.has(record.id);
    const needTitleCreator = normalizedTitle.length >= 12 && (
      (Boolean(year) && (isSel || !selectedTitles || selectedTitles.has(`${normalizedTitle}::${year}`)))
      || (checkPreprintPublished && (isSel || !selectedPreprintTitles || selectedPreprintTitles.has(normalizedTitle)))
    );
    const creator = needTitleCreator ? firstCreator(record.data) : "";
    const title = normalizedTitle.length >= 12 && year && creator ? `${normalizedTitle}:${year}:${creator}` : "";
    const prepub = checkPreprintPublished && normalizedTitle.length >= 12 && creator ? `${normalizedTitle}:${creator}` : "";

    const keys = [
      doi && `doi:${doi}`,
      title && `title:${title}`,
      arxiv && `arxiv:${arxiv.replace(/v\d+$/, "")}`,
      pmid && `pmid:${pmid}`,
      pmcid && `pmcid:${pmcid}`,
      isbn && `isbn:${isbn}`,
      prepub && `prepub:${prepub}`,
    ].filter(Boolean).map(key => `${record.libraryID}:${key}`);

    const entry = { record, doi, arxiv, year, keys };
    indexed.push(entry);
    for (const key of entry.keys) {
      if (!buckets.has(key))
        buckets.set(key, []);
      buckets.get(key)!.push(entry);
    }
    if (indexed.length % 250 === 0)
      yield { kind: "checkpoint", stage: "index", processed: indexed.length };
  }

  const seen = new Set<string>();
  let processed = 0;

  const buildPair = (
    a: (typeof indexed)[number],
    b: (typeof indexed)[number],
    reason: DuplicateReason,
  ): DuplicatePair | undefined => {
    if (reason === "preprint-published" && !isPreprintPublishedPairValid(a.record, b.record, a.year, b.year))
      return undefined;
    const mergeable = reason !== "preprint-published"
      && a.record.data.itemType === b.record.data.itemType
      && a.record.preprint === b.record.preprint
      && !(a.doi && b.doi && a.doi !== b.doi)
      && !(a.arxiv && b.arxiv && a.arxiv !== b.arxiv);
    return { left: a.record, right: b.record, reason, mergeable };
  };

  if (options.compact) {
    for (const kind of [":doi:", ":arxiv:", ":pmid:", ":pmcid:", ":isbn:", ":title:", ":prepub:"]) {
      for (const [key, entries] of buckets) {
        if (!key.includes(kind) || entries.length < 2)
          continue;
        const reason = reasonFromBucketKey(key);
        for (const mergeOnly of [false, true]) {
          const remaining = new Set(entries);
          const roots = new Set(entries.filter(entry => selected.has(entry.record.id)));
          for (const root of roots) {
            remaining.delete(root);
            roots.delete(root);
            const queue = [root];
            for (let head = 0; head < queue.length; head++) {
              const a = queue[head];
              const candidates = selected.has(a.record.id) ? remaining : roots;
              for (const b of candidates) {
                if (++processed % 250 === 0)
                  yield { kind: "checkpoint", stage: "match", processed };
                const pair = buildPair(a, b, reason);
                if (!pair)
                  continue;
                if (options.accept && !options.accept(pair))
                  continue;
                if (mergeOnly && !(options.merge ? options.merge(pair) : pair.mergeable))
                  continue;
                remaining.delete(b);
                roots.delete(b);
                queue.push(b);
                const pairKey = a.record.id < b.record.id ? `${a.record.id}:${b.record.id}` : `${b.record.id}:${a.record.id}`;
                if (!seen.has(pairKey)) {
                  seen.add(pairKey);
                  yield { kind: "pair", pair };
                }
              }
            }
          }
        }
      }
    }
    return;
  }

  for (const a of indexed) {
    const left = a.record;
    if (!selected.has(left.id))
      continue;
    for (const key of a.keys) {
      const reason = reasonFromBucketKey(key);
      for (const b of buckets.get(key) || []) {
        if (++processed % 250 === 0)
          yield { kind: "checkpoint", stage: "match", processed };
        const right = b.record;
        if (left.id === right.id)
          continue;
        const pair = buildPair(a, b, reason);
        if (!pair)
          continue;
        const pairKey = [left.id, right.id].sort((x, y) => x - y).join(":");
        if (seen.has(pairKey))
          continue;
        seen.add(pairKey);
        yield { kind: "pair", pair };
      }
    }
  }
}
