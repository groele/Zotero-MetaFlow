export function sampleTerms(query: string) {
  return query.toLowerCase().split(/\s+/).map(term => term.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:)/, "")).filter(Boolean);
}

export function matchesSample(terms: string[], fields: (string | undefined | null)[]) {
  const text = fields.join(" ").toLowerCase();
  return terms.every(term => text.includes(term));
}

export function compareSampleValues<T extends string | number>(a: T | null, b: T | null, asc: boolean) {
  if (a === null || b === null)
    return Number(a === null) - Number(b === null);
  return (a < b ? -1 : a > b ? 1 : 0) * (asc ? 1 : -1);
}
