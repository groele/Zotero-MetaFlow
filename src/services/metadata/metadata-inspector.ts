import type { IdentifierCandidate, ReviewProposal } from "./review-policy";
import type { Identifiers } from "./tool-update-metadata/identifiers";
import type { ArxivRecord } from "./tool-update-metadata/services/arxiv-service";
import type { TransformedData } from "./tool-update-metadata/services/base-service";
import { getString } from "../../utils/locale";
import { createAbortController, waitForOperation } from "../../utils/rule-execution";
import { isFieldValidForItemType } from "../../utils/zotero";
import { requestCachedGET } from "../network/http";
import { getPref } from "../preferences/prefs";
import { discoverIdentifiers } from "./identifier-discovery";
import { fetchArxivRecord, inspectPreprintProposal } from "./preprint-inspector";
import { identityConflicts, isbnEquivalent, reviewChanges } from "./review-policy";
import { isSnapshotItem, reviveProposal } from "./snapshot-reviver";
import { normalizeMetadata } from "./tool-update-metadata";
import { extractIdentifiers } from "./tool-update-metadata/identifiers";
import { markISSNResolutionAttempted, resolveMissingISSN } from "./tool-update-metadata/issn-resolver";
import { creatorsHaveAbbreviatedNames, creatorsUseInitials, isCreatorDowngrade, isPlaceholderCreator, mergeSourcedMetadata, metadataIdentity, normalizeDOI, titlesAgree } from "./tool-update-metadata/policy";
import { hasScientificTitleConflict } from "./tool-update-metadata/scientific-title";
import * as serviceRegistry from "./tool-update-metadata/services";
import { parseArxiv } from "./tool-update-metadata/services/arxiv-service";
import { CrossrefService, transformCrossrefWork } from "./tool-update-metadata/services/crossref-service";
import { DataCiteService } from "./tool-update-metadata/services/datacite-service";
import { EuropePMCService } from "./tool-update-metadata/services/europepmc-service";
import { OpenAlexService } from "./tool-update-metadata/services/openalex-service";
import { IdentifiersTranslateService, ItemTranslateService, URLTranslateService } from "./tool-update-metadata/services/translate-service";

export type { ArxivRecord };
export { discoverIdentifiers, parseArxiv };

async function resolveDOI(value: string, signal?: AbortSignal): Promise<string> {
  if (!/^10\//.test(value))
    return value;
  const response = await requestCachedGET(`https://doi.org/api/handles/${encodeURIComponent(value)}`, { responseType: "json" }, signal);
  const result = response.response as { responseCode?: number; values?: { type: string; data: { value: string } }[] };
  const resolved = normalizeDOI(result?.values?.find(entry => entry.type === "HS_ALIAS")?.data.value);
  if (result?.responseCode !== 1 || !resolved || /^10\//.test(resolved))
    throw new Error(getString("review-doi-unresolved"));
  return resolved;
}

async function translateIdentifier(item: Zotero.Item, identifiers: Identifiers, signal?: AbortSignal) {
  const controller = createAbortController();
  const response = await waitForOperation(() => IdentifiersTranslateService.fetch!({ item, identifiers, isPreprint: false, debug: () => {}, signal }), signal || controller.signal, 60_000);
  signal?.throwIfAborted();
  const data = normalizeMetadata(response && IdentifiersTranslateService.transform!(response));
  if (!data?.title)
    throw new Error(getString("review-no-data"));
  return data;
}

function lacksJournalKeyFields(matched: TransformedData | undefined, original: TransformedData): boolean {
  return (["abstractNote", "volume", "issue", "pages", "date", "publicationTitle", "ISSN"] as const)
    .some(f => !matched?.[f] && !original[f]);
}

async function searchCrossrefByTitle(original: TransformedData, signal?: AbortSignal): Promise<TransformedData | undefined> {
  const title = String(original.title || "").trim();
  if (!title)
    return undefined;
  const query = [title, original.publicationTitle || ""].filter(Boolean).join(" ");
  const res = await requestCachedGET(`https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(query)}&rows=3`, { responseType: "json" }, signal);
  const items = (res.response as any)?.message?.items;
  if (!Array.isArray(items))
    return undefined;
  for (const work of items) {
    const transformed = normalizeMetadata(transformCrossrefWork(work));
    if (transformed?.title && metadataIdentity(original, {}, transformed))
      return transformed;
  }
  return undefined;
}

function finalizeCreatorStyle(original: TransformedData, candidate: TransformedData): void {
  if (!candidate.creators?.length)
    return;
  if (isCreatorDowngrade(original.creators, candidate.creators)) {
    delete candidate.creators;
    return;
  }
  if (!creatorsUseInitials(candidate.creators))
    return;
  const allowInitialsFallback = getPref("metadata.creators.allowInitialsFallback", false) === true;
  const hasOriginalCreators = Boolean(original.creators?.some(c => !isPlaceholderCreator(c)));
  if (!hasOriginalCreators && !allowInitialsFallback)
    delete candidate.creators;
}

export async function inspectMetadata(item: Zotero.Item, identifier: IdentifierCandidate, original: TransformedData, signal?: AbortSignal, reviveSnapshots = true, includeJournalDetails = true): Promise<ReviewProposal> {
  const preferFullCreators = true;
  let candidate: TransformedData;
  let source: string;
  let blocked = false;
  let unavailableSemanticScholarDOI: string | undefined;
  const sources = new Map<string, string>();

  if (identifier.kind === "Title") {
    const controller = createAbortController();
    const url = String(original.url || item.getField("url") || "").trim();
    const ctx = { item, identifiers: url ? { URL: url } : {}, isPreprint: false, debug: () => {}, signal: signal || controller.signal };
    let matched: TransformedData | undefined;
    let matchedSource = "";
    const ordered = "getOrderedMetadataServices" in serviceRegistry && typeof serviceRegistry.getOrderedMetadataServices === "function"
      ? serviceRegistry.getOrderedMetadataServices(serviceRegistry.services)
      : serviceRegistry.services;
    for (const service of ordered.filter(s => (!s.lookup || (s.lookup === "url" && url)) && s.fetch && (!s.supportedItemTypes || s.supportedItemTypes.includes(item.itemType)))) {
      if (!service.shouldApply(ctx))
        continue;
      try {
        const response = await waitForOperation(() => service.fetch!(ctx), ctx.signal, 30_000);
        const result = normalizeMetadata(response && service.transform?.(response));
        if (result?.title && metadataIdentity(original, {}, result)) {
          matched = mergeSourcedMetadata(matched, result, service.name, sources, preferFullCreators);
          matchedSource ||= service.name;
          if (!lacksJournalKeyFields(matched, original) && !(preferFullCreators && creatorsHaveAbbreviatedNames(matched.creators)))
            break;
        }
      }
      catch {
        signal?.throwIfAborted();
      }
    }
    if (!matched || lacksJournalKeyFields(matched, original) || (preferFullCreators && creatorsHaveAbbreviatedNames(matched.creators))) {
      try {
        const crMatch = await searchCrossrefByTitle(original, ctx.signal);
        if (crMatch) {
          matched = mergeSourcedMetadata(matched, crMatch, "Crossref", sources, preferFullCreators);
          matchedSource ||= "Crossref";
        }
      }
      catch {
        signal?.throwIfAborted();
      }
    }
    if (!matched)
      throw new Error(getString("review-no-data"));
    candidate = matched;
    source = matchedSource;
  }
  else if (identifier.kind === "arXiv") {
    candidate = (await fetchArxivRecord(item, identifier.value, false, signal)).data;
    source = "arXiv";
  }
  else if (identifier.kind === "DOI") {
    const value = await resolveDOI(identifier.value, signal);
    const hasApi = "hasConfiguredSemanticScholarAPI" in serviceRegistry && typeof serviceRegistry.hasConfiguredSemanticScholarAPI === "function" && serviceRegistry.hasConfiguredSemanticScholarAPI();
    const s2Service = serviceRegistry.services.find(s => s.id === "semantic-scholar-service");
    const openAlexService = serviceRegistry.services.find(s => s.id === "openalex-service") || OpenAlexService;
    const dataCiteService = serviceRegistry.services.find(s => s.id === "datacite-service") || DataCiteService;
    const itemUrl = String(original.url || item.getField("url") || "").trim();
    let matched: TransformedData | undefined;
    let matchedSource = "";
    let mismatched: { data: TransformedData; source: string } | undefined;
    let usedMismatched = false;
    let lastError: unknown;
    let triedS2 = false;
    let triedCrossref = false;

    const acceptIncoming = (incoming: TransformedData | null | undefined, label: string) => {
      if (!incoming?.title)
        return false;
      if (incoming.DOI && normalizeDOI(incoming.DOI) !== value.toLowerCase()) {
        mismatched ??= { data: incoming, source: label };
        return false;
      }
      if (!incoming.DOI && hasScientificTitleConflict(matched?.title || original.title || "", incoming.title))
        return false;
      matched = mergeSourcedMetadata(matched, incoming, label, sources, preferFullCreators);
      matchedSource ||= label;
      return true;
    };
    const fetchService = async (svc: any, label?: string, checkTitle = false, extraIds: Identifiers = {}) => {
      if (!svc?.fetch)
        return;
      const semantic = svc.id === "semantic-scholar-service";
      // A successful retry supersedes a failed attempt. Keep the existing
      // metadata fallback order, including its retry after a transient error.
      if (semantic)
        unavailableSemanticScholarDOI = value;
      const res = await svc.fetch({ item, identifiers: { DOI: value, ...extraIds }, isPreprint: false, debug: () => {}, signal });
      if (semantic) {
        triedS2 = true;
        if (res)
          unavailableSemanticScholarDOI = undefined;
      }
      const data = normalizeMetadata(res && svc.transform?.(res));
      if (!data?.title)
        return;
      if (checkTitle && !((data.DOI && normalizeDOI(data.DOI) === value.toLowerCase()) || titlesAgree(original.title || matched?.title || "", data.title)))
        return;
      acceptIncoming(data, label || data.libraryCatalog || getString("review-source-translator"));
    };
    const runTranslator = async () => {
      const data = await translateIdentifier(item, { DOI: value }, signal);
      acceptIncoming(data, data.libraryCatalog || getString("review-source-translator"));
    };
    // Editorial checks require Crossref even after a complete translator hit.
    // Overlap only those mandatory requests and merge in the original order.
    const editorialLookup = async () => CrossrefService.fetch?.({ item, identifiers: { DOI: value }, isPreprint: false, debug: () => {}, signal });
    signal?.throwIfAborted();
    const pending = !hasApi && includeJournalDetails && !value.startsWith("10/")
      ? Promise.allSettled([editorialLookup()])
      : undefined;
    const runCrossref = async () => {
      triedCrossref = true;
      if (!pending)
        return fetchService(CrossrefService, "Crossref");
      const [outcome] = await pending;
      signal?.throwIfAborted();
      if (outcome.status === "rejected")
        throw outcome.reason;
      if (outcome.value)
        acceptIncoming(normalizeMetadata(CrossrefService.transform?.(outcome.value)), "Crossref");
    };
    const pipeline = hasApi
      ? [runCrossref, runTranslator, () => fetchService(ItemTranslateService, undefined, true), () => fetchService(openAlexService, "OpenAlex"), () => fetchService(dataCiteService, "DataCite"), () => fetchService(s2Service, "Semantic Scholar"), () => itemUrl ? fetchService(URLTranslateService, undefined, true, { URL: itemUrl }) : Promise.resolve()]
      : [runTranslator, runCrossref, () => fetchService(ItemTranslateService, undefined, true), () => fetchService(openAlexService, "OpenAlex"), () => fetchService(dataCiteService, "DataCite"), () => fetchService(s2Service, "Semantic Scholar"), () => itemUrl ? fetchService(URLTranslateService, undefined, true, { URL: itemUrl }) : Promise.resolve()];
    for (const step of pipeline) {
      if (matched?.title && normalizeDOI(matched.DOI) === value.toLowerCase() && !(preferFullCreators && creatorsHaveAbbreviatedNames(matched.creators)))
        break;
      try {
        await step();
      }
      catch (err) {
        signal?.throwIfAborted();
        lastError = err;
      }
    }
    if (includeJournalDetails && !triedCrossref && !value.startsWith("10/")) {
      try {
        await runCrossref();
      }
      catch {
        signal?.throwIfAborted();
      }
    }
    if (!matched?.title && mismatched) {
      matched = mismatched.data;
      matchedSource = mismatched.source;
      usedMismatched = true;
    }
    if (!matched?.title)
      throw lastError instanceof Error ? lastError : new Error(getString("review-no-data"));
    if (!usedMismatched && (!matched.DOI || normalizeDOI(matched.DOI) === value.toLowerCase()) && lacksJournalKeyFields(matched, original) && !triedS2 && s2Service?.fetch) {
      try {
        await fetchService(s2Service, "Semantic Scholar");
      }
      catch {
        signal?.throwIfAborted();
      }
    }
    if (includeJournalDetails && !matched.ISSN && !original.ISSN && isFieldValidForItemType("ISSN", item.itemType)) {
      const pubTitle = String(original.publicationTitle || matched.publicationTitle || "");
      const resolved = await resolveMissingISSN({ doi: value, publicationTitle: pubTitle, signal }).catch(() => {
        signal?.throwIfAborted();
        return null;
      });
      if (resolved) {
        matched.ISSN = resolved.issn;
        sources.set("ISSN", resolved.source);
      }
      else {
        markISSNResolutionAttempted(item, value, pubTitle);
        markISSNResolutionAttempted(item, extractIdentifiers(item).DOI, String(original.publicationTitle || ""));
      }
    }
    candidate = matched;
    source = matchedSource;
    blocked = normalizeDOI(candidate.DOI) !== value.toLowerCase();
  }
  else {
    const value = identifier.value;
    let resolvedCandidate: TransformedData | undefined;
    let resolvedSource = "";
    let lastError: unknown;
    try {
      resolvedCandidate = await translateIdentifier(item, { [identifier.kind]: value }, signal);
      resolvedSource = resolvedCandidate.libraryCatalog || getString("review-source-translator");
    }
    catch (err) {
      signal?.throwIfAborted();
      lastError = err;
    }
    if (!resolvedCandidate?.title && (identifier.kind === "PMID" || identifier.kind === "PMCID")) {
      const ids = { [identifier.kind]: value };
      for (const [svc, label] of [[EuropePMCService, "Europe PMC"], [OpenAlexService, "OpenAlex"]] as const) {
        try {
          const res = await svc.fetch?.({ item, identifiers: ids, isPreprint: false, debug: () => {}, signal });
          const data = normalizeMetadata(res && svc.transform?.(res as any));
          if (data?.title) {
            resolvedCandidate = data;
            resolvedSource = label;
            break;
          }
        }
        catch (err) {
          signal?.throwIfAborted();
          lastError = err;
        }
      }
    }
    if (!resolvedCandidate?.title)
      throw lastError instanceof Error ? lastError : new Error(getString("review-no-data"));
    candidate = resolvedCandidate;
    source = resolvedSource;
    if (identifier.kind === "ISBN") {
      blocked = !(candidate.ISBN?.match(/(?:97[89][ -]?)?(?:\d[ -]?){9}[\dX]/gi) || []).some(isbn => isbnEquivalent(value, isbn));
    }
    else if (source === "Europe PMC" || source === "OpenAlex") {
      blocked = false;
    }
    else {
      const pattern = identifier.kind === "PMID" ? /^PMID:\s*(\d+)\s*$/im : /^PMCID:\s*(PMC\d+)\s*$/im;
      const returned = String((candidate as Record<string, unknown>)[identifier.kind] || candidate.extra?.match(pattern)?.[1] || "");
      blocked = returned.toUpperCase() !== identifier.value.toUpperCase();
    }
  }

  finalizeCreatorStyle(original, candidate);
  const conflicts = identityConflicts(original, candidate);
  if (blocked)
    conflicts.unshift(identifier.kind);
  const proposal: ReviewProposal = { itemID: item.id, original, candidate, identifier, source, conflicts, blocked, changes: reviewChanges(original, candidate) };
  if (unavailableSemanticScholarDOI)
    proposal.unavailableSemanticScholarDOI = unavailableSemanticScholarDOI;
  if (sources.size)
    proposal.fieldSources = Object.fromEntries(sources);
  return (reviveSnapshots && isSnapshotItem(item)) ? reviveProposal(proposal, item.itemType) : proposal;
}

export function inspectPreprint(item: Zotero.Item, identifier: IdentifierCandidate, original: TransformedData, signal?: AbortSignal, allowUnpublished = false): Promise<ReviewProposal> {
  return inspectPreprintProposal(item, identifier, original, { translateIdentifier, finalizeCreatorStyle }, signal, allowUnpublished);
}
