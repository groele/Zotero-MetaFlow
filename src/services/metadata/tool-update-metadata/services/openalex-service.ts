import type { TransformedData } from "./base-service";
import { parseResponseJSON, requestServiceGET } from "../../../network/http";
import { getPref } from "../../../preferences/prefs";
import { extractJournalEntityFromOpenAlex } from "../../journal-entity";
import { normalizeDOI } from "../policy";
import { defineService } from "./base-service";

export interface OpenAlexInstitution {
  id?: string | null;
  display_name?: string | null;
  ror?: string | null;
  country_code?: string | null;
  type?: string | null;
}

export interface OpenAlexAuthorship {
  author_position?: string | null;
  is_corresponding?: boolean | null;
  raw_author_name?: string | null;
  raw_affiliation_strings?: string[] | null;
  author?: {
    id?: string | null;
    display_name?: string | null;
    orcid?: string | null;
  } | null;
  institutions?: OpenAlexInstitution[] | null;
}

export interface OpenAlexWork {
  id?: string;
  doi?: string;
  title?: string;
  display_name?: string;
  publication_year?: number;
  publication_date?: string;
  type?: string;
  is_retracted?: boolean;
  corresponding_author_ids?: string[] | null;
  corresponding_institution_ids?: string[] | null;
  open_access?: {
    is_oa?: boolean;
    oa_status?: string | null;
    oa_url?: string | null;
  } | null;
  best_oa_location?: {
    pdf_url?: string | null;
    landing_page_url?: string | null;
  } | null;
  grants?: {
    funder_display_name?: string | null;
    award_id?: string | null;
  }[] | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  biblio?: {
    volume?: string | number | null;
    issue?: string | number | null;
    first_page?: string | number | null;
    last_page?: string | number | null;
  };
  primary_location?: {
    landing_page_url?: string | null;
    source?: {
      id?: string | null;
      display_name?: string | null;
      host_organization_name?: string | null;
      issn_l?: string | null;
      issn?: string[] | null;
      type?: string | null;
    } | null;
  } | null;
  locations?: {
    landing_page_url?: string | null;
    source?: {
      id?: string | null;
      display_name?: string | null;
      issn_l?: string | null;
      issn?: string[] | null;
      type?: string | null;
    } | null;
  }[];
  authorships?: OpenAlexAuthorship[];
}

function reconstructOpenAlexAbstract(inverted?: Record<string, number[]> | null): string {
  if (!inverted || typeof inverted !== "object")
    return "";
  let maxIndex = -1;
  for (const positions of Object.values(inverted)) {
    if (Array.isArray(positions)) {
      for (const pos of positions) {
        if (Number.isInteger(pos) && pos >= 0 && pos < 20_000 && pos > maxIndex)
          maxIndex = pos;
      }
    }
  }
  if (maxIndex < 0)
    return "";
  const words = Array.from({ length: maxIndex + 1 }).fill("");
  for (const [word, positions] of Object.entries(inverted)) {
    if (!Array.isArray(positions))
      continue;
    for (const pos of positions) {
      if (Number.isInteger(pos) && pos >= 0 && pos <= maxIndex)
        words[pos] = word;
    }
  }
  return words.filter(Boolean).join(" ").replace(/^Abstract\s*[:.]?\s*/i, "").trim();
}

export function transformOpenAlexWork(work: OpenAlexWork): TransformedData {
  if (!work || typeof work !== "object")
    return {};

  const result: TransformedData = {};
  const sourceType = work.primary_location?.source?.type;
  if (work.type === "article" || sourceType === "journal")
    result.itemType = "journalArticle";
  else if (sourceType === "conference")
    result.itemType = "conferencePaper";
  else if (work.type === "preprint")
    result.itemType = "preprint";

  const title = String(work.title || work.display_name || "").trim();
  if (title)
    result.title = title;

  if (work.doi) {
    const doi = normalizeDOI(work.doi);
    if (doi)
      result.DOI = doi;
  }

  const volume = work.biblio?.volume !== undefined && work.biblio?.volume !== null ? String(work.biblio.volume).trim() : "";
  if (volume)
    result.volume = volume;

  const issue = work.biblio?.issue !== undefined && work.biblio?.issue !== null ? String(work.biblio.issue).trim() : "";
  if (issue)
    result.issue = issue;

  const firstPage = work.biblio?.first_page !== undefined && work.biblio?.first_page !== null ? String(work.biblio.first_page).trim() : "";
  const lastPage = work.biblio?.last_page !== undefined && work.biblio?.last_page !== null ? String(work.biblio.last_page).trim() : "";
  if (firstPage && lastPage)
    result.pages = firstPage === lastPage ? firstPage : `${firstPage}-${lastPage}`;
  else if (firstPage || lastPage)
    result.pages = firstPage || lastPage;

  const date = String(work.publication_date || work.publication_year || "").trim();
  if (date)
    result.date = date;

  const pubTitle = String(work.primary_location?.source?.display_name || "").trim();
  if (pubTitle) {
    if (result.itemType === "conferencePaper")
      result.proceedingsTitle = pubTitle;
    else
      result.publicationTitle = pubTitle;
  }

  const journalEntity = extractJournalEntityFromOpenAlex(work);
  if (journalEntity?.preferredISSN)
    result.ISSN = journalEntity.preferredISSN;

  if (Array.isArray(work.authorships) && work.authorships.length > 0) {
    const creators = work.authorships.map((entry) => {
      const displayName = String(entry?.author?.display_name || "").trim();
      if (!displayName)
        return null;
      if (typeof Zotero !== "undefined" && Zotero.Utilities?.cleanAuthor) {
        const parsed = Zotero.Utilities.cleanAuthor(displayName, "author", displayName.includes(","));
        if (parsed?.lastName)
          return { creatorType: "author" as const, firstName: parsed.firstName || "", lastName: parsed.lastName };
      }
      const parts = displayName.split(/\s+/);
      if (parts.length >= 2) {
        const lastName = parts.pop()!;
        const firstName = parts.join(" ");
        return { creatorType: "author" as const, firstName, lastName };
      }
      return { creatorType: "author" as const, name: displayName };
    }).filter(Boolean) as (_ZoteroTypes.Item.Creator | _ZoteroTypes.Item.CreatorJSON)[];
    if (creators.length)
      result.creators = creators;
  }

  const abstractText = reconstructOpenAlexAbstract(work.abstract_inverted_index);
  if (abstractText)
    result.abstractNote = abstractText;

  if (work.is_retracted === true) {
    result.crossrefEditorial = {
      incoming: [{ kind: "retracted" }],
      outgoing: [],
    };
  }

  result.libraryCatalog = "OpenAlex";
  return result;
}

export function buildOpenAlexWorkURL(identifiers: { DOI?: string; PMID?: string; PMCID?: string; arXiv?: string }): string | undefined {
  const doi = normalizeDOI(identifiers.DOI);
  if (doi)
    return `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`;
  const pmid = String(identifiers.PMID || "").trim();
  if (/^\d+$/.test(pmid))
    return `https://api.openalex.org/works/pmid:${pmid}`;
  const pmcid = String(identifiers.PMCID || "").trim().toUpperCase();
  if (/^PMC\d+$/.test(pmcid))
    return `https://api.openalex.org/works/pmcid:${pmcid}`;
  const arxiv = String(identifiers.arXiv || "").trim().replace(/^arxiv:/i, "").replace(/v\d+$/i, "");
  if (/^(?:\d{4}\.\d{4,5}|[a-z.-]+\/\d{7})$/i.test(arxiv))
    return `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(`10.48550/arxiv.${arxiv.toLowerCase()}`)}`;
  return undefined;
}

export const OpenAlexService = defineService<OpenAlexWork>({
  id: "openalex-service",
  lookup: "identifier",
  name: "OpenAlex Service",
  cooldown: 50,
  shouldApply: ({ identifiers }) => Boolean(buildOpenAlexWorkURL(identifiers)),

  async fetch({ identifiers, signal, debug }) {
    const url = buildOpenAlexWorkURL(identifiers);
    if (!url)
      return undefined;

    const customEmail = String(getPref("metadata.politeEmail" as any, "") || "").trim();
    const mailto = /^[^\s@]+@[^\s@][^\s.@]*\.[^\s@]+$/.test(customEmail) ? customEmail : "gro_ele@163.com";
    debug(`Querying OpenAlex API: ${url}`);
    try {
      const res = await requestServiceGET("openalex", url, {
        headers: {
          "User-Agent": `Zotero MetaFlow (https://github.com/groele/Zotero-MetaFlow; mailto:${mailto})`,
          "Accept": "application/json",
        },
      }, signal);
      if (res.status === 200 && res.response) {
        const parsed = parseResponseJSON<OpenAlexWork>(res);
        if (parsed && (parsed.id || parsed.title || parsed.display_name || parsed.biblio))
          return parsed;
      }
      return undefined;
    }
    catch (error) {
      signal?.throwIfAborted();
      const message = error instanceof Error ? error.message : String(error);
      debug(`OpenAlex query error: ${message}`);
      return undefined;
    }
  },

  transform: (response: OpenAlexWork): TransformedData => {
    return transformOpenAlexWork(response);
  },
});
