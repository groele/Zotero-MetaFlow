import type { ApplyContext } from "../lint/rule-base";
import type { MetadataDecision } from "./review-policy";
import type { TransformedData } from "./tool-update-metadata/services/base-service";
import { getString } from "../../utils/locale";
import { isFieldValidForItemType } from "../../utils/zotero";
import { isWritableItem } from "../transactions/item-write-policy";
import { shouldSkipPublicationDate } from "./automatic-policy";
import { isFieldProtected } from "./field-protection";
import { REVIEW_FIELDS } from "./review-policy";
import { revivalExtra } from "./snapshot-reviver";
import { applyCrossrefEditorial } from "./tool-update-metadata/applier";
import { isCreatorDowngrade, normalizeDOI } from "./tool-update-metadata/policy";
import { hasScientificTitleConflict, wouldFlattenTitle } from "./tool-update-metadata/scientific-title";

export function selectionIssue(selection: MetadataDecision): string | undefined {
  const { proposal, action, fields, acknowledged } = selection;
  if (action === "skip")
    return getString("review-skipped");
  if (proposal.blocked)
    return getString("review-blocked");
  if (proposal.conflicts.length && !acknowledged)
    return getString("review-needs-acknowledgement");
  if (proposal.preprintURL && proposal.changes.some(change => ["DOI", "itemType"].includes(change.field) && !fields.has(change.field)))
    return getString("review-version-required");
  return undefined;
}

export function assertReviewFresh(item: Zotero.Item, original: TransformedData): void {
  if (!isWritableItem(item))
    throw new Error(getString("review-stale"));
  const current = item.toJSON() as Record<string, unknown>;
  const expected = original as Record<string, unknown>;
  // Native saves also persist Extra, tags, collections and relationships.
  // Check the complete snapshot so unrelated pending edits cannot be committed implicitly.
  const fields = new Set([...Object.keys(expected), ...Object.keys(current)]);
  const stale = [...fields].some((field) => {
    const curVal = current[field];
    const expVal = expected[field];
    if (curVal === undefined && expVal === undefined)
      return false;
    return JSON.stringify(curVal ?? "") !== JSON.stringify(expVal ?? "");
  });
  if (stale)
    throw new Error(getString("review-stale"));
}

function preprintExtra(item: Zotero.Item, selection: MetadataDecision, type: _ZoteroTypes.Item.ItemType): string {
  const { proposal } = selection;
  let extra = String(item.getField("extra") || "");
  const add = (line: string) => {
    if (!extra.split(/\r?\n/).includes(line))
      extra += `${extra ? "\n" : ""}${line}`;
  };
  add(`MetaFlow preprint URL: ${proposal.preprintURL}`);
  add(`MetaFlow preprint identifier: ${proposal.identifier.value}`);
  if (proposal.original.DOI && normalizeDOI(proposal.original.DOI) !== normalizeDOI(proposal.candidate.DOI))
    add(`MetaFlow ${/^10\.48550\/arxiv\./i.test(normalizeDOI(proposal.original.DOI)) ? "preprint" : "previous"} DOI: ${proposal.original.DOI}`);
  for (const [field, value] of Object.entries(item.toJSON())) {
    if (typeof value === "string" && value && Zotero.ItemFields.getID(field) && !isFieldValidForItemType(field as _ZoteroTypes.Item.ItemField, type))
      add(`MetaFlow preprint ${field}: ${JSON.stringify(value)}`);
  }
  return extra;
}

export function applyReviewedMetadata(item: Zotero.Item, selection: MetadataDecision, report: ApplyContext["report"]): void {
  const issue = selectionIssue(selection);
  if (issue) {
    report({ level: "warning", message: issue });
    return;
  }
  if (selection.action === "related")
    return;
  assertReviewFresh(item, selection.proposal.original);
  const { proposal, fields } = selection;
  const sourceFor = (field: string) => (proposal.fieldSources ? proposal.fieldSources[field] : proposal.source) || getString("review-source-unknown" as any);
  const title = proposal.changes.find(change => change.field === "title");
  if (title && !fields.has("title") && (hasScientificTitleConflict(String(title.before), String(title.after)) || wouldFlattenTitle(String(title.before), String(title.after))))
    report({ level: "info", code: "metadata-science-preserved", field: "title", source: sourceFor("title"), message: getString("review-science-preserved" as any) });
  const date = proposal.changes.find(change => change.field === "date");
  if (date && !fields.has("date") && !proposal.excludedFields?.includes("date")
    && !proposal.revival && !proposal.preprintURL && shouldSkipPublicationDate(date.before, date.after)) {
    const source = sourceFor("date");
    report({ level: "info", code: "metadata-date-preserved", field: "date", source, message: getString("review-date-preserved", { args: { source, before: String(date.before), after: String(date.after) } }) });
  }
  const targetType = fields.has("itemType") ? proposal.candidate.itemType! : item.itemType;
  const targetID = Zotero.ItemTypes.getID(targetType);
  if (!targetID)
    throw new Error(getString("review-invalid-type"));
  const candidateCreators = fields.has("creators") && !isFieldProtected(item, "creators") ? proposal.candidate.creators : undefined;
  const validCreators = (candidateCreators || item.getCreators()).every((creator) => {
    const type = "creatorType" in creator ? Zotero.CreatorTypes.getID(creator.creatorType) : creator.creatorTypeID;
    return !!type && Zotero.CreatorTypes.isValidForItemType(type, targetID);
  });
  if (!validCreators)
    throw new Error(getString("rule-tool-update-metadata-invalid-creators"));
  if (targetType !== item.itemType && !proposal.preprintURL && !proposal.revival) {
    const convertibleSourceTypes = ["webpage", "blogPost", "document", "report", "manuscript"];
    const validTargetTypes = ["journalArticle", "conferencePaper", "book", "bookSection", "preprint"];
    if (!(convertibleSourceTypes.includes(item.itemType) && validTargetTypes.includes(targetType)))
      throw new Error(getString("review-invalid-type"));
  }
  const extra = proposal.preprintURL
    ? preprintExtra(item, selection, targetType)
    : proposal.revival
      ? revivalExtra(item, proposal, targetType)
      : undefined;
  if (targetType !== item.itemType)
    item.setType(targetID);
  if (extra !== undefined)
    item.setField("extra", extra);
  for (const change of proposal.changes) {
    if (!fields.has(change.field) || change.field === "itemType")
      continue;
    if (isFieldProtected(item, change.field)) {
      report({ level: "info", code: "metadata-protected", field: change.field, message: getString("review-protected" as any, { args: { field: change.field } }) });
      continue;
    }
    if (change.field === "creators") {
      const existingNonAuthors = (item.getCreators() || []).filter((creator: any) => {
        const cType = "creatorType" in creator ? creator.creatorType : (typeof Zotero !== "undefined" && Zotero.CreatorTypes?.getName ? Zotero.CreatorTypes.getName(creator.creatorTypeID) : "author");
        return cType && cType !== "author";
      });
      const candidateHasNonAuthors = (proposal.candidate.creators || []).some((creator: any) => ("creatorType" in creator ? creator.creatorType : "author") !== "author");
      const mergedCreators = (!candidateHasNonAuthors && existingNonAuthors.length > 0)
        ? [...proposal.candidate.creators!, ...existingNonAuthors]
        : proposal.candidate.creators!;
      if (isCreatorDowngrade(proposal.original.creators, mergedCreators))
        continue;
      item.setCreators(mergedCreators);
    }
    else if (isFieldValidForItemType(change.field, item.itemType)) {
      item.setField(change.field, change.after as string);
    }
    else {
      continue;
    }
    const source = sourceFor(change.field);
    report({ level: "info", code: "metadata-field-filled", field: change.field, source, message: getString("rule-tool-update-metadata-field-source", { args: { field: change.field, source } }) });
  }
  if (applyCrossrefEditorial(item, proposal.candidate))
    report({ level: "info", code: "metadata-editorial-notice", field: "extra", source: "Crossref", message: getString("review-field-applied", { args: { field: "Extra" } }) });
  if (proposal.revival) {
    report({
      level: "info",
      code: "metadata-snapshot-revived",
      source: proposal.source,
      message: getString("review-snapshot-revived", { args: { from: proposal.revival.from, to: targetType } }),
    });
  }
}

/** Reuse an existing published record when possible, without overwriting its metadata. */
export async function createRelatedVersion(item: Zotero.Item, selection: MetadataDecision, signal?: AbortSignal): Promise<Zotero.Item> {
  const issue = selectionIssue(selection);
  if (issue || selection.action !== "related")
    throw new Error(issue || getString("review-skipped"));
  assertReviewFresh(item, selection.proposal.original);
  if (item.hasChanged())
    throw new Error(getString("review-stale"));
  const doi = normalizeDOI(selection.proposal.candidate.DOI);
  if (!doi)
    throw new Error(getString("review-blocked"));
  const search = new Zotero.Search({ libraryID: item.libraryID });
  search.addCondition("DOI", "is", doi);
  const matches = (await Zotero.Items.getAsync(await search.search())).filter(candidate => candidate.id !== item.id && !candidate.deleted && candidate.isRegularItem() && ["journalArticle", "conferencePaper"].includes(candidate.itemType));
  if (matches.length > 1)
    throw new Error(getString("review-published-duplicates"));
  signal?.throwIfAborted();
  assertReviewFresh(item, selection.proposal.original);
  let published = matches[0];
  if (published && (!published.isEditable() || published.hasChanged()))
    throw new Error(getString("review-stale"));
  const existing = Boolean(published);
  const publishedOriginal = published ? JSON.parse(JSON.stringify(published.toJSON())) : undefined;
  if (!published) {
    published = new Zotero.Item(selection.proposal.candidate.itemType as "journalArticle" | "conferencePaper");
    published.libraryID = item.libraryID;
    for (const field of REVIEW_FIELDS) {
      const changed = selection.proposal.changes.some(change => change.field === field);
      const value = selection.proposal.excludedFields?.includes(field) || (changed && !selection.fields.has(field)) ? selection.proposal.original[field] : selection.proposal.candidate[field];
      if (field === "creators") {
        if (Array.isArray(value) && value.length)
          published.setCreators(value);
      }
      else if (typeof value === "string" && value && isFieldValidForItemType(field, published.itemType)) {
        published.setField(field, value);
      }
    }
    published.setField("DOI", doi);
    applyCrossrefEditorial(published, selection.proposal.candidate);
    published.setCollections(item.getCollections());
  }
  let sourceMutated = false;
  let publishedMutated = false;
  try {
    await Zotero.DB.executeTransaction(async () => {
      signal?.throwIfAborted();
      assertReviewFresh(item, selection.proposal.original);
      if (existing)
        assertReviewFresh(published, publishedOriginal!);
      if (!existing)
        await published.save();
      signal?.throwIfAborted();
      assertReviewFresh(item, selection.proposal.original);
      sourceMutated = publishedMutated = true;
      item.addRelatedItem(published);
      published.addRelatedItem(item);
      await item.save();
      await published.save();
    });
  }
  catch (error) {
    if (sourceMutated)
      await item.reload(["primaryData", "relations"], true);
    if (existing && publishedMutated)
      await published.reload(["primaryData", "relations"], true);
    throw error;
  }
  return published;
}
