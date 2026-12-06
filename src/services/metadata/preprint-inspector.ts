import type { IdentifierCandidate, ReviewProposal } from "./review-policy";
import type { Identifiers } from "./tool-update-metadata/identifiers";
import type { TransformedData } from "./tool-update-metadata/services/base-service";
import { getString } from "../../utils/locale";
import { lookupBiorxivPublishedDOI, lookupPublishedDOIViaFallback, resolvePublishedCandidate } from "./preprint-lookup";
import { detectPreprintPlatformLabel, isSupportedPreprintDOI, normalizePreprintDOI } from "./preprint-status";
import { identityConflicts, normalizeArxiv, reviewChanges } from "./review-policy";
import { normalizeMetadata } from "./tool-update-metadata";
import { normalizeDOI } from "./tool-update-metadata/policy";
import { ArxivService, parseArxiv } from "./tool-update-metadata/services/arxiv-service";
import { CrossrefService, extractCrossrefPublishedDOI } from "./tool-update-metadata/services/crossref-service";

export async function fetchArxivRecord(item: Zotero.Item, value: string, latest: boolean, signal?: AbortSignal) {
  const requested = latest ? value.replace(/v\d+$/, "") : value;
  const result = await ArxivService.fetch!({ item, identifiers: { arXiv: requested }, isPreprint: true, debug: () => {}, signal });
  return parseArxiv(result?.xml || "", value, latest);
}

export async function inspectPreprintProposal(
  item: Zotero.Item,
  identifier: IdentifierCandidate,
  original: TransformedData,
  helpers: {
    translateIdentifier: (item: Zotero.Item, identifiers: Identifiers, signal?: AbortSignal) => Promise<TransformedData>;
    finalizeCreatorStyle: (original: TransformedData, candidate: TransformedData) => void;
  },
  signal?: AbortSignal,
  allowUnpublished = false,
): Promise<ReviewProposal> {
  let publishedDOI = "";
  let preprintLabel = "";
  let preprintURL = "";

  if (identifier.kind === "DOI" && isSupportedPreprintDOI(identifier.value)) {
    const preprintDOI = normalizePreprintDOI(identifier.value) || normalizeDOI(identifier.value);
    const preRes = await CrossrefService.fetch!({ item, identifiers: { DOI: preprintDOI }, isPreprint: true, debug: () => {}, signal });
    const unpublishedData = normalizeMetadata(preRes && CrossrefService.transform!(preRes)) || undefined;
    publishedDOI = (preRes?.message && extractCrossrefPublishedDOI(preRes.message)) || "";
    if (!publishedDOI && /^10\.1101\//.test(preprintDOI))
      publishedDOI = await lookupBiorxivPublishedDOI(preprintDOI, signal);
    if (!publishedDOI) {
      publishedDOI = await lookupPublishedDOIViaFallback(item, {
        preprintDOI,
        preprintData: unpublishedData || original,
      }, signal);
    }
    const platform = detectPreprintPlatformLabel(preprintDOI).replace(/\s*Preprint$/i, "");
    preprintLabel = `${platform} ${preprintDOI}`;
    preprintURL = `https://doi.org/${preprintDOI}`;
    if (!publishedDOI && allowUnpublished && unpublishedData?.title) {
      helpers.finalizeCreatorStyle(original, unpublishedData);
      return { itemID: item.id, original, candidate: unpublishedData, identifier, source: preprintLabel, conflicts: identityConflicts(original, unpublishedData, true), blocked: false, changes: reviewChanges(original, unpublishedData) };
    }
    if (!publishedDOI)
      throw new Error(getString("review-preprint-unpublished", { args: { version: preprintDOI } }));
  }
  else {
    const record = await fetchArxivRecord(item, identifier.value, true, signal);
    publishedDOI = record.doi && !/10\.48550\/arxiv\./i.test(record.doi) ? record.doi : "";
    if (!publishedDOI) {
      publishedDOI = await lookupPublishedDOIViaFallback(item, {
        arxivID: record.id.replace(/v\d+$/i, ""),
        preprintData: record.data || original,
      }, signal);
    }
    if (!publishedDOI && allowUnpublished) {
      helpers.finalizeCreatorStyle(original, record.data);
      return { itemID: item.id, original, candidate: record.data, identifier, source: `arXiv ${record.id}`, conflicts: identityConflicts(original, record.data, true), blocked: false, changes: reviewChanges(original, record.data) };
    }
    if (!publishedDOI)
      throw new Error(getString("review-preprint-unpublished", { args: { version: record.id } }));
    preprintLabel = `arXiv ${record.id}`;
    preprintURL = `https://arxiv.org/abs/${normalizeArxiv(identifier.value)}`;
  }

  const resolved = await resolvePublishedCandidate(item, publishedDOI, helpers.translateIdentifier, signal);
  const candidate = resolved.candidate;
  const candidateSource = resolved.source;
  if (!candidate?.title)
    throw new Error(getString("review-no-data"));
  helpers.finalizeCreatorStyle(original, candidate);
  const blocked = normalizeDOI(candidate.DOI) !== publishedDOI || !["journalArticle", "conferencePaper"].includes(candidate.itemType || "");
  const conflicts = identityConflicts(original, candidate, true);
  if (blocked)
    conflicts.unshift("DOI / itemType");
  return { itemID: item.id, original, candidate, identifier, source: `${preprintLabel} → ${candidateSource}`, conflicts, blocked, changes: reviewChanges(original, candidate, true), preprintURL };
}
