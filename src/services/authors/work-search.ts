import { normalizeDOI } from "../metadata/tool-update-metadata/policy";

/** Search only. Never use this normalization to identify authors or merge works. */
export function foldWorkText(value: string) {
  return value.normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/<\/?(?:i|b|sub|sup|em|strong)>/g, "")
    .replace(/ß/g, "ss")
    .replace(/ø/g, "o")
    .replace(/ł/g, "l")
    .replace(/[‐‑‒–−]/g, "-")
    .replace(/[\s,，·]+/g, " ")
    .trim();
}

/** A complete pasted link identifies one work. Plain fragments remain substring searches. */
export function workSearch(query: string) {
  const links: string[] = [];
  const dois: string[] = [];
  const words: string[] = [];
  for (const token of query.trim().split(/\s+/)) {
    const work = token.match(/^https?:\/\/(?:www\.)?openalex\.org\/(w[1-9]\d*)\/?(?:[?#].*)?$/i);
    if (work) {
      links.push(work[1].toUpperCase());
      continue;
    }
    if (/^https?:\/\/(?:dx\.)?doi\.org\/10\.\d{4,9}\/\S/i.test(token)) {
      const doi = normalizeDOI(token);
      if (doi) {
        dois.push(doi);
        continue;
      }
    }
    words.push(token);
  }
  const text = foldWorkText(words.join(" "));
  return {
    key: JSON.stringify([text, links, dois]),
    terms: text ? text.split(" ") : [],
    hasLinks: links.length > 0 || dois.length > 0,
    accepts(doi?: string, id?: string) {
      return (!links.length || links.every(link => id === link))
        && (!dois.length || dois.every(link => normalizeDOI(doi) === link));
    },
  };
}
