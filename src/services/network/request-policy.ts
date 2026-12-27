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

const cooldowns = new Map<string, number>();
const maxCooldowns = 128;
const maxRetryWait = 5000;

export function clearRetryState() {
  cooldowns.clear();
}

export function remainingCooldown(hostname: string): number {
  const deadline = cooldowns.get(hostname);
  if (deadline === undefined)
    return 0;
  const remaining = deadline - Date.now();
  if (remaining <= 0)
    cooldowns.delete(hostname);
  return Math.max(0, remaining);
}

/** A later Retry-After may extend a cooldown but cannot shorten another caller's wait. */
export function retryDelay(hostname: string, error: unknown): number | undefined {
  const response = error as { status?: number; xmlhttp?: XMLHttpRequest } | null;
  if (response?.status !== 429 && response?.status !== 503)
    return;
  const retryAfter = response.xmlhttp?.getResponseHeader?.("Retry-After")?.trim();
  const now = Date.now();
  const wait = retryAfter
    ? /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - now
    : 1000;
  if (!Number.isFinite(wait) || wait > maxRetryWait)
    return;
  if (hostname && wait > 0) {
    const expires = Math.max(now + wait, cooldowns.get(hostname) ?? 0);
    cooldowns.delete(hostname);
    cooldowns.set(hostname, expires);
    if (cooldowns.size > maxCooldowns)
      cooldowns.delete(cooldowns.keys().next().value!);
  }
  return Math.max(0, wait);
}

export async function waitForCooldown(hostname: string, wait: number, signal?: AbortSignal) {
  while (wait > 0) {
    await abortableDelay(wait, signal);
    wait = remainingCooldown(hostname);
  }
}
