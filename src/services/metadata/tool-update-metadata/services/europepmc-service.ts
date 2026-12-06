import type { TransformedData } from "./base-service";
import { parseResponseJSON, requestServiceGET } from "../../../../utils/http";
import { normalizeDOI } from "../policy";
import { defineService } from "./base-service";

export interface EuropePMCResult {
  pmid?: string;
  pmcid?: string;
  doi?: string;
  title?: string;
  pubYear?: string;
  firstPublicationDate?: string;
  pageInfo?: string;
  abstractText?: string;
  pubTypeList?: { pubType?: string[] };
  authorList?: {
    author?: {
      firstName?: string;
      lastName?: string;
      fullName?: string;
      collectiveName?: string;
    }[];
  };
  journalInfo?: {
    volume?: string;
    issue?: string;
    yearOfPublication?: number;
    dateOfPublication?: string;
    journal?: {
      title?: string;
      medlineAbbreviation?: string;
      isoabbreviation?: string;
      issn?: string;
      essn?: string;
    };
  };
}

export interface EuropePMCResponse {
  resultList?: {
    result?: EuropePMCResult[];
  };
}

function cleanAbstract(raw: string): string {
  return raw
    .replace(/<(?:h[1-6]|title)\b[^>]*>[\s\S]*?<\/(?:h[1-6]|title)>/gi, "")
    .replace(/<\/?(?:sub|sup|i|b|em|strong|italic|bold|span)\b[^>]*>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function transformEuropePMCResult(entry: EuropePMCResult): TransformedData {
  if (!entry || typeof entry !== "object")
    return {};

  const result: TransformedData = {};
  const pubTypes = (entry.pubTypeList?.pubType || []).map(t => t.toLowerCase());
  if (pubTypes.some(t => t.includes("preprint")))
    result.itemType = "preprint";
  else if (pubTypes.some(t => t.includes("congress") || t.includes("conference")))
    result.itemType = "conferencePaper";
  else
    result.itemType = "journalArticle";

  if (entry.title && typeof entry.title === "string")
    result.title = entry.title.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().replace(/\.$/, "");

  const doi = normalizeDOI(entry.doi);
  if (doi)
    result.DOI = doi;

  const authors = entry.authorList?.author;
  if (Array.isArray(authors) && authors.length > 0) {
    const creators = authors.map((author) => {
      if (author.collectiveName?.trim())
        return { creatorType: "author" as const, name: author.collectiveName.trim() };
      const last = String(author.lastName || "").trim();
      const first = String(author.firstName || "").trim();
      if (last)
        return { creatorType: "author" as const, firstName: first, lastName: last };
      if (author.fullName?.trim())
        return { creatorType: "author" as const, name: author.fullName.trim() };
      return null;
    }).filter(Boolean) as (_ZoteroTypes.Item.Creator | _ZoteroTypes.Item.CreatorJSON)[];
    if (creators.length)
      result.creators = creators;
  }

  const journal = entry.journalInfo?.journal;
  if (journal?.title?.trim())
    result.publicationTitle = journal.title.trim();
  const abbr = journal?.isoabbreviation?.trim() || journal?.medlineAbbreviation?.trim();
  if (abbr)
    result.journalAbbreviation = abbr;
  const issn = journal?.issn?.trim() || journal?.essn?.trim();
  if (issn)
    result.ISSN = issn;

  if (entry.journalInfo?.volume?.trim())
    result.volume = entry.journalInfo.volume.trim();
  if (entry.journalInfo?.issue?.trim())
    result.issue = entry.journalInfo.issue.trim();
  if (entry.pageInfo?.trim())
    result.pages = entry.pageInfo.trim();

  const date = entry.firstPublicationDate?.trim()
    || (entry.journalInfo?.yearOfPublication ? String(entry.journalInfo.yearOfPublication) : "")
    || entry.pubYear?.trim()
    || "";
  if (date)
    result.date = date;

  if (entry.abstractText) {
    const cleaned = cleanAbstract(entry.abstractText);
    if (cleaned)
      result.abstractNote = cleaned;
  }

  result.libraryCatalog = "Europe PMC";
  return result;
}

export function buildEuropePMCQueryURL(identifiers: { PMID?: string; PMCID?: string }): string | undefined {
  const pmid = String(identifiers.PMID || "").trim();
  if (/^\d+$/.test(pmid))
    return `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:${pmid}%20AND%20SRC:MED&resultType=core&format=json&pageSize=1`;
  const pmcid = String(identifiers.PMCID || "").trim().toUpperCase();
  if (/^PMC\d+$/.test(pmcid))
    return `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=PMCID:${pmcid}&resultType=core&format=json&pageSize=1`;
  return undefined;
}

export const EuropePMCService = defineService<EuropePMCResult>({
  id: "europepmc-service",
  lookup: "identifier",
  name: "Europe PMC Service",
  cooldown: 50,
  shouldApply: ({ identifiers }) => Boolean(buildEuropePMCQueryURL(identifiers)),

  async fetch({ identifiers, signal, debug }) {
    const url = buildEuropePMCQueryURL(identifiers);
    if (!url)
      return undefined;
    debug(`Querying Europe PMC API: ${url}`);
    try {
      const res = await requestServiceGET("europepmc", url, {
        timeout: 12_000,
        headers: {
          "Accept": "application/json",
          "User-Agent": "Zotero MetaFlow (https://github.com/groele/Zotero-MetaFlow)",
        },
      }, signal);
      if (res.status === 200 && res.response) {
        const parsed = parseResponseJSON<EuropePMCResponse>(res);
        const entry = parsed?.resultList?.result?.[0];
        if (entry && (entry.title || entry.doi || entry.pmid || entry.pmcid))
          return entry;
      }
      return undefined;
    }
    catch (error) {
      signal?.throwIfAborted();
      debug(`Europe PMC query error: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }
  },

  transform: (response: EuropePMCResult): TransformedData => transformEuropePMCResult(response),
});
