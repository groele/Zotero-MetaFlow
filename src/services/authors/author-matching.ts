import type { OpenAlexAuthorship } from "../metadata/tool-update-metadata/services/openalex-service";
import type { AuthorMatchIssue, AuthorMatchMethod, LocalSignature } from "./author-signature";
import type { RawCreatorLike } from "./primary-creators";
import { normalizeValidOrcid } from "./author-lookup";
import { compatibleMiddle, isGroupSignature, localSignature, middleKey, remoteParts } from "./author-signature";

type Index = Map<string, LocalSignature[]>;
interface Candidate {
  creator: LocalSignature;
  method: AuthorMatchMethod;
}

function add(index: Index, key: string, creator: LocalSignature) {
  if (!key)
    return;
  const group = index.get(key);
  if (group)
    group.push(creator);
  else
    index.set(key, [creator]);
}

function createIndex(creators: readonly RawCreatorLike[]) {
  const exact: Index = new Map();
  const middle: Index = new Map();
  const partial: Index = new Map();
  const incomplete: Index = new Map();
  creators.forEach((creator, index) => {
    const local = localSignature(creator, index);
    if (!local)
      return;
    for (const key of local.strong.keys())
      add(exact, key, local);
    for (const key of local.weak)
      add(partial, key, local);
    if (local.strong.size)
      add(middle, middleKey(local.parts.given, local.parts.family), local);
    else
      add(incomplete, (local.parts.given ? `${local.parts.given[0]} ` : "") + local.parts.family, local);
  });
  return { exact, middle, partial, incomplete };
}

function findCandidates(index: ReturnType<typeof createIndex>, name: string) {
  const matches = new Map<number, Candidate>();
  const weak = new Set<number>();
  if (!name || isGroupSignature(name))
    return { matches, weak };
  const { key, family, given, initialOnly } = remoteParts(name);
  for (const creator of index.exact.get(key) ?? []) {
    let method = creator.strong.get(key)!;
    if (method === "full" && name.toLowerCase() !== creator.label.toLowerCase())
      method = "orthography";
    matches.set(creator.index, { creator, method });
  }
  if (given && !initialOnly) {
    for (const local of index.middle.get(middleKey(given, family)) ?? []) {
      if (!matches.has(local.index) && compatibleMiddle(local.parts.given, given))
        matches.set(local.index, { creator: local, method: "middle" });
    }
  }
  for (const local of index.partial.get(key) ?? [])
    weak.add(local.index);
  // When the local given name is absent/abbreviated, even a unique full
  // upstream name can only supply a hint. No metadata is attached to it.
  if (given) {
    for (const hint of [`${given[0]} ${family}`, family]) {
      for (const local of index.incomplete.get(hint) ?? [])
        weak.add(local.index);
    }
  }
  return { matches, weak };
}

export function canonicalOpenAlexID(value: unknown) {
  return String(value || "").trim().match(/^(?:https?:\/\/openalex\.org\/)?(A[1-9]\d*)\/?$/i)?.[1]?.toUpperCase();
}

function duplicateIdentifiers(authorships: readonly OpenAlexAuthorship[]) {
  const seen = new Map<string, number>();
  const collisions = new Set<number>();
  authorships.forEach((row, index) => {
    for (const id of [canonicalOpenAlexID(row?.author?.id), normalizeValidOrcid(row?.author?.orcid)]) {
      if (!id)
        continue;
      const previous = seen.get(id);
      if (previous !== undefined) {
        collisions.add(index);
        collisions.add(previous);
      }
      seen.set(id, index);
    }
  });
  return collisions;
}

/** Require a one-to-one link within the paper, independent of byline order. */
export function matchPaperAuthors(creators: readonly RawCreatorLike[], authorships: readonly OpenAlexAuthorship[]) {
  const index = createIndex(creators);
  const duplicates = duplicateIdentifiers(authorships);
  const claims = new Map<number, number>();
  const matches = new Map<number, Candidate>();
  const problems = new Map<number, AuthorMatchIssue["reason"]>();
  const flag = (i: number, reason: AuthorMatchIssue["reason"]) => {
    if (!problems.has(i) || reason === "conflict" || (problems.get(i) === "weak" && reason === "ambiguous"))
      problems.set(i, reason);
  };
  authorships.forEach((row, position) => {
    const names = new Set([row?.author?.display_name, row?.raw_author_name].map(n => String(n || "").trim()).filter(Boolean));
    const sources = Array.from(names, name => findCandidates(index, name));
    const candidates = new Map<number, Candidate>();
    for (const { matches, weak } of sources) {
      for (const [i, candidate] of matches)
        candidates.set(i, candidate);
      for (const i of weak)
        flag(i, "weak");
    }
    for (const [i, candidate] of candidates) {
      if (duplicates.has(position) || sources.some(s => !s.matches.has(i) && !s.weak.has(i))) {
        flag(i, "conflict");
        continue;
      }
      if (candidates.size !== 1 || claims.has(i)) {
        flag(i, "ambiguous");
        continue;
      }
      claims.set(i, position);
      matches.set(position, candidate);
    }
  });
  for (const [i, position] of claims) {
    if (problems.get(i) === "weak")
      problems.delete(i);
    if (problems.has(i))
      matches.delete(position);
  }
  const issues: AuthorMatchIssue[] = Array.from(problems, ([creatorIndex, reason]) => ({ creatorIndex, reason }));
  return { matches, issues };
}
