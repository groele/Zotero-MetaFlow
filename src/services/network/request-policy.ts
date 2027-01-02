import { abortableDelay } from "../../utils/rule-execution";

type RequestOptions = NonNullable<Parameters<typeof Zotero.HTTP.request>[2]>;
const credentialParam = /^(?:secret[_-]?key|api[_-]?key|access[_-]?token|token|key|client[_-]?secret|password|signature|x-amz-signature|x-goog-signature)$/i;
const credentialHeader = /^(?:authorization|proxy-authorization|x-api-key|zotero-api-key|api-key|cookie|x-auth-token)$/i;

/** Use the same decoded credential check for caching and privileged transport. */
export function containsCredentials(url: string, options: RequestOptions, partition?: string): boolean {
  if (options.headers && Object.keys(options.headers).some(name => credentialHeader.test(name.trim()) && !(partition === "semantic-scholar" && name.toLowerCase() === "x-api-key")))
    return true;
  if (!url.includes("?") && !url.includes("@"))
    return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  }
  catch {
    // Never hand a malformed, potentially credential-bearing URL to the host logger.
    return true;
  }
  if (parsed.username || parsed.password)
    return true;
  for (const name of parsed.searchParams.keys()) {
    if (credentialParam.test(name) && !(partition === "easyscholar" && name.toLowerCase() === "secretkey"))
      return true;
  }
  return false;
}

const cooldowns = new Map<string, { until: number; status: number }>();
const maxCooldowns = 128;
const maxRetryWait = 5000;

export function clearRetryState() {
  cooldowns.clear();
}

// Credentials never enter the key. A 503 affects both traffic classes, while
// a 429 must not cross between public and authenticated requests.
function cooldownKey(origin: string, status: number, privateRequest: boolean) {
  return status === 503 ? origin : (privateRequest ? "private:" : "public:") + origin;
}

function currentCooldown(origin: string, privateRequest: boolean) {
  const now = Date.now();
  let current;
  for (const status of [503, 429]) {
    const key = cooldownKey(origin, status, privateRequest);
    const entry = cooldowns.get(key);
    if (entry && entry.until <= now)
      cooldowns.delete(key);
    else if (entry && (!current || entry.until > current.until))
      current = entry;
  }
  return current;
}

export function remainingCooldown(origin: string, privateRequest = false): number {
  return Math.max(0, (currentCooldown(origin, privateRequest)?.until ?? 0) - Date.now());
}

/** A later Retry-After may extend a cooldown but cannot shorten another caller's wait. */
export function retryDelay(hostname: string, error: unknown, defer?: (status: number, ms: number) => void, privateRequest = false): number | undefined {
  const response = error as { status?: number; xmlhttp?: XMLHttpRequest } | null;
  if (response?.status !== 429 && response?.status !== 503)
    return;
  const retryAfter = response.xmlhttp?.getResponseHeader?.("Retry-After")?.trim();
  const now = Date.now();
  const wait = retryAfter
    ? /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - now
    : 1000;
  if (!Number.isFinite(wait))
    return;
  if (hostname && wait > 0) {
    const key = cooldownKey(hostname, response.status, privateRequest);
    const current = cooldowns.get(key);
    const until = Math.min(Number.MAX_SAFE_INTEGER, now + wait);
    cooldowns.delete(key);
    cooldowns.set(key, current && current.until >= until ? current : { until, status: response.status });
    defer?.(response.status, wait);
    if (cooldowns.size > maxCooldowns)
      cooldowns.delete(cooldowns.keys().next().value!);
  }
  return wait > maxRetryWait ? undefined : Math.max(0, wait);
}

export async function waitForCooldown(hostname: string, wait: number, signal?: AbortSignal, budget = maxRetryWait, privateRequest = false) {
  const deadline = Date.now() + Math.min(budget, maxRetryWait);
  while (wait > 0) {
    if (Date.now() + wait > deadline) {
      throw Object.assign(new Error("Service cooldown active"), {
        status: currentCooldown(hostname, privateRequest)?.status ?? 429,
        retryAfterMs: wait,
      });
    }
    await abortableDelay(wait, signal);
    wait = remainingCooldown(hostname, privateRequest);
  }
}
