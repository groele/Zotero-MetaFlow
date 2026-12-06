import { defineRule } from "../../../services/lint/rule-base";

const TRACKING_EXACT_KEYS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "msclkid",
  "yclid",
  "mc_cid",
  "mc_eid",
  "_hsenc",
  "_hsmi",
  "hsctatracking",
  "igshid",
  "igsh",
  "spm",
  "scm",
  "share_source",
  "share_medium",
  "ved",
  "ei",
  "oq",
  "gs_lcp",
  "sxsrf",
  "uact",
  "ref_src",
  "ref_url",
  "trkinfo",
  "scid",
  "dgcid",
  "wt_mc",
  "cmpid",
  "elqtrackid",
  "s_cid",
  "hss_channel",
  "mkt_tok",
  "oly_anon_id",
  "oly_enc_id",
  "vero_id",
  "wickedid",
]);

function isTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.startsWith("utm_")
    || lower.startsWith("mtm_")
    || lower.startsWith("pk_")
    || TRACKING_EXACT_KEYS.has(lower);
}

export function cleanTrackingUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed))
    return raw;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  }
  catch {
    return raw;
  }

  let removedParam = false;
  for (const key of [...parsed.searchParams.keys()]) {
    if (isTrackingParam(key)) {
      parsed.searchParams.delete(key);
      removedParam = true;
    }
  }

  const hasEmptyTrailingMarkers = /[?#]$/.test(trimmed);
  if (!removedParam && !hasEmptyTrailingMarkers)
    return raw;

  const query = parsed.searchParams.toString();
  const hash = parsed.hash && parsed.hash !== "#" ? parsed.hash : "";
  const rebuilt = `${parsed.origin}${parsed.pathname}${query ? `?${query}` : ""}${hash}`;
  // Preserve original path string if origin+pathname only differed by default root slash when no query existed
  if (!removedParam && hasEmptyTrailingMarkers)
    return trimmed.replace(/[?#]+$/, "");
  return rebuilt;
}

export const CorrectUrlClean = defineRule({
  id: "correct-url-clean",
  scope: "field",
  targetItemField: "url",

  apply({ item }) {
    const raw = item.getField("url");
    if (!raw || typeof raw !== "string")
      return;
    const cleaned = cleanTrackingUrl(raw);
    if (cleaned !== raw)
      item.setField("url", cleaned);
  },
});
