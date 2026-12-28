import type { Identifiers } from "../identifiers";
import { abortableDelay } from "../../../../utils/rule-execution";
import { clearServiceRequestCache, parseResponseJSON, rememberServiceAliases, requestServiceGET } from "../../../network/http";
import { requestTransport } from "../../../network/http-transport";
import { getPref } from "../../../preferences/prefs";
import { defineService } from "./base-service";

const paperAliases = new Map<string, { id: string; expires: number }>();
const PAPER_FIELDS = ["paperId", "publicationTypes", "title", "authors", "abstract", "tldr", "externalIds", "url", "venue", "publicationVenue", "publicationDate", "journal"];
const normalizePaperID = (id: string) => /^DOI:/i.test(id.trim()) ? `DOI:${id.trim().slice(4).toLowerCase()}` : id.trim();
const paperURL = (id: string) => `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(normalizePaperID(id))}?fields=${PAPER_FIELDS.join(",")}`;

export function clearSemanticScholarCache() {
  paperAliases.clear();
  clearServiceRequestCache("semantic-scholar");
}

export async function fetchPaperTLDR(paperID: string, signal?: AbortSignal): Promise<string | undefined> {
  try {
    const res = await request(paperID, ["tldr"], signal);
    if (res._status === 200 && res.tldr?.text) {
      return res.tldr.text.trim();
    }
  }
  catch {
    signal?.throwIfAborted();
    return undefined;
  }
  return undefined;
}

function hashTokenKey(token: string): string {
  if (!token)
    return "anon";
  let h = 0x811C9DC5;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

async function request(paperID: string, _fields: (keyof Result)[], signal?: AbortSignal): Promise<RequestResult> {
  const key = String(getPref("semanticScholarToken") || "").trim();
  const keyHash = hashTokenKey(key);
  const alias = paperAliases.get(`${keyHash}:${paperID.trim().toLowerCase()}`);
  const id = alias && alias.expires > Date.now() ? alias.id : paperID.trim();
  const url = paperURL(id);
  const options = {
    timeout: 15_000,
    successCodes: [200, 400, 404],
    headers: {
      ...key && { "x-api-key": key },
      "User-Agent": "Zotero MetaFlow",
    },
  };
  const res = await requestServiceGET("semantic-scholar", url, options, signal);
  const parsed = parseResponseJSON(res);
  const data = { _status: res.status, ...parsed } as RequestResult;
  if (data._status === 200) {
    const aliases = [data.paperId, data.externalIds?.DOI && `DOI:${data.externalIds.DOI}`, data.externalIds?.ArXiv && `ARXIV:${data.externalIds.ArXiv}`, data.externalIds?.PubMed && `PMID:${data.externalIds.PubMed}`].filter(Boolean).map(String);
    await rememberServiceAliases("semantic-scholar", url, aliases.map(paperURL), options, res);
    const expires = Number((res as any)._metaflowCacheExpires);
    const safeExpires = Number.isFinite(expires) && expires > Date.now() ? expires : Date.now() + 3600_000;
    for (const alias of aliases) {
      paperAliases.set(`${keyHash}:${alias.toLowerCase()}`, { id, expires: safeExpires });
    }
    while (paperAliases.size > 512)
      paperAliases.delete(paperAliases.keys().next().value!);
  }
  return data;
}

export function parsePaperID(type: keyof Identifiers, value: string): string {
  switch (type) {
    case "arXiv":
      return `ARXIV:${value}`;

    case "DOI":
      return `DOI:${value}`;

    case "SemanticScholarID":
      return value;

    case "PMID":
      return `PMID:${value}`;

    case "PMCID":
      return `PMCID:${value}`;

    case "URL":
      return `URL:${value}`;

    default:
      throw new Error("No valid paper ID found.");
  }
}

export function semanticScholarPaperID(identifiers: Identifiers): string | undefined {
  return identifiers.SemanticScholarID
    ? parsePaperID("SemanticScholarID", identifiers.SemanticScholarID)
    : identifiers.DOI
      ? parsePaperID("DOI", identifiers.DOI)
      : ["arXiv", "PMID", "PMCID", "URL"].map(key => identifiers[key as keyof Identifiers] ? parsePaperID(key as keyof Identifiers, identifiers[key as keyof Identifiers]!) : undefined).find(Boolean);
}

export const SemanticScholarService = defineService<Result>({
  id: "semantic-scholar-service",
  lookup: "identifier",
  name: "Semantic Scholar Service",
  // The HTTP layer throttles network misses; cached responses need no cooldown.
  cooldown: 0,
  shouldApply: () => true,

  async updateIdentifiers({ item, identifiers, isPreprint, signal }) {
    // only update preprints and conference papers;
    // journal articles and other types are not updated.
    if (!isPreprint && item.itemType !== "conferencePaper")
      return false;

    const identifiersToCheck: (keyof Identifiers)[] = ["arXiv", "DOI", "URL"];
    for (const idType of identifiersToCheck) {
      if (identifiers[idType]) {
        const paperID = parsePaperID(idType, identifiers[idType]!);
        let res: RequestResult;
        try {
          res = await request(paperID, ["paperId", "title", "externalIds"], signal);
        }
        catch (error) {
          signal?.throwIfAborted();
          if ([400, 404].includes((error as { status?: number }).status || 0))
            res = { _status: 404, error: "No match" };
          else
            throw error;
        }

        if (res._status === 200) {
          identifiers.SemanticScholarID = res.paperId;
          const doi = res.externalIds?.DOI && Zotero.Utilities.cleanDOI(res.externalIds.DOI);
          if (doi)
            identifiers.DOI = doi;
          return true;
        }
        if (identifiersToCheck.slice(identifiersToCheck.indexOf(idType) + 1).some(key => identifiers[key]))
          await abortableDelay(SemanticScholarService.cooldown, signal);
      }
    }

    return false;
  },

  async fetch({ identifiers, debug, signal }) {
    const paperID = semanticScholarPaperID(identifiers);

    if (!paperID)
      return;

    const fields: (keyof Result)[] = [
      "publicationTypes",
      "title",
      "authors",
      "abstract",
      "externalIds",
      "url",
      "venue",
      "publicationVenue",
      "publicationDate",
      "journal",
    ];

    const res = await request(paperID, fields, signal);

    if (res._status !== 200) {
      debug(`Request from Semantic Scholar failed, status code ${res._status}, ${res.error}`);
      return;
    }

    return res;
  },

  transform(res) {
    return {
      itemType: res.publicationTypes?.includes("Conference")
        ? "conferencePaper"
        : res.publicationTypes?.includes("Journal Article") || res.publicationTypes?.includes("Review")
          ? "journalArticle"
          : undefined,
      creators: (() => {
        const validAuthors = res.authors?.filter(author => author && typeof author.name === "string" && author.name.trim()) || [];
        return validAuthors.length
          ? validAuthors.map(author => ({ ...Zotero.Utilities.cleanAuthor(author.name.trim(), "author"), creatorType: "author" as const }))
          : undefined;
      })(),
      title: res.title,
      abstractNote: res.abstract,
      DOI: res.externalIds?.DOI,
      publicationTitle: res.venue || res.journal?.name,
      conferenceName: res.publicationVenue?.name,
      proceedingsTitle: res.journal?.name || res.publicationVenue?.name,
      ISSN: res.publicationVenue?.issn,
      date: res.publicationDate,
      volume: res.journal?.volume,
      pages: res.journal?.pages,
      libraryCatalog: "Semantic Scholar",
    };
  },
});

/**
 * Details about a paper
 * @see https://api.semanticscholar.org/api-docs/#tag/Paper-Data/operation/get_graph_get_paper
 */
type RequestResult = ({ _status: 200 } & Result) | ({ _status: 400 | 404 } & Error);

interface Result {
  paperId: string;
  abstract?: string;
  tldr?: {
    model?: string;
    text?: string;
  };
  authors?: {
    name: string;
    authorId?: string;
    externalIds?: {
      DBLP?: number[];
    };
  }[];
  externalIds?: {
    [key: string]: string | number | undefined;
    DOI?: string;
    CorpusId?: number;
  };
  journal?: {
    name?: string;
    volume?: string;
    pages?: string;
  };
  openAccessPdf?: {
    url?: string;
    status?: string;
    license?: string;
    disclaimer?: string;
  };
  publicationDate?: string;
  publicationTypes?: Array<"Journal Article" | "Review" | "Conference" | string>;
  publicationVenue?: {
    id?: string;
    name?: string;
    type?: string;
    alternate_names?: string[];
    issn?: string;
    url?: string;
  };
  title?: string;
  url?: string;
  venue?: string;
}

interface Error {
  error: string;
}

export async function testSemanticScholarConnection(
  apiKeyOverride?: string,
): Promise<{ ok: boolean; status?: number; message?: string }> {
  const key = typeof apiKeyOverride === "string"
    ? apiKeyOverride.trim()
    : String(getPref("semanticScholarToken") || "").trim();
  const url = "https://api.semanticscholar.org/graph/v1/paper/DOI:10.1038/nature12373?fields=paperId";
  try {
    const res = await requestTransport("GET", url, {
      responseType: "json",
      timeout: 10_000,
      successCodes: [200, 400, 401, 403, 404, 429],
      headers: key ? { "x-api-key": key } : undefined,
    });
    if (res.status === 200)
      return { ok: true, status: 200 };
    return { ok: false, status: res.status, message: `HTTP ${res.status}` };
  }
  catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}
