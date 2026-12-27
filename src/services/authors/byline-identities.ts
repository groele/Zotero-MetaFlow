import type { AuthorIdentityEvidence } from "../publication-timeline/author-stats-types";
import type { PreparedAuthorPaper } from "./analysis-identities";
import { extractValidatedVerifiedOrcid } from "./author-attribution";
import { normalizeOpenAlexAuthorId } from "./research-team";

type Signature = PreparedAuthorPaper["authors"][number];
interface Occurrence {
  author: Signature;
  row: PreparedAuthorPaper;
  orcid: string | null;
  alex: string | null;
  id: string;
  name: string;
}

function append<T>(map: Map<string, T[]>, key: string, value: T) {
  const existing = map.get(key);
  if (existing)
    existing.push(value);
  else
    map.set(key, [value]);
}

function tokens(value: string): string[] {
  return value.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/['’]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
}

// Supplied identifiers are evidence rather than permission to collapse arbitrary
// names. Compare every variant to a full spelling, never to a chain of initials.
function compatible(a: string, b: string) {
  const left = tokens(a);
  const right = tokens(b);
  if (!left.length || !right.length)
    return false;
  if (left.join("") === right.join(""))
    return true;
  if (left.length < 2 || right.length < 2)
    return false;
  const [short, long] = left.length <= right.length ? [left, right] : [right, left];
  const partsMatch = (x: string, y: string) => x === y || ((x.length === 1 || y.length === 1) && x[0] === y[0]);
  return [short, [...short].reverse()].some((s) => {
    if (s.at(-1) !== long.at(-1) || s.at(-1)!.length < 2 || !partsMatch(s[0], long[0]))
      return false;
    return s.slice(1, -1).every((part, i) => partsMatch(part, long[i + 1]));
  });
}

function quarantine(occurrence: Occurrence, reason: string) {
  const { author, row } = occurrence;
  author.identityIssue = reason;
  const attr = row.verifiedAttr;
  attr?.matchedByKey.delete(author.key);
  attr?.verifiedCorrespondingKeys.delete(author.key);
  if (!attr?.matchedByKey.size)
    row.verifiedAttr = null;
  occurrence.id = "";
  occurrence.orcid = occurrence.alex = null;
}

function collect(rows: PreparedAuthorPaper[]) {
  const occurrences: Occurrence[] = [];
  for (const row of rows) {
    const seen = new Map<string, Occurrence>();
    for (const author of row.authors) {
      const meta = row.verifiedAttr?.matchedByKey.get(author.key);
      const orcid = extractValidatedVerifiedOrcid(meta);
      const alex = normalizeOpenAlexAuthorId(meta?.openAlexID);
      const current = { author, row, orcid, alex, id: "", name: author.key };
      occurrences.push(current);
      author.originalKey = author.key;
      author.byline = author.displayName;
      author.identityIssue = author.matchIssue ?? (author.ambiguous ? "ambiguous" : undefined);
      if (!orcid && !alex && !author.identityIssue) {
        const creator = row.paper.creators[author.rawIndex];
        const given = String(creator?.firstName || "").trim();
        if (given && /^\p{Script=Latin}\.?(?:[\s-]*\p{Script=Latin}\.)*$/u.test(given))
          author.identityIssue = "weak";
      }
      for (const id of [orcid, alex]) {
        if (!id)
          continue;
        const earlier = seen.get(id);
        if (earlier) {
          quarantine(earlier, "collision");
          quarantine(current, "collision");
        }
        else {
          seen.set(id, current);
        }
      }
    }
  }
  return occurrences;
}

function indexIdentifiers(occurrences: Occurrence[]) {
  const links = new Map<string, string | null>();
  for (const { alex, orcid } of occurrences) {
    if (alex && orcid)
      links.set(alex, links.has(alex) && links.get(alex) !== orcid ? null : orcid);
  }
  const ids = new Map<string, Occurrence[]>();
  for (const o of occurrences) {
    if (!o.orcid && !o.alex)
      continue;
    if (o.alex && links.get(o.alex) === null)
      o.author.identityIssue = "conflict";
    o.id = o.orcid || (o.alex && links.get(o.alex)) || o.alex!;
    append(ids, o.id, o);
  }
  for (const group of ids.values()) {
    if (group.length < 2)
      continue;
    // This also catches collisions formed indirectly by a unique ID bridge.
    const observed = new Map<PreparedAuthorPaper, Occurrence>();
    const aliases = new Map<string, string>();
    for (const o of group) {
      const earlier = observed.get(o.row);
      if (earlier) {
        quarantine(earlier, "collision");
        quarantine(o, "collision");
      }
      else {
        observed.set(o.row, o);
      }
    }
    for (const o of group) {
      if (o.id)
        aliases.set(o.name, o.author.byline!);
    }
    if (aliases.size < 2)
      continue;
    const names = [...aliases.values()].sort((a, b) => b.length - a.length || a.localeCompare(b));
    const reference = names[0];
    if (!names.every(name => compatible(name, reference))) {
      for (const o of group)
        o.author.identityIssue ??= "incompatible";
      continue;
    }
    const primary = [...aliases.keys()].sort()[0];
    for (const o of group) {
      if (o.id)
        o.name = primary;
    }
  }
}

function rekey(o: Occurrence, target: string, suffix: string) {
  const { author, row } = o;
  const key = author.key;
  author.key = target;
  if (suffix)
    author.displayName += ` · ${suffix}`;
  const attr = row.verifiedAttr;
  const meta = attr?.matchedByKey.get(key);
  if (meta && attr && key !== target) {
    attr.matchedByKey.delete(key);
    attr.matchedByKey.set(target, meta);
    if (attr.verifiedCorrespondingKeys.delete(key))
      attr.verifiedCorrespondingKeys.add(target);
  }
}

function summarize(group: Occurrence[], split: boolean) {
  const reasons = new Set<string>();
  const variations = new Set<string>();
  const alex = new Set<string>();
  let orcid: string | null = null;
  let linkedPapers = 0;
  for (const o of group) {
    variations.add(o.author.byline!);
    if (o.id)
      linkedPapers++;
    if (o.author.identityIssue)
      reasons.add(o.author.identityIssue);
    if (o.alex)
      alex.add(o.alex);
    orcid ??= o.orcid;
  }
  if (split && !linkedPapers)
    reasons.add("unresolved");
  if (alex.size > 1)
    reasons.add("multiple");
  if (!linkedPapers && variations.size > 1)
    reasons.add("variants");
  const ev: AuthorIdentityEvidence = {
    status: reasons.size ? "review" : linkedPapers ? "verified" : "name",
    aliases: [...variations].sort((a, b) => a.localeCompare(b)),
    orcid,
    openAlexId: alex.size === 1 ? [...alex][0] : null,
    linkedPapers,
    reasons: [...reasons].sort(),
  };
  for (const o of group)
    o.author.identityEvidence = ev;
}

/** Operates on fresh analysis objects, never on user records or cached payloads. */
export function resolveBylineIdentities(rows: PreparedAuthorPaper[]) {
  const occurrences = collect(rows);
  indexIdentifiers(occurrences);
  const byName = new Map<string, Map<string, Occurrence[]>>();
  const redirected = new Set<string>();
  for (const o of occurrences) {
    const buckets = byName.get(o.name) ?? new Map<string, Occurrence[]>();
    append(buckets, o.id, o);
    byName.set(o.name, buckets);
    if (o.name !== o.author.originalKey)
      redirected.add(o.author.originalKey!);
  }
  for (const [name, buckets] of byName) {
    const split = buckets.size > 1 || redirected.has(name);
    for (const [id, group] of buckets) {
      const suffix = split ? id || "?" : "";
      const key = suffix ? `${name}##${suffix}` : name;
      summarize(group, split);
      for (const o of group)
        rekey(o, key, suffix);
    }
  }
}
