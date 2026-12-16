import type { TimelineEventEvidence } from "./parser";
import { normalizeDOI } from "../metadata/tool-update-metadata/policy";
import { parseResponseJSON, requestServiceGET } from "../network/http";

function datePartsToIso(parts?: number[][]): string | undefined {
  const row = parts?.[0];
  if (!Array.isArray(row) || row.length < 3)
    return undefined;
  const [y, m, d] = row;
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d))
    return undefined;
  if (y < 1800 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31)
    return undefined;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export async function fetchOnlineTimelineDates(
  doi: string,
  signal?: AbortSignal,
): Promise<{ online?: TimelineEventEvidence; published?: TimelineEventEvidence }> {
  const cleanDoi = normalizeDOI(doi);
  if (!cleanDoi)
    return {};
  try {
    const res = await requestServiceGET(
      "crossref-timeline",
      `https://api.crossref.org/works/${encodeURIComponent(cleanDoi)}`,
      { timeout: 10_000 },
      signal,
    );
    const data = parseResponseJSON<{
      message?: {
        "published-online"?: { "date-parts"?: number[][] };
        "published-print"?: { "date-parts"?: number[][] };
        "published"?: { "date-parts"?: number[][] };
      };
    }>(res);
    const msg = data?.message;
    const onlineIso = datePartsToIso(msg?.["published-online"]?.["date-parts"]);
    const printIso = datePartsToIso(msg?.["published-print"]?.["date-parts"]) || datePartsToIso(msg?.published?.["date-parts"]);

    const out: { online?: TimelineEventEvidence; published?: TimelineEventEvidence } = {};
    if (onlineIso) {
      out.online = {
        kind: "online",
        date: onlineIso,
        rawDate: onlineIso,
        rawLabel: "CrossRef published-online",
        snippet: `CrossRef published-online: ${onlineIso}`,
        source: "online",
      };
    }
    if (printIso) {
      out.published = {
        kind: "published",
        date: printIso,
        rawDate: printIso,
        rawLabel: "CrossRef published",
        snippet: `CrossRef published: ${printIso}`,
        source: "online",
      };
    }
    return out;
  }
  catch {
    return {};
  }
}
