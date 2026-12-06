import type { TransformedData } from "./base-service";
import { parseResponseJSON, requestServiceGET } from "../../../../utils/http";
import { normalizeDOI } from "../policy";
import { defineService } from "./base-service";

export interface DataCiteResponse {
  data?: {
    id?: string;
    attributes?: {
      doi?: string;
      titles?: { title?: string; titleType?: string }[];
      creators?: {
        name?: string;
        givenName?: string;
        familyName?: string;
        nameType?: string;
      }[];
      publisher?: string | { name?: string };
      publicationYear?: number;
      dates?: { date?: string; dateType?: string }[];
      container?: {
        title?: string;
        volume?: string | number;
        issue?: string | number;
        firstPage?: string | number;
        lastPage?: string | number;
        identifier?: string;
        identifierType?: string;
      };
      types?: {
        resourceTypeGeneral?: string;
        resourceType?: string;
      };
      descriptions?: {
        description?: string;
        descriptionType?: string;
      }[];
      url?: string;
      language?: string;
    };
  };
}

const RESOURCE_TYPE_MAP: Partial<Record<string, _ZoteroTypes.Item.ItemType>> = {
  JournalArticle: "journalArticle",
  ConferencePaper: "conferencePaper",
  ConferenceProceeding: "conferencePaper",
  Book: "book",
  BookChapter: "bookSection",
  Preprint: "preprint",
  Report: "report",
  Dissertation: "thesis",
  Software: "computerProgram",
  Dataset: "document",
  Text: "document",
};

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function transformDataCiteWork(response: DataCiteResponse): TransformedData {
  const attrs = response?.data?.attributes;
  if (!attrs || typeof attrs !== "object")
    return {};

  const result: TransformedData = {};
  const generalType = attrs.types?.resourceTypeGeneral;
  if (generalType && RESOURCE_TYPE_MAP[generalType])
    result.itemType = RESOURCE_TYPE_MAP[generalType];

  const mainTitle = attrs.titles?.find(t => !t.titleType && t.title)?.title || attrs.titles?.[0]?.title;
  const subTitle = attrs.titles?.find(t => t.titleType === "Subtitle" && t.title)?.title;
  if (mainTitle && typeof mainTitle === "string") {
    const cleanMain = mainTitle.trim();
    const cleanSub = typeof subTitle === "string" ? subTitle.trim() : "";
    result.title = cleanSub && !cleanMain.includes(": ") && !cleanMain.toLowerCase().includes(cleanSub.toLowerCase())
      ? `${cleanMain}: ${cleanSub}`
      : cleanMain;
  }

  if (Array.isArray(attrs.creators) && attrs.creators.length > 0) {
    const creators = attrs.creators.map((creator) => {
      const family = String(creator.familyName || "").trim();
      const given = String(creator.givenName || "").trim();
      if (family)
        return { creatorType: "author" as const, firstName: given, lastName: family };
      const rawName = String(creator.name || "").trim();
      if (!rawName)
        return null;
      if (creator.nameType === "Organizational")
        return { creatorType: "author" as const, name: rawName };
      if (rawName.includes(",")) {
        const [last, ...rest] = rawName.split(",").map(s => s.trim());
        if (last)
          return { creatorType: "author" as const, firstName: rest.join(" "), lastName: last };
      }
      return { creatorType: "author" as const, name: rawName };
    }).filter(Boolean) as (_ZoteroTypes.Item.Creator | _ZoteroTypes.Item.CreatorJSON)[];
    if (creators.length)
      result.creators = creators;
  }

  const doi = normalizeDOI(attrs.doi || response.data?.id);
  if (doi)
    result.DOI = doi;

  const publisher = typeof attrs.publisher === "string"
    ? attrs.publisher.trim()
    : typeof attrs.publisher?.name === "string"
      ? attrs.publisher.name.trim()
      : "";
  if (publisher)
    result.publisher = publisher;

  const containerTitle = String(attrs.container?.title || "").trim();
  if (containerTitle) {
    if (result.itemType === "conferencePaper")
      result.proceedingsTitle = containerTitle;
    else if (result.itemType === "bookSection")
      result.bookTitle = containerTitle;
    else
      result.publicationTitle = containerTitle;
  }

  if (attrs.container?.volume !== undefined && attrs.container?.volume !== null && String(attrs.container.volume).trim())
    result.volume = String(attrs.container.volume).trim();
  if (attrs.container?.issue !== undefined && attrs.container?.issue !== null && String(attrs.container.issue).trim())
    result.issue = String(attrs.container.issue).trim();
  const firstPage = String(attrs.container?.firstPage ?? "").trim();
  const lastPage = String(attrs.container?.lastPage ?? "").trim();
  if (firstPage && lastPage)
    result.pages = firstPage === lastPage ? firstPage : `${firstPage}-${lastPage}`;
  else if (firstPage || lastPage)
    result.pages = firstPage || lastPage;

  if (attrs.container?.identifier && /issn/i.test(attrs.container.identifierType || ""))
    result.ISSN = attrs.container.identifier.trim();

  const issuedDate = attrs.dates?.find(d => d.dateType === "Issued" && d.date)?.date
    || attrs.dates?.find(d => d.dateType === "Available" && d.date)?.date
    || attrs.dates?.find(d => d.dateType === "Created" && d.date)?.date;
  const dateStr = issuedDate?.trim().slice(0, 10) || (attrs.publicationYear ? String(attrs.publicationYear) : "");
  if (dateStr)
    result.date = dateStr;

  const abstractDesc = attrs.descriptions?.find(d => d.descriptionType === "Abstract" && d.description)?.description;
  if (abstractDesc) {
    const cleaned = stripHtmlTags(abstractDesc);
    if (cleaned)
      result.abstractNote = cleaned;
  }

  if (attrs.language && typeof attrs.language === "string" && attrs.language.trim())
    result.language = attrs.language.trim();
  if (attrs.url && /^https?:\/\//i.test(attrs.url.trim()))
    result.url = attrs.url.trim();

  result.libraryCatalog = "DataCite";
  return result;
}

export const DataCiteService = defineService<DataCiteResponse>({
  id: "datacite-service",
  lookup: "identifier",
  name: "DataCite Service",
  cooldown: 50,
  shouldApply: ({ identifiers }) => Boolean(identifiers.DOI && normalizeDOI(identifiers.DOI)),

  async fetch({ identifiers, signal, debug }) {
    const doi = normalizeDOI(identifiers.DOI);
    if (!doi)
      return undefined;
    const url = `https://api.datacite.org/dois/${encodeURIComponent(doi)}`;
    debug(`Querying DataCite API: ${url}`);
    try {
      const res = await requestServiceGET("datacite", url, {
        timeout: 12_000,
        headers: {
          "Accept": "application/vnd.api+json, application/json",
          "User-Agent": "Zotero MetaFlow (https://github.com/groele/Zotero-MetaFlow)",
        },
      }, signal);
      if (res.status === 200 && res.response) {
        const parsed = parseResponseJSON<DataCiteResponse>(res);
        if (parsed?.data?.attributes?.titles?.length)
          return parsed;
      }
      return undefined;
    }
    catch (error) {
      signal?.throwIfAborted();
      debug(`DataCite query error: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }
  },

  transform: (response: DataCiteResponse): TransformedData => transformDataCiteWork(response),
});
