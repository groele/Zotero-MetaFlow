import type { IdentifierCandidate, ReviewProposal } from "./review-policy";
import type { Identifiers } from "./tool-update-metadata/identifiers";
import type { ArxivRecord } from "./tool-update-metadata/services/arxiv-service";
import type { TransformedData } from "./tool-update-metadata/services/base-service";
import { requestCachedGET } from "../../utils/http";
import { getString } from "../../utils/locale";
import { getPref } from "../../utils/prefs";
import { createAbortController, waitForOperation } from "../../utils/rule-execution";
import { isFieldValidForItemType } from "../../utils/zotero";
import { lookupBiorxivPublishedDOI, resolvePublishedCandidate } from "./preprint-lookup";
import { detectPreprintPlatformLabel, isSupportedPreprintDOI, normalizePreprintDOI } from "./preprint-status";
import { identifiersFromText, identityConflicts, isbnEquivalent, normalizeArxiv, normalizeISBN, reviewChanges } from "./review-policy";
import { discoverSnapshotIdentifiers, isSnapshotItem, reviveProposal } from "./snapshot-reviver";
import { normalizeMetadata } from "./tool-update-metadata";
import { extractIdentifiers } from "./tool-update-metadata/identifiers";
import { markISSNResolutionAttempted, resolveMissingISSN } from "./tool-update-metadata/issn-resolver";
import { applyCreatorNameStyle, creatorsUseInitials, isPlaceholderCreator, mergeMetadata, metadataIdentity, normalizeDOI, titlesAgree } from "./tool-update-metadata/policy";
import * as serviceRegistry from "./tool-update-metadata/services";
import { ArxivService, parseArxiv } from "./tool-update-metadata/services/arxiv-service";
import { CrossrefService, extractCrossrefPublishedDOI, transformCrossrefWork } from "./tool-update-metadata/services/crossref-service";
import { OpenAlexService } from "./tool-update-metadata/services/openalex-service";
import { IdentifiersTranslateService, ItemTranslateService, URLTranslateService } from "./tool-update-metadata/services/translate-service";

export type { ArxivRecord };
export { parseArxiv };

export async function discoverIdentifiers(item: Zotero.Item, signal?: AbortSignal, scanPDF = true, reviveSnapshots = true): Promise<IdentifierCandidate[]> {
  const existing = extractIdentifiers(item);
  const candidates: IdentifierCandidate[] = [];
  const sourceItem = getString("review-source-item");
  if (existing.DOI)
    candidates.push({ kind: "DOI", value: normalizeDOI(existing.DOI), source: sourceItem });
  if (!existing.DOI) {
    const match = String(item.getField("extra") || "").match(/\b(?:doi:\s*|https?:\/\/doi\.org\/)?(10\.\d{4,9}\/[^\s?#&<>"]+)/i);
    const extracted = match ? normalizeDOI(match[1]) : "";
    if (extracted) {
      existing.DOI = extracted;
      candidates.push({ kind: "DOI", value: extracted, source: sourceItem });
    }
  }
  if (existing.arXiv && normalizeArxiv(existing.arXiv))
    candidates.push({ kind: "arXiv", value: normalizeArxiv(existing.arXiv), source: sourceItem });
  if (existing.PMID && /^\d+$/.test(existing.PMID.trim()))
    candidates.push({ kind: "PMID", value: existing.PMID.trim(), source: sourceItem });
  if (existing.PMCID && /^PMC\d+$/i.test(existing.PMCID.trim()))
    candidates.push({ kind: "PMCID", value: existing.PMCID.trim().toUpperCase(), source: sourceItem });
  if (item.itemType === "book" && existing.ISBN) {
    for (const value of existing.ISBN.match(/(?:97[89][ -]?)?(?:\d[ -]?){9}[\dX]/gi) || []) {
      if (normalizeISBN(value))
        candidates.push({ kind: "ISBN", value: normalizeISBN(value), source: sourceItem });
    }
  }
  if (reviveSnapshots && isSnapshotItem(item))
    candidates.push(...await discoverSnapshotIdentifiers(item, signal));
  if (candidates.length || !scanPDF)
    return candidates;
  for (const id of item.getAttachments()) {
    signal?.throwIfAborted();
    const attachment = await Zotero.Items.getAsync(id);
    if (!attachment || attachment.deleted || attachment.attachmentContentType !== "application/pdf")
      continue;
    const path = Zotero.Fulltext.getItemCacheFile(attachment).path;
    if (!await IOUtils.exists(path))
      continue;
    const text = new TextDecoder().decode(await IOUtils.read(path, { maxBytes: 32_000 }));
    candidates.push(...identifiersFromText(text, `${getString("review-source-pdf")}: ${attachment.getDisplayTitle()}`));
  }
  signal?.throwIfAborted();
  return [...new Map(candidates.map(candidate => [`${candidate.kind}:${candidate.value}`, candidate])).values()].slice(0, 20);
}

async function arxivRecord(item: Zotero.Item, value: string, latest: boolean, signal?: AbortSignal) {
  const requested = latest ? value.replace(/v\d+$/, "") : value;
  const result = await ArxivService.fetch!({ item, identifiers: { arXiv: requested }, isPreprint: true, debug: () => {}, signal });
  return parseArxiv(result?.xml || "", value, latest);
}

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
  const preferFullCreators = getPref("metadata.creators.nameStyle", "full") === "full";
  if (!preferFullCreators) {
    if (candidate.creators)
      candidate.creators = applyCreatorNameStyle(candidate.creators, "initials");
    return;
  }
  if (!creatorsUseInitials(candidate.creators))
    return;
  const protectFullNames = getPref("metadata.creators.protectFullNames", true) !== false;
  const allowInitialsFallback = getPref("metadata.creators.allowInitialsFallback", true) !== false;
  const hasOriginalCreators = Boolean(original.creators?.some(c => !isPlaceholderCreator(c)));
  if (hasOriginalCreators) {
    if (protectFullNames && !creatorsUseInitials(original.creators))
      delete candidate.creators;
  }
  else if (!allowInitialsFallback) {
    delete candidate.creators;
  }
}

export async function inspectMetadata(item: Zotero.Item, identifier: IdentifierCandidate, original: TransformedData, signal?: AbortSignal, reviveSnapshots = true, checkEditorial = true): Promise<ReviewProposal> {
  const preferFullCreators = getPref("metadata.creators.nameStyle", "full") === "full";
  let candidate: TransformedData;
  let source: string;
  let blocked = false;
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
          matched = matched ? mergeMetadata(matched, result, preferFullCreators) : result;
          matchedSource ||= service.name;
          if (!lacksJournalKeyFields(matched, original) && !(preferFullCreators && creatorsUseInitials(matched.creators)))
            break;
        }
      }
      catch {
        signal?.throwIfAborted();
      }
    }
    if (!matched || lacksJournalKeyFields(matched, original) || (preferFullCreators && creatorsUseInitials(matched.creators))) {
      try {
        const crMatch = await searchCrossrefByTitle(original, ctx.signal);
        if (crMatch) {
          matched = matched ? mergeMetadata(matched, crMatch, preferFullCreators) : crMatch;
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
    candidate = (await arxivRecord(item, identifier.value, false, signal)).data;
    source = "arXiv";
  }
  else if (identifier.kind === "DOI") {
    const value = await resolveDOI(identifier.value, signal);
    const hasApi = "hasConfiguredSemanticScholarAPI" in serviceRegistry && typeof serviceRegistry.hasConfiguredSemanticScholarAPI === "function" && serviceRegistry.hasConfiguredSemanticScholarAPI();
    const s2Service = serviceRegistry.services.find(s => s.id === "semantic-scholar-service");
    const openAlexService = serviceRegistry.services.find(s => s.id === "openalex-service") || OpenAlexService;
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
      matched = matched ? mergeMetadata(matched, incoming, preferFullCreators) : incoming;
      matchedSource ||= label;
      return true;
    };
    const fetchService = async (svc: any, label?: string, checkTitle = false, extraIds: Identifiers = {}) => {
      if (!svc?.fetch)
        return;
      const res = await svc.fetch({ item, identifiers: { DOI: value, ...extraIds }, isPreprint: false, debug: () => {}, signal });
      if (svc.id === "semantic-scholar-service")
        triedS2 = true;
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
    const runCrossref = () => {
      triedCrossref = true;
      return fetchService(CrossrefService, "Crossref");
    };
    const pipeline = hasApi
      ? [() => fetchService(s2Service, "Semantic Scholar"), runTranslator, runCrossref, () => fetchService(ItemTranslateService, undefined, true), () => fetchService(openAlexService, "OpenAlex"), () => itemUrl ? fetchService(URLTranslateService, undefined, true, { URL: itemUrl }) : Promise.resolve()]
      : [runTranslator, runCrossref, () => fetchService(ItemTranslateService, undefined, true), () => fetchService(openAlexService, "OpenAlex"), () => fetchService(s2Service, "Semantic Scholar"), () => itemUrl ? fetchService(URLTranslateService, undefined, true, { URL: itemUrl }) : Promise.resolve()];
    for (const step of pipeline) {
      if (matched?.title && normalizeDOI(matched.DOI) === value.toLowerCase() && !(preferFullCreators && creatorsUseInitials(matched.creators)))
        break;
      try {
        await step();
      }
      catch (err) {
        signal?.throwIfAborted();
        lastError = err;
      }
    }
    if (checkEditorial && !triedCrossref && !value.startsWith("10/")) {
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
    if (!matched.ISSN && !original.ISSN && isFieldValidForItemType("ISSN", item.itemType)) {
      const pubTitle = String(original.publicationTitle || matched.publicationTitle || "");
      const resolved = await resolveMissingISSN({ doi: value, publicationTitle: pubTitle, signal }).catch(() => {
        signal?.throwIfAborted();
        return null;
      });
      if (resolved) {
        matched.ISSN = resolved.issn;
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
    candidate = await translateIdentifier(item, { [identifier.kind]: value }, signal);
    source = candidate.libraryCatalog || getString("review-source-translator");
    if (identifier.kind === "ISBN") {
      blocked = !(candidate.ISBN?.match(/(?:97[89][ -]?)?(?:\d[ -]?){9}[\dX]/gi) || []).some(isbn => isbnEquivalent(value, isbn));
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
  return (reviveSnapshots && isSnapshotItem(item)) ? reviveProposal(proposal, item.itemType) : proposal;
}

export async function inspectPreprint(item: Zotero.Item, identifier: IdentifierCandidate, original: TransformedData, signal?: AbortSignal, allowUnpublished = false): Promise<ReviewProposal> {
  let publishedDOI = "";
  let preprintLabel = "";
  let preprintURL = "";
  if (identifier.kind === "DOI" && isSupportedPreprintDOI(identifier.value)) {
    const preprintDOI = normalizePreprintDOI(identifier.value) || normalizeDOI(identifier.value);
    const preRes = await CrossrefService.fetch!({ item, identifiers: { DOI: preprintDOI }, isPreprint: true, debug: () => {}, signal });
    publishedDOI = (preRes?.message && extractCrossrefPublishedDOI(preRes.message)) || "";
    if (!publishedDOI && /^10\.1101\//.test(preprintDOI))
      publishedDOI = await lookupBiorxivPublishedDOI(preprintDOI, signal);
    const platform = detectPreprintPlatformLabel(preprintDOI).replace(/\s*Preprint$/i, "");
    preprintLabel = `${platform} ${preprintDOI}`;
    preprintURL = `https://doi.org/${preprintDOI}`;
    const unpublishedData = normalizeMetadata(preRes && CrossrefService.transform!(preRes)) || undefined;
    if (!publishedDOI && allowUnpublished && unpublishedData?.title) {
      finalizeCreatorStyle(original, unpublishedData);
      return { itemID: item.id, original, candidate: unpublishedData, identifier, source: preprintLabel, conflicts: identityConflicts(original, unpublishedData, true), blocked: false, changes: reviewChanges(original, unpublishedData) };
    }
    if (!publishedDOI)
      throw new Error(getString("review-preprint-unpublished", { args: { version: preprintDOI } }));
  }
  else {
    const record = await arxivRecord(item, identifier.value, true, signal);
    if ((!record.doi || /10\.48550\/arxiv\./i.test(record.doi)) && allowUnpublished) {
      finalizeCreatorStyle(original, record.data);
      return { itemID: item.id, original, candidate: record.data, identifier, source: `arXiv ${record.id}`, conflicts: identityConflicts(original, record.data, true), blocked: false, changes: reviewChanges(original, record.data) };
    }
    if (!record.doi || /10\.48550\/arxiv\./i.test(record.doi))
      throw new Error(getString("review-preprint-unpublished", { args: { version: record.id } }));
    publishedDOI = record.doi;
    preprintLabel = `arXiv ${record.id}`;
    preprintURL = `https://arxiv.org/abs/${normalizeArxiv(identifier.value)}`;
  }
  const resolved = await resolvePublishedCandidate(item, publishedDOI, translateIdentifier, signal);
  const candidate = resolved.candidate;
  const candidateSource = resolved.source;
  if (!candidate?.title)
    throw new Error(getString("review-no-data"));
  finalizeCreatorStyle(original, candidate);
  const blocked = normalizeDOI(candidate.DOI) !== publishedDOI || !["journalArticle", "conferencePaper"].includes(candidate.itemType || "");
  const conflicts = identityConflicts(original, candidate, true);
  if (blocked)
    conflicts.unshift("DOI / itemType");
  return { itemID: item.id, original, candidate, identifier, source: `${preprintLabel} → ${candidateSource}`, conflicts, blocked, changes: reviewChanges(original, candidate, true), preprintURL };
}
