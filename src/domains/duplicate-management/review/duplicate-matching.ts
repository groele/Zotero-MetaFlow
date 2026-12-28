import type { TransformedData } from "../../../services/metadata/tool-update-metadata/services/base-service";
import { firstCreator, normalizeArxiv } from "../../../services/metadata/review-policy";
import { normalizeDOI } from "../../../services/metadata/tool-update-metadata/policy";
import { bookIdentity, compatibleIdentities } from "./merge-eligibility";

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

function identityKeys(data: TransformedData, needed?: ReadonlySet<string>): string[] {
  const doi = !needed || needed.has("doi") ? normalizeDOI(data.DOI) : "";
  const arxiv = !needed || needed.has("arxiv") ? normalizeArxiv(data.url || "") || normalizeArxiv(data.DOI || "") : "";
  const pmid = needed && !needed.has("pmid") ? "" : extractExtraIdentifier(data.extra, /(?:^|\n)\s*PMID\s*[:#]\s*(\d{5,9})\b/i);
  const pmcid = needed && !needed.has("pmcid") ? "" : extractExtraIdentifier(data.extra, /(?:^|\n)\s*PMCID\s*[:#]\s*(PMC\d{4,10})\b/i).toUpperCase();
  const isbn = !needed || needed.has("isbn") ? bookIdentity(data) : "";
  return [
    doi && `doi:${doi}`,
    arxiv && `arxiv:${arxiv.replace(/v\d+$/, "")}`,
    pmid && `pmid:${pmid}`,
    pmcid && `pmcid:${pmcid}`,
    isbn && `isbn:${isbn}`,
  ];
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
  const selectedTitles = new Set<string>();
  const needed = new Set<string>();
  // On a sparse search avoid resolving every item's preprint identifiers or creators.
  const sparse = selected.size > 0 && selected.size < records.length && records.length > 64;
  const selectedKeys = new Set<string>();
  const checkPreprintPublished = sparse || (records.some(r => r.preprint) && records.some(r => !r.preprint));

  if (sparse) {
    for (const record of records) {
      if (!selected.has(record.id))
        continue;
      for (const key of identityKeys(record.data)) {
        if (key) {
          selectedKeys.add(key);
          needed.add(key.slice(0, key.indexOf(":")));
        }
      }
      const normalizedTitle = normalizeComparisonTitle(record.data.title);
      if (normalizedTitle.length >= 12)
        selectedTitles.add(normalizedTitle);
    }
  }

  const indexed: { record: DuplicateRecord; year?: number; keys: string[] }[] = [];
  const buckets = new Map<string, typeof indexed>();

  let scanned = 0;
  for (const record of records) {
    if (++scanned % 250 === 0)
      yield { kind: "checkpoint", stage: "index", processed: scanned };
    const isSel = selected.has(record.id);
    const ids = identityKeys(record.data, sparse ? needed : undefined);
    const normalizedTitle = !sparse || selectedTitles.size ? normalizeComparisonTitle(record.data.title) : "";
    const titleCandidate = normalizedTitle.length >= 12 && (!sparse || isSel || selectedTitles.has(normalizedTitle));
    if (sparse && !isSel && !titleCandidate && !ids.some(key => key && selectedKeys.has(key)))
      continue;
    const year = extractYear(record.data.date);
    const needTitleCreator = titleCandidate && (checkPreprintPublished || Boolean(year));
    const creator = needTitleCreator ? firstCreator(record.data) : "";
    const title = normalizedTitle.length >= 12 && year && creator ? `${normalizedTitle}:${year}:${creator}` : "";
    const prepub = checkPreprintPublished && normalizedTitle.length >= 12 && creator ? `${normalizedTitle}:${creator}` : "";

    const keys = [
      ids[0],
      title && `title:${title}`,
      ...ids.slice(1),
      prepub && `prepub:${prepub}`,
    ].filter(Boolean).map(key => `${record.libraryID}:${key}`);

    const entry = { record, year, keys };
    indexed.push(entry);
    for (const key of entry.keys) {
      if (!buckets.has(key))
        buckets.set(key, []);
      buckets.get(key)!.push(entry);
    }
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
      && compatibleIdentities([a.record, b.record]);
    return { left: a.record, right: b.record, reason, mergeable };
  };

  if (options.compact) {
    for (const kind of [":doi:", ":arxiv:", ":pmid:", ":pmcid:", ":isbn:", ":title:", ":prepub:"]) {
      for (const [key, entries] of buckets) {
        if (!key.includes(kind) || entries.length < 2)
          continue;
        const reason = reasonFromBucketKey(key);
        // A preprint in an unrelated bucket must not trigger a quadratic walk
        // over papers that are all the same publication type.
        if (reason === "preprint-published" && !entries.some(e => e.record.preprint !== entries[0].record.preprint))
          continue;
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
        const pairKey = left.id < right.id ? `${left.id}:${right.id}` : `${right.id}:${left.id}`;
        if (seen.has(pairKey))
          continue;
        const pair = buildPair(a, b, reason);
        if (!pair)
          continue;
        seen.add(pairKey);
        yield { kind: "pair", pair };
      }
    }
  }
}
