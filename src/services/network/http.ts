import { waitForOperation } from "../../utils/rule-execution";
import { withThrottle } from "../../utils/throttle";
import { PUBLIC_CACHE_BYTES, PUBLIC_CACHE_LIMIT, PUBLIC_CACHE_TTL, publicationCacheName, SERVICE_CACHE_ENTRY_BYTES, SERVICE_CACHE_MEMORY_LIMIT, SERVICE_MEMORY_BYTES, serviceCacheTTL } from "../storage/service-cache-policy";
import { clearStoredServiceCache, readServiceCache, removeStoredServiceCache, storeServiceAliases, storeServiceCache } from "../storage/service-cache-storage";
import { networkAdmission } from "./admission";
import { cancelFlowQueue, runFlowNetwork } from "./flowNetwork";
import { requestTransport } from "./http-transport";
import { clearRetryState, containsCredentials, remainingCooldown, retryDelay, waitForCooldown } from "./request-policy";
import { RequestPool } from "./request-pool";

type RequestOptions = NonNullable<Parameters<typeof Zotero.HTTP.request>[2]>;

type ResponseValue = Awaited<ReturnType<typeof requestGET>>;
const publicRequests = new RequestPool<ResponseValue>(PUBLIC_CACHE_LIMIT, PUBLIC_CACHE_BYTES);
const serviceRequests = new RequestPool<ResponseValue>(SERVICE_CACHE_MEMORY_LIMIT, SERVICE_MEMORY_BYTES);
const textEncoder = new TextEncoder();

// Key text includes normalized request headers as well as the URL. A tiny body
// must not keep an unbounded key alive. Skip encoding obviously oversized text.
function cacheBytes(text: string) {
  return text.length > SERVICE_CACHE_ENTRY_BYTES ? Infinity : textEncoder.encode(text).byteLength;
}

const semanticNetworks = new Map<string, typeof requestGET>();

// A caller can reuse its options object before admission or a disk read finishes.
// Never send different headers from those used to partition the cached lookup.
function snapshotOptions(options: RequestOptions): RequestOptions {
  return {
    ...options,
    ...(options.headers && { headers: { ...options.headers } }),
    ...(Array.isArray(options.successCodes) && { successCodes: [...options.successCodes] }),
  };
}

function publicKey(url: string, options: RequestOptions) {
  return JSON.stringify([url, options.responseType || "text", normalizeSuccessCodes(options.successCodes), normalizeHeaders(options.headers)]);
}

export function hasWarmPublicGET(url: string, options: RequestOptions = {}): boolean {
  return !containsCredentials(url, options) && publicRequests.has(publicKey(url, options));
}

export function parseResponseJSON<T = any>(res: any): T {
  if (typeof res?.response === "object" && res.response !== null)
    return res.response as T;
  return JSON.parse(typeof res?.response === "string" && res.response ? res.response : res?.responseText || "{}") as T;
}

export function getRequestCacheStats() {
  return {
    publicRequests: publicRequests.size,
    serviceRequests: serviceRequests.size,
  };
}

export function clearRequestCache() {
  clearRetryState();
  semanticNetworks.clear();
  const reason = new Error("Request cache cleared");
  networkAdmission.clear(reason);
  cancelFlowQueue();
  publicRequests.clear(reason);
  serviceRequests.clear(reason);
}

// Opportunistic writes must not turn a successful lookup into an unhandled
// rejection. Explicit user-requested clears also await the durable store.
function observeCacheWrite(operation: Promise<unknown>) {
  void operation.catch(() => {
    if (typeof Zotero !== "undefined")
      Zotero.debug?.("[Zotero MetaFlow] Background service cache update failed");
  });
}

export function clearServiceRequestCache(namespace: string) {
  if (namespace === "semantic-scholar")
    semanticNetworks.clear();
  observeCacheWrite(clearStoredServiceCache(namespace));
  serviceRequests.clear(new Error("Service cache cleared"), `${namespace}:`);
}

export async function invalidateServiceRequest(namespace: string, url: string, options: RequestOptions = {}) {
  const key = serviceKey(namespace, url, options);
  serviceRequests.invalidate(key, new Error("Service request invalidated"));
  await removeStoredServiceCache(key);
}

export function requestServiceGET(namespace: string, url: string, options: RequestOptions = {}, signal?: AbortSignal) {
  if (signal?.aborted)
    return Promise.reject(signal.reason);
  options = snapshotOptions(options);
  // Only the documented EasyScholar and Semantic Scholar credentials are partitioned.
  if (containsCredentials(url, options, namespace))
    return requestGET(url, options, signal);
  const key = serviceKey(namespace, url, options);
  return serviceRequests.get(key, async (shared) => {
    const keyBytes = cacheBytes(key);
    const cached = keyBytes <= SERVICE_CACHE_ENTRY_BYTES
      ? await waitForOperation(() => readServiceCache(key), shared).catch(() => undefined)
      : undefined;
    shared.throwIfAborted();
    if (cached) {
      const stored = prepareResponse(cached as unknown as ResponseValue, keyBytes, key);
      if (stored.expires > Date.now())
        return stored;
    }
    const result = await networkGET(key, url, options, shared);
    shared.throwIfAborted();
    return prepareResponse(result, keyBytes, key);
  }, signal);
}

const easyScholarNetwork = withThrottle(requestGET, 500, (_url, _options, signal) => signal);

function networkGET(key: string, url: string, options: RequestOptions, signal: AbortSignal) {
  if (key.startsWith("easyscholar:"))
    return easyScholarNetwork(url, options, signal);
  if (key.startsWith("semantic-scholar:")) {
    const token = String(Object.entries(options.headers ?? {}).find(([name]) => name.toLowerCase() === "x-api-key")?.[1] || "");
    let request = semanticNetworks.get(token);
    if (!request) {
      request = withThrottle(requestGET, token ? 1000 : 3000, (_url, _options, signal) => signal);
      semanticNetworks.set(token, request);
      if (semanticNetworks.size > 16)
        semanticNetworks.delete(semanticNetworks.keys().next().value!);
    }
    return request(url, options, signal);
  }
  return requestGET(url, options, signal);
}

function normalizeSuccessCodes(successCodes: RequestOptions["successCodes"]): number[] | false | undefined {
  if (Array.isArray(successCodes))
    return [...new Set(successCodes)].sort((a, b) => a - b);
  return successCodes;
}

function normalizeHeaders(headers: RequestOptions["headers"]) {
  return headers ? Object.entries(headers).sort(([a], [b]) => a.localeCompare(b)) : [];
}

function serviceKey(namespace: string, url: string, options: RequestOptions) {
  if (namespace === "easyscholar") {
    const parsed = new URL(url);
    parsed.searchParams.set("publicationName", publicationCacheName(parsed.searchParams.get("publicationName") || ""));
    url = parsed.href;
  }
  return `${namespace}:${JSON.stringify([url, normalizeHeaders(options.headers), options.responseType || "text", normalizeSuccessCodes(options.successCodes)])}`;
}

export async function rememberServiceAliases(namespace: string, url: string, aliases: string[], options: RequestOptions, response: Awaited<ReturnType<typeof requestGET>>) {
  const key = serviceKey(namespace, url, options);
  if (serviceRequests.peek(key) !== response)
    return;
  const expires = Number((response as any)._metaflowCacheExpires);
  if (response.status !== 200 || !Number.isFinite(expires) || expires <= Date.now())
    return;
  const serialized = extractResponseText(response as { response?: unknown; responseText?: unknown });
  const origin = new URL(url).origin;
  const remaining = SERVICE_CACHE_ENTRY_BYTES - cacheBytes(serialized);
  const keys = new Set<string>();
  for (const alias of aliases) {
    if (!URL.canParse(alias) || new URL(alias).origin !== origin || containsCredentials(alias, {}))
      continue;
    const candidate = serviceKey(namespace, alias, options);
    if (candidate !== key && cacheBytes(candidate) <= remaining)
      keys.add(candidate);
  }
  if (keys.size)
    await storeServiceAliases(key, [...keys], { status: 200, response: serialized, responseText: serialized }, expires);
}

/** Share public lookups only; authenticated metadata services never use this cache. */
export async function requestCachedGET(url: string, options: RequestOptions = {}, signal?: AbortSignal) {
  signal?.throwIfAborted();
  options = snapshotOptions(options);
  if (containsCredentials(url, options))
    return requestGET(url, options, signal);
  const key = publicKey(url, options);
  return publicRequests.get(key, async (shared) => {
    const result = await requestGET(url, options, shared);
    shared.throwIfAborted();
    return prepareResponse(result, cacheBytes(key));
  }, signal);
}

function extractResponseText(result: { response?: unknown; responseText?: unknown }): string {
  if (typeof result.response === "object" && result.response !== null)
    return JSON.stringify(result.response);
  try {
    if (typeof result.responseText === "string" && result.responseText)
      return result.responseText;
  }
  catch {
    // Accessing responseText throws InvalidStateError when responseType !== "" / "text".
  }
  return typeof result.response === "string" ? result.response : "";
}

function isValidServiceResponse(key: string, data: Record<string, any>): boolean {
  if (key.startsWith("easyscholar:"))
    return data.code === 200;
  if (key.startsWith("crossref:"))
    return data.status === "ok" && typeof data.message === "object" && data.message !== null;
  if (key.startsWith("semantic-scholar:"))
    return typeof data.paperId === "string";
  if (key.startsWith("openalex:"))
    return Boolean(data.id || data.title || data.display_name || (typeof data.biblio === "object" && data.biblio !== null));
  if (key.startsWith("datacite:"))
    return Boolean(typeof data.data === "object" && data.data !== null && typeof data.data.attributes === "object" && data.data.attributes !== null && Array.isArray(data.data.attributes.titles));
  if (key.startsWith("europepmc:"))
    return Boolean(typeof data.resultList === "object" && data.resultList !== null && Array.isArray(data.resultList.result));
  if (key.startsWith("flora:"))
    return typeof data.results === "object" && data.results !== null && !Array.isArray(data.results);
  return true;
}

function prepareResponse(result: ResponseValue, keyBytes: number, key?: string) {
  const serialized = extractResponseText(result as { response?: unknown; responseText?: unknown });
  const bytes = keyBytes + cacheBytes(serialized);
  const now = Date.now();
  let valid = bytes <= SERVICE_CACHE_ENTRY_BYTES && (result.status === undefined || result.status === 200);
  if (!key)
    return { value: result, bytes, expires: valid ? now + PUBLIC_CACHE_TTL : 0 };

  let lifetime = serviceCacheTTL(key.split(":", 1)[0]);
  if (valid) {
    try {
      const data = typeof result.response === "object" && result.response !== null
        ? result.response as Record<string, any>
        : JSON.parse(serialized);
      valid = result.status === 200 && Boolean(data && typeof data === "object") && isValidServiceResponse(key, data);
      if (key.startsWith("easyscholar:") && valid) {
        const all = data.data?.officialRank?.all;
        const custom = data.data?.customRank;
        const found = (all && Object.values(all).some(value => value !== null && value !== undefined && String(value).trim())) || custom?.rankInfo?.length;
        if (!found)
          lifetime = Math.min(lifetime, PUBLIC_CACHE_TTL);
      }
    }
    catch { valid = false; }
  }
  const previous = result as { _metaflowCacheExpires?: number; _metaflowFetchedAt?: number };
  const expires = valid ? Math.min(now + lifetime, previous._metaflowCacheExpires ?? Infinity) : 0;
  const fetchedAt = previous._metaflowCacheExpires ? previous._metaflowFetchedAt : now;
  const stamp = key.startsWith("easyscholar:") && fetchedAt ? { _metaflowFetchedAt: fetchedAt } : {};
  if (expires > now && !previous._metaflowCacheExpires)
    observeCacheWrite(storeServiceCache(key, { status: 200, response: serialized, responseText: serialized, ...stamp }, expires));
  const value = { status: result.status, response: result.response, responseText: serialized, _metaflowCacheExpires: expires, ...stamp };
  return { value: value as unknown as ResponseValue, expires, bytes };
}

/** Bound public API requests and connect the rule deadline to Gecko's canceller. */
export async function requestGET(url: string, options: RequestOptions = {}, signal?: AbortSignal) {
  return requestHTTP("GET", url, options, signal);
}

export async function requestHEAD(url: string, options: RequestOptions = {}, signal?: AbortSignal) {
  return requestHTTP("HEAD", url, options, signal);
}

export async function requestHTTP(method: "GET" | "POST" | "HEAD", url: string, options: RequestOptions = {}, signal?: AbortSignal) {
  signal?.throwIfAborted();
  options = snapshotOptions(options);
  let origin = "";
  try {
    origin = new URL(url).origin;
  }
  catch {
    throw new Error("Invalid request URL");
  }
  let wait = remainingCooldown(origin);
  let retried = false;
  let waitBudget = 5000;
  for (;;) {
    signal?.throwIfAborted();
    if (wait > 0) {
      const started = Date.now();
      await waitForCooldown(origin, wait, signal, waitBudget);
      waitBudget -= Math.max(wait, Date.now() - started);
    }
    signal?.throwIfAborted();
    let abort: (() => void) | undefined;
    let delay: number | undefined;
    try {
      // The native throttle opt-out is verified on Zotero 10.0.6 but is not
      // declared by the currently pinned zotero-types package yet.
      const requestOptions: RequestOptions & { noRetryOnThrottle: boolean } = {
        timeout: 15_000,
        ...options,
        // Gecko otherwise retries 429/5xx for up to an hour underneath our policy.
        errorDelayMax: 0,
        noRetryOnThrottle: true,
        cancellerReceiver(cancel: () => void) {
          if (abort)
            signal?.removeEventListener("abort", abort);
          abort = cancel;
          if (signal?.aborted)
            cancel();
          else
            signal?.addEventListener("abort", cancel, { once: true });
          options.cancellerReceiver?.(cancel);
        },
      };
      const deadline = Date.now() + 15_000;
      const result = await runFlowNetwork(origin, signal, deadline, defer => networkAdmission.run(origin, async () => {
        // A different caller may have received a 429 while we were queued.
        const remaining = remainingCooldown(origin);
        if (remaining > 0)
          return { remaining } as const;
        const send = () => requestTransport(method, url, requestOptions);
        try {
          const response = await (signal ? waitForOperation(send, signal) : send());
          signal?.throwIfAborted();
          if (response.status === 429 || response.status === 503) {
            retryDelay(origin, { status: response.status, xmlhttp: response });
            defer(response.status, remainingCooldown(origin));
          }
          return { response } as const;
        }
        catch (error) {
          signal?.throwIfAborted();
          // Publish the cooldown before the scheduler admits another waiter.
          delay = retryDelay(origin, error);
          defer(Number((error as { status?: number })?.status), remainingCooldown(origin));
          throw error;
        }
      }, signal), containsCredentials(url, options));
      if ("response" in result)
        return result.response!;
      wait = result.remaining;
    }
    catch (error) {
      signal?.throwIfAborted();
      if (method === "POST" || retried || delay === undefined)
        throw error;
      retried = true;
      wait = Math.max(delay, remainingCooldown(origin));
    }
    finally {
      if (abort)
        signal?.removeEventListener("abort", abort);
    }
  }
}
