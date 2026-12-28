import { classifyDOI } from "../metadata/tool-update-metadata/identifiers";
import { normalizeDOI } from "../metadata/tool-update-metadata/policy";
import { parseResponseJSON, requestGET } from "../network/http";
import { getPref } from "../preferences/prefs";
import { isSubsystemEnabled } from "../preferences/subsystems";
import { normalizeValidOrcid } from "./author-lookup";
import { canonicalOpenAlexID } from "./author-matching";

export interface OnlineAuthorWork {
  id: string;
  title: string;
  year: string;
  journal: string;
  doi: string;
  url: string;
  retracted: boolean;
  pulled?: boolean;
}

export interface AuthorWorksPage {
  authorId: string;
  works: OnlineAuthorWork[];
  nextCursor: string | null;
  total: number;
  skipped?: number;
}

export interface AuthorWorksQuery {
  openAlexId?: string | null;
  orcid?: string | null;
  cursor?: string;
  signal: AbortSignal;
}

export type AuthorWorksErrorCode = "identity" | "authorization" | "rate-limit" | "cursor" | "response" | "network";

/** No raw transport errors, payload, credentials, URL or personal identifiers leave this boundary. */
export class AuthorWorksError extends Error {
  constructor(readonly code: AuthorWorksErrorCode) {
    super(code);
    this.name = "AuthorWorksError";
  }
}

const API = "https://api.openalex.org";
const PAGE_SIZE = 100;
const SELECT = "id,title,display_name,doi,publication_year,primary_location,authorships,is_authors_truncated,is_retracted,is_pulled";
type Fields = Record<string, unknown>;

function record(data: unknown): Fields {
  if (typeof data !== "object" || !data || Array.isArray(data))
    throw new AuthorWorksError("response");
  return data as Fields;
}

function validateCursor(cursor: unknown): string {
  if (typeof cursor !== "string" || cursor.length > 2048 || !/^[\w+/-]+={0,2}$/u.test(cursor))
    throw new AuthorWorksError("cursor");
  return cursor;
}

function credentials(continuation: boolean) {
  if (!isSubsystemEnabled("authors") || !getPref("authors.works.enabled", true) || !getPref("authors.onlineWorks.enabled", true))
    throw new AuthorWorksError("authorization");
  const token = String(getPref("authors.openAlexApiKey", "") || "").trim();
  if ((continuation && !token) || token.length > 512 || (token && !/^[\w.+~/-]+=*$/u.test(token)))
    throw new AuthorWorksError("authorization");
  return token;
}

function statusCode(status: number, continuing: boolean): AuthorWorksErrorCode {
  if (status === 401 || status === 403)
    return "authorization";
  if (status === 429)
    return "rate-limit";
  if (status === 404)
    return "identity";
  if (continuing && status === 400)
    return "cursor";
  return status >= 400 && status < 500 ? "response" : "network";
}

async function getJSON(path: string, params: Record<string, string>, signal: AbortSignal, continuing = false) {
  signal.throwIfAborted();
  const token = credentials(continuing);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token)
    headers.Authorization = `Bearer ${token}`;
  const url = `${API + path}?${new URLSearchParams(params).toString()}`;
  let response;
  try {
    // requestGET bypasses caches. Authorization selects the privileged
    // transport and keeps credentials out of the host's HTTP logger.
    response = await requestGET(url, { headers, timeout: 15_000 }, signal);
  }
  catch (error) {
    signal.throwIfAborted();
    const failure = error as { status?: number; xmlhttp?: { status?: number } } | null;
    throw new AuthorWorksError(statusCode(failure?.status ?? failure?.xmlhttp?.status ?? 0, continuing));
  }
  signal.throwIfAborted();
  if (credentials(continuing) !== token)
    throw new AuthorWorksError("authorization");
  if (response.status !== 200)
    throw new AuthorWorksError(statusCode(response.status, continuing));
  try {
    return record(parseResponseJSON<unknown>(response));
  }
  catch {
    throw new AuthorWorksError("response");
  }
}

function validAuthorID(value: unknown) {
  const id = typeof value === "string" ? canonicalOpenAlexID(value) : undefined;
  if (!id || id.length > 20)
    throw new AuthorWorksError("identity");
  return id;
}

function orcidID(value: unknown) {
  const id = typeof value === "string" && /^(?:https?:\/\/orcid\.org\/)?(?:\d{15}[\dX]|\d{4}-\d{4}-\d{4}-\d{3}[\dX])\/?$/i.test(value)
    ? normalizeValidOrcid(value)
    : null;
  if (!id)
    throw new AuthorWorksError("identity");
  return id;
}

async function resolveAuthor(query: AuthorWorksQuery) {
  const { signal } = query;
  const id = query.openAlexId ? validAuthorID(query.openAlexId) : "";
  if (id && query.openAlexId !== id)
    throw new AuthorWorksError("identity");
  if (id && !query.orcid)
    return { id, orcid: "" };
  const orcid = orcidID(query.orcid);
  let author: Fields;
  if (id) {
    author = await getJSON(`/authors/${id}`, { select: "id,orcid" }, signal);
  }
  else {
    // ORCID singletons may silently choose among profiles that share an
    // observed ORCID. Require one result and compare its primary ORCID.
    const result = await getJSON("/authors", { filter: `orcid:${orcid}`, per_page: "2", select: "id,orcid" }, signal);
    if (record(result.meta).count !== 1 || !Array.isArray(result.results) || result.results.length !== 1)
      throw new AuthorWorksError("identity");
    author = record(result.results[0]);
  }
  const resolved = validAuthorID(author.id);
  if ((id && resolved !== id) || orcidID(author.orcid) !== orcid)
    throw new AuthorWorksError("identity");
  return { id: resolved, orcid };
}

function checkByline(work: Fields, id: string, orcid: string) {
  if (!Array.isArray(work.authorships) || !work.authorships.length)
    throw new AuthorWorksError("response");
  let found = false;
  for (const entry of work.authorships) {
    const byline = record(entry);
    if (!byline.author)
      continue;
    const person = record(byline.author);
    if (typeof person.id !== "string" || canonicalOpenAlexID(person.id) !== id)
      continue;
    if (orcid && person.orcid && orcidID(person.orcid) !== orcid)
      throw new AuthorWorksError("identity");
    found = true;
  }
  // OpenAlex filters the complete byline but caps the works-list projection
  // at 100 authors. A truncated list is not negative evidence.
  if (!found && !(work.is_authors_truncated === true && work.authorships.length === 100))
    throw new AuthorWorksError("identity");
}

function display(value: unknown) {
  return typeof value === "string" ? value.replace(/<\/?(?:i|b|sub|sup|em|strong)>/gi, "").replace(/\s+/g, " ").trim() : "";
}

function workFromData(value: unknown, authorId: string, orcid: string): OnlineAuthorWork {
  const work = record(value);
  const match = typeof work.id === "string" && work.id.match(/^(?:https:\/\/openalex\.org\/)?(W[1-9]\d{0,18})\/?$/i);
  if (!match)
    throw new AuthorWorksError("response");
  checkByline(work, authorId, orcid);
  const id = match[1].toUpperCase();
  const source = work.primary_location && record(work.primary_location).source;
  const journal = source ? display(record(source).display_name) : "";
  const rawDOI = typeof work.doi === "string" ? work.doi : "";
  const doi = rawDOI && classifyDOI(rawDOI) !== "invalid" && !rawDOI.includes("\\") ? normalizeDOI(rawDOI) : "";
  const year = Number.isInteger(work.publication_year) && /^[1-9]\d{3}$/.test(String(work.publication_year)) ? String(work.publication_year) : "";
  return {
    id,
    title: display(work.title) || display(work.display_name),
    year,
    journal,
    doi,
    url: `https://openalex.org/${id}`,
    retracted: work.is_retracted === true,
    ...(work.is_pulled === true && { pulled: true }),
  };
}

type VerifiedAuthor = Awaited<ReturnType<typeof resolveAuthor>>;

/** Keep a verified identity only across consecutive pages of one explicit user action. */
export function createAuthorWorksReader() {
  let previous: { author: VerifiedAuthor; cursor: string; signal: AbortSignal; token: string } | undefined;
  return async (query: AuthorWorksQuery): Promise<AuthorWorksPage> => {
    // Consume before validation, so even a rejected attempt breaks continuity.
    const last = previous;
    previous = undefined;
    const { signal } = query;
    signal.throwIfAborted();
    const cursor = query.cursor === undefined || query.cursor === "*" ? "*" : validateCursor(query.cursor);
    const continuing = cursor !== "*";
    const token = credentials(continuing);
    const reuse = last && last.signal === signal && last.cursor === cursor
      && last.author.id === query.openAlexId && last.author.orcid === (query.orcid || "");
    if (reuse && last.token !== token)
      throw new AuthorWorksError("authorization");
    const author = reuse ? last.author : await resolveAuthor(query);
    signal.throwIfAborted();
    if (credentials(continuing) !== token)
      throw new AuthorWorksError("authorization");
    const page = await readWorks(author, cursor, signal);
    signal.throwIfAborted();
    if (credentials(continuing) !== token)
      throw new AuthorWorksError("authorization");
    if (page.nextCursor)
      previous = { author, cursor: page.nextCursor, signal, token };
    return page;
  };
}

/** A standalone request, including a manual retry, always starts with fresh evidence. */
export function fetchAuthorWorksPage(query: AuthorWorksQuery) {
  return createAuthorWorksReader()(query);
}

async function readWorks({ id, orcid }: VerifiedAuthor, cursor: string, signal: AbortSignal): Promise<AuthorWorksPage> {
  const continuing = cursor !== "*";
  const page = await getJSON("/works", {
    filter: `authorships.author.id:${id}`,
    corpus: "all",
    include_pulled: "true",
    select: SELECT,
    sort: "publication_date:desc",
    per_page: String(PAGE_SIZE),
    cursor,
  }, signal, continuing);
  const meta = record(page.meta);
  if (meta.merged_ids != null && (!Array.isArray(meta.merged_ids) || meta.merged_ids.length))
    throw new AuthorWorksError("identity");
  const total = meta.count;
  if (typeof total !== "number" || !Number.isSafeInteger(total) || total < 0 || !Array.isArray(page.results) || page.results.length > PAGE_SIZE)
    throw new AuthorWorksError("response");
  const next = meta.next_cursor === null ? null : validateCursor(meta.next_cursor);
  if (next === cursor || (next && !page.results.length))
    throw new AuthorWorksError("cursor");
  const works = new Map<string, OnlineAuthorWork>();
  let skipped = 0;
  let failure: AuthorWorksError | undefined;
  for (const raw of page.results) {
    try {
      const work = workFromData(raw, id, orcid);
      works.set(work.id, work);
    }
    catch (error) {
      // Quarantine just the bad row. A wholly unverifiable page must never
      // advance the cursor or look like an author with no publications.
      if (!(error instanceof AuthorWorksError) || (error.code !== "identity" && error.code !== "response"))
        throw error;
      skipped++;
      if (!failure || error.code === "identity")
        failure = error;
    }
  }
  if (failure && !works.size)
    throw failure;
  if ((!total && works.size) || (!continuing && total > 0 && !works.size))
    throw new AuthorWorksError("response");
  signal.throwIfAborted();
  return {
    authorId: id,
    works: [...works.values()],
    nextCursor: !continuing && !skipped && total <= works.size ? null : next,
    total,
    ...(skipped && { skipped }),
  };
}
