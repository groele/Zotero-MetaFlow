import type { TimelineEventEvidence, TimelineEventKind } from "./parser";
import { normalizeDOI } from "../metadata/tool-update-metadata/policy";
import { parseResponseJSON, requestServiceGET } from "../network/http";
import { parseTimelineDate } from "./dates";

export interface OnlineTimelineDates {
  unavailable?: boolean;
  publisher?: string;
  issn?: string;
  candidates?: TimelineEventEvidence[];
  received?: TimelineEventEvidence;
  revisions?: TimelineEventEvidence[];
  accepted?: TimelineEventEvidence;
  online?: TimelineEventEvidence;
  published?: TimelineEventEvidence;
}

function datePartsToIso(parts?: number[][]): string | undefined {
  const row = parts?.[0];
  if (!Array.isArray(row) || row.length < 3)
    return undefined;
  const [y, m, d] = row;
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d))
    return undefined;
  if (y < 1800 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31)
    return undefined;
  return parseTimelineDate([y, m, d].join("-"))?.iso;
}

function buildOnlineEvidence(kind: TimelineEventKind, iso: string, label: string): TimelineEventEvidence {
  return {
    kind,
    date: iso,
    rawDate: iso,
    rawLabel: label,
    snippet: `${label}: ${iso}`,
    source: "online",
  };
}

function parseAssertionKind(name: string): TimelineEventKind | null {
  const lower = name.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (lower === "received" || lower === "date_received" || lower === "submitted")
    return "received";
  if (lower === "revised" || lower === "date_revised" || lower === "revision_received")
    return "revision";
  if (lower === "accepted" || lower === "date_accepted")
    return "accepted";
  if (lower === "first_online" || lower === "published_online" || lower === "available_online" || lower === "online")
    return "online";
  if (lower === "published" || lower === "publication_date" || lower === "published_print")
    return "published";
  return null;
}

export async function fetchOnlineTimelineDates(
  doi: string,
  signal?: AbortSignal,
): Promise<OnlineTimelineDates> {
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
        "DOI"?: string;
        "publisher"?: string;
        "ISSN"?: string[];
        "assertion"?: Array<{ name?: string; label?: string; value?: string }>;
        "accepted"?: { "date-parts"?: number[][] };
        "published-online"?: { "date-parts"?: number[][] };
        "published-print"?: { "date-parts"?: number[][] };
        "published"?: { "date-parts"?: number[][] };
      };
    }>(res);
    const msg = data?.message;
    if (!msg || (msg.DOI && normalizeDOI(msg.DOI)?.toLowerCase() !== cleanDoi.toLowerCase()))
      return { unavailable: true };
    const candidates: TimelineEventEvidence[] = [];
    const out: OnlineTimelineDates = {
      candidates,
      publisher: typeof msg.publisher === "string" ? msg.publisher.trim() : undefined,
      issn: Array.isArray(msg.ISSN) ? msg.ISSN.filter(v => typeof v === "string").join(" ") : undefined,
    };
    const revisions: TimelineEventEvidence[] = [];

    for (const assertion of msg?.assertion || []) {
      const name = String(assertion?.name || assertion?.label || "").trim();
      const rawVal = String(assertion?.value || "").trim();
      if (!name || !rawVal)
        continue;
      const kind = parseAssertionKind(name) ?? parseAssertionKind(String(assertion.label || ""));
      if (!kind)
        continue;
      const parsed = parseTimelineDate(rawVal);
      if (!parsed?.iso)
        continue;
      const ev = buildOnlineEvidence(kind, parsed.iso, `CrossRef assertion (${name})`);
      candidates.push(ev);
      if (kind === "revision")
        revisions.push(ev);
      else if (kind === "received" && !out.received)
        out.received = ev;
      else if (kind === "accepted" && !out.accepted)
        out.accepted = ev;
      else if (kind === "online" && !out.online)
        out.online = ev;
      else if (kind === "published" && !out.published)
        out.published = ev;
    }

    if (revisions.length > 0)
      out.revisions = revisions;

    const acceptedIso = datePartsToIso(msg?.accepted?.["date-parts"]);
    if (acceptedIso) {
      const event = buildOnlineEvidence("accepted", acceptedIso, "CrossRef accepted");
      candidates.push(event);
      out.accepted ??= event;
    }
    const onlineIso = datePartsToIso(msg?.["published-online"]?.["date-parts"]);
    const printIso = datePartsToIso(msg?.["published-print"]?.["date-parts"]) || datePartsToIso(msg?.published?.["date-parts"]);

    if (onlineIso) {
      const event = buildOnlineEvidence("online", onlineIso, "CrossRef published-online");
      candidates.push(event);
      out.online ??= event;
    }
    if (printIso) {
      const event = buildOnlineEvidence("published", printIso, "CrossRef published");
      candidates.push(event);
      out.published ??= event;
    }

    return out;
  }
  catch {
    return { unavailable: true };
  }
}
