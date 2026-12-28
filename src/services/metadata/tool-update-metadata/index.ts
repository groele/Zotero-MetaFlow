import type { MetadataContext, TransformedData } from "./services/base-service";
import { getString } from "../../../utils/locale";
import { isFieldValidForItemType } from "../../../utils/zotero";
import { defineRule } from "../../lint/rule-base";
import { getPref } from "../../preferences/prefs";
import { isFieldProtected } from "../field-protection";
import { discoverSnapshotIdentifiers, isSnapshotItem } from "../snapshot-reviver";
import { applyCrossrefEditorial, applyItemCreators, applyItemFields, applyItemType, hasAuthors, normalizeMetadata } from "./applier";
import { extractIdentifiers, isPreprint } from "./identifiers";
import { resolveMissingISSN } from "./issn-resolver";
import { creatorsHaveAbbreviatedNames, creatorsUseInitials, hasMissingJournalBiblio, isCreatorDowngrade, isFullerCreatorList, isPlaceholderCreator, mergeSourcedMetadata, metadataIdentity, metadataMissing, metadataValuesEqual, normalizeDOI } from "./policy";
import * as serviceRegistry from "./services";
import { semanticScholarPaperID } from "./services/semantic-scholar-service";
import { backfillItemTLDR, resolvePaperIDForTLDR } from "./tldr";

export { normalizeMetadata } from "./applier";

interface UpdateMetadataOption {
  mode: "blank" | "all";
  allowTypeChanged: boolean;
  repairCreators?: boolean;
  creatorsOnly?: boolean;
  tldrEnabled?: boolean;
  tldrTarget?: "note" | "extra" | "both" | "abstract";
  tldrExtraFormat?: "remark" | "tldr";
  reviveSnapshots?: boolean;
  // lint: boolean;
}

export const ToolUpdateMetadata = defineRule<UpdateMetadataOption>({
  id: "tool-update-metadata",
  scope: "item",
  targetItemTypes: ["journalArticle", "preprint", "conferencePaper", "webpage", "blogPost"],
  category: "tool",
  cooldown: 0,
  async apply({ item, options, report, debug, signal }) {
    const original = item.toJSON() as TransformedData;
    // 1. extract identifiers
    const identifiers = extractIdentifiers(item);
    const initialIdentifiers = { ...identifiers };
    if (options.reviveSnapshots && isSnapshotItem(item) && !identifiers.DOI && !identifiers.arXiv && !identifiers.PMID && !identifiers.PMCID) {
      const snapshotCandidates = await discoverSnapshotIdentifiers(item, signal);
      for (const candidate of snapshotCandidates) {
        if (candidate.kind === "DOI" && !identifiers.DOI)
          identifiers.DOI = candidate.value;
        else if (candidate.kind === "arXiv" && !identifiers.arXiv)
          identifiers.arXiv = candidate.value;
        else if (candidate.kind === "PMID" && !identifiers.PMID)
          identifiers.PMID = candidate.value;
        else if (candidate.kind === "PMCID" && !identifiers.PMCID)
          identifiers.PMCID = candidate.value;
      }
    }
    const originalDOI = normalizeDOI(identifiers.DOI);
    const allowRelatedDOI = isPreprint(item, identifiers);
    debug("Identifiers: ", identifiers);
    if (Object.entries(identifiers).length === 0 && !String(item.getField("title") || "").trim() && !String(item.getField("publicationTitle") || "").trim()) {
      report({
        level: "error",
        message: getString("rule-tool-update-metadata-no-identifiers"),
      });
      return;
    }

    function createServiceContext(service: typeof serviceRegistry.services[number]): MetadataContext {
      return {
        item,
        identifiers,
        isPreprint: isPreprint(item, identifiers),
        debug: (msg: string) => debug(`[${service.id}] ${msg}`),
        signal,
      };
    }

    let errorMessage: string = "";

    // 2. get available metadata services
    const isAvailable = (service: typeof serviceRegistry.services[number]): boolean => {
      try {
        return (!service.supportedItemTypes || service.supportedItemTypes.includes(item.itemType)) && service.shouldApply(createServiceContext(service));
      }
      catch (error) {
        signal?.throwIfAborted();
        const message = error instanceof Error ? error.message : String(error);
        debug(`Failed to check ${service.name}: ${message}`);
        errorMessage += `${service.name}: ${message}\n`;
        return false;
      }
    };
    const orderedServices = "getOrderedMetadataServices" in serviceRegistry && typeof serviceRegistry.getOrderedMetadataServices === "function"
      ? serviceRegistry.getOrderedMetadataServices(serviceRegistry.services)
      : serviceRegistry.services;
    const availableServices = orderedServices.filter(isAvailable);
    debug(`Available services: ${availableServices.map(s => s.id).join(", ")}`);

    // 3. update identidiers
    for (const service of availableServices) {
      signal?.throwIfAborted();
      if (!service.updateIdentifiers)
        continue;

      const status = await service.updateIdentifiers?.(createServiceContext(service))
        .catch((error) => {
          signal?.throwIfAborted();
          const message = error instanceof Error ? error.message : String(error);
          debug(`Failed to update identifiers via ${service.name}: ${message}`);
          errorMessage += `${service.name}: ${message}\n`;
        });

      // To save resources, we expect that once a service has obtained a general identifier,
      // it will not attempt further operations.
      // This can prevent some items that could have been updated via DOI service from being
      // forced to use a rate-limited semantic scholar service.
      // When the number of services increases further, we may be able to change this logic.
      if (status) {
        if (originalDOI && !allowRelatedDOI && normalizeDOI(identifiers.DOI) !== originalDOI) {
          identifiers.DOI = originalDOI;
          delete identifiers.SemanticScholarID;
          report({ level: "warning", message: getString("rule-tool-update-metadata-identity-conflict", { args: { service: service.name } }) });
        }
        debug(`Identifiers updated via service ${service.name}: ${JSON.stringify(identifiers, null, 2)}`);
        break;
      }
    }

    // 3. request metadata and clean data
    let data: TransformedData | null = null;
    const sources = new Map<string, string>();
    const successfulServices = new Set<string>();
    const preferFullCreators = true;
    const allowInitialsFallback = getPref("metadata.creators.allowInitialsFallback", false) === true;
    let initialsFallbackCreators: TransformedData["creators"] | undefined;
    let initialsFallbackSource = "";
    const metadataServices = orderedServices.filter(isAvailable);
    const crossref = options.creatorsOnly ? undefined : metadataServices.find(service => service.id === "crossref-service" && service.fetch);
    let triedCrossref = false;
    let unavailablePaperID: string | undefined;
    const expectedType = (result: TransformedData) => options.mode === "all" && options.allowTypeChanged && result.itemType
      && Zotero.ItemTypes.getID(result.itemType)
      ? result.itemType
      : item.itemType;
    for (const service of metadataServices) {
      signal?.throwIfAborted();
      if (!service.fetch)
        continue;
      if (data && service.lookup === "url")
        continue;
      if (service === crossref)
        triedCrossref = true;

      debug(`Service ${service.name} processing...`);

      try {
        const semantic = service.id === "semantic-scholar-service";
        if (semantic)
          unavailablePaperID = semanticScholarPaperID(identifiers);
        const res = await service.fetch(createServiceContext(service));
        signal?.throwIfAborted();
        if (semantic && res)
          unavailablePaperID = undefined;
        if (!res) {
          debug(`Service ${service.name} failed: no response`);
          continue;
        }
        const transformedData = normalizeMetadata(service.transform?.(res));
        if (transformedData) {
          const identity = metadataIdentity(original, identifiers, transformedData, service.lookup);
          if (!identity) {
            report({ level: "warning", message: getString("rule-tool-update-metadata-identity-conflict", { args: { service: service.name } }) });
            continue;
          }
          // Creator name style preference: in "full" mode an initials-only
          // creator list is not authoritative, so hold it as fallback and let a
          // later service supply full names. Other fields from this service are kept.
          if (preferFullCreators && creatorsUseInitials(transformedData.creators)) {
            if (isFullerCreatorList(transformedData.creators, initialsFallbackCreators)) {
              initialsFallbackCreators = transformedData.creators;
              initialsFallbackSource = service.name;
            }
            debug(`Service ${service.name} returned initials-only creators; deferred.`);
            delete transformedData.creators;
          }
          // An echoed identifier alone is not a metadata update.
          if (!Object.entries(transformedData).some(([field, value]) => !["DOI", "itemType", "libraryCatalog"].includes(field) && (Array.isArray(value) ? value.length > 0 : Boolean(value))) && !initialsFallbackCreators?.length)
            continue;
          const merged = mergeSourcedMetadata(data ?? {}, transformedData, service.name, sources, preferFullCreators);
          if (options.repairCreators && !hasAuthors(data?.creators) && hasAuthors(transformedData.creators)) {
            merged.creators = transformedData.creators;
            sources.set("creators", service.name);
          }
          data = merged;
          successfulServices.add(service.name);
          const creatorsStillIncomplete = !hasAuthors(data.creators) || creatorsHaveAbbreviatedNames(data.creators);
          const needsCreatorUpgrade = preferFullCreators && options.repairCreators !== false && creatorsStillIncomplete
            && (options.mode === "all" || options.repairCreators || !hasAuthors(original.creators));
          const missing = options.creatorsOnly
            ? creatorsStillIncomplete
            : metadataMissing(data, original, options.mode, expectedType(data)).length
              || hasMissingJournalBiblio(data, original, options.mode, expectedType(data))
              || needsCreatorUpgrade
              || (options.repairCreators && creatorsStillIncomplete);
          if (!missing && (!crossref || triedCrossref || !isAvailable(crossref)))
            break;
        }
      }
      catch (error) {
        signal?.throwIfAborted();
        const message = error instanceof Error ? error.message : String(error);
        debug(`Service ${service.name} failed: ${message}`);
        errorMessage += `${service.name}: ${message}\n`;
      }
    }

    if (data && !hasAuthors(data.creators) && initialsFallbackCreators?.length) {
      const hasOriginalCreators = Boolean(original.creators?.some(c => !isPlaceholderCreator(c)));
      const canFallback = hasOriginalCreators
        ? !isCreatorDowngrade(original.creators, initialsFallbackCreators)
        : allowInitialsFallback;
      if (canFallback) {
        data.creators = initialsFallbackCreators;
        sources.set("creators", initialsFallbackSource);
      }
    }

    // Resolve independently of article metadata; merge before the shared edit guards.
    if (!options.creatorsOnly && isFieldValidForItemType("ISSN", item.itemType)
      && !String(original.ISSN || "").trim() && !String(data?.ISSN || "").trim()) {
      const resolved = await resolveMissingISSN({
        doi: originalDOI,
        publicationTitle: String(original.publicationTitle || data?.publicationTitle || ""),
        signal,
        debug,
      });
      signal?.throwIfAborted();
      if (resolved) {
        data = { ...data, ISSN: resolved.issn };
        sources.set("ISSN", resolved.source);
        successfulServices.add(resolved.source);
      }
    }

    const fillSummary = async () => {
      if (!options.tldrEnabled || options.creatorsOnly)
        return false;
      // Only suppress the exact request that just failed during this item update.
      if (unavailablePaperID && unavailablePaperID === resolvePaperIDForTLDR(item, identifiers))
        return false;
      return backfillItemTLDR(item, identifiers, {
        target: options.tldrTarget,
        extraFormat: options.tldrExtraFormat,
        report,
        debug,
        signal,
      });
    };
    if (!data) {
      if (await fillSummary())
        return;
      report({
        level: "error",
        message: getString("rule-tool-update-metadata-no-data", { args: { errors: errorMessage } }),
      });
      return;
    }
    else if (errorMessage) {
      report({
        level: "warning",
        message: getString("rule-tool-update-metadata-service-warning", { args: { service: [...successfulServices].join(", "), errors: errorMessage } }),
      });
    }

    debug("Clean data: ", data);
    const missing = options.creatorsOnly ? data.creators?.length ? [] : ["creators"] : metadataMissing(data, original, options.mode, expectedType(data));
    if (options.repairCreators && !hasAuthors(data.creators) && !missing.includes("creators"))
      missing.push("creators");
    if (missing.length)
      report({ level: "warning", message: getString("rule-tool-update-metadata-incomplete", { args: { fields: missing.join(", ") } }) });

    const unchanged = (field: string, value: unknown) => {
      if (isFieldProtected(item, field)) {
        report({ level: "info", field, code: "metadata-protected", message: getString("review-protected" as any, { args: { field } }) });
        return false;
      }
      if (metadataValuesEqual(field, (original as Record<string, unknown>)[field], value))
        return true;
      report({ level: "warning", message: getString("rule-tool-update-metadata-edited", { args: { field } }) });
      return false;
    };

    const currentIdentifiers = extractIdentifiers(item);
    const changedIdentifiers = [...new Set([...Object.keys(initialIdentifiers), ...Object.keys(currentIdentifiers)])]
      .filter(key => initialIdentifiers[key as keyof typeof initialIdentifiers] !== currentIdentifiers[key as keyof typeof currentIdentifiers]);
    if (changedIdentifiers.length) {
      report({ level: "warning", message: getString("rule-tool-update-metadata-edited", { args: { field: changedIdentifiers.join(", ") } }) });
      return;
    }

    // 4. apply field changes
    const canUpdateEditorial = !options.creatorsOnly && data.crossrefEditorial && unchanged("extra", item.getField("extra"));
    if (!options.creatorsOnly)
      applyItemType(item, data, options, original, unchanged, report, debug);
    applyItemCreators(item, data, options, original, sources, unchanged, report, debug);
    const { itemType, creators, crossrefEditorial, ...fields } = data;
    if (!options.creatorsOnly) {
      applyItemFields(item, fields, options, sources, unchanged, report, debug);
      if (canUpdateEditorial && applyCrossrefEditorial(item, data))
        report({ level: "info", code: "metadata-editorial-notice", field: "extra", source: "Crossref", message: getString("rule-tool-update-metadata-field-source", { args: { field: "Extra", source: "Crossref" } }) });
    }

    await fillSummary();

    // if (options.lint)
    //   addon.runner.add({ rules: "standard", items: item });
  },

  prepare() {
    return {
      mode: getPref("rule.tool-update-metadata.option.mode") === "all" ? "all" : "blank",
      allowTypeChanged: getPref("rule.tool-update-metadata.option.allow-type-changed"),
      repairCreators: getPref("metadata.repairCreators" as any, true) === true,
      tldrEnabled: getPref("workflow.tldrEnabled" as any, true) === true,
      tldrTarget: getPref("workflow.tldrTarget" as any, "note") as "note" | "extra" | "both" | "abstract",
      tldrExtraFormat: getPref("workflow.tldrExtraFormat" as any, "tldr") as "remark" | "tldr",
      reviveSnapshots: getPref("workflow.reviveSnapshots" as any, true) === true,
    };
  },
});
