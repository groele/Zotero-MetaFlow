export const CONVERTIBLE_ITEM_TYPES = [
  "journalArticle",
  "conferencePaper",
  "preprint",
  "book",
  "bookSection",
  "report",
  "thesis",
  "webpage",
  "document",
  "patent",
] as const;

export type ConvertibleItemType = (typeof CONVERTIBLE_ITEM_TYPES)[number];

const FIELD_EQUIVALENTS: Record<string, readonly string[]> = {
  publicationTitle: ["proceedingsTitle", "bookTitle", "websiteTitle", "blogTitle", "repository"],
  proceedingsTitle: ["publicationTitle", "bookTitle", "conferenceName"],
  bookTitle: ["publicationTitle", "proceedingsTitle"],
  websiteTitle: ["publicationTitle", "blogTitle", "repository"],
  blogTitle: ["websiteTitle", "publicationTitle"],
  repository: ["publicationTitle", "websiteTitle", "archive"],
  publisher: ["institution", "university"],
  institution: ["publisher", "university"],
  university: ["institution", "publisher"],
  conferenceName: ["meetingName"],
  meetingName: ["conferenceName"],
  reportNumber: ["documentNumber", "patentNumber"],
  documentNumber: ["reportNumber"],
  reportType: ["thesisType", "type"],
  thesisType: ["reportType", "type"],
  type: ["reportType", "thesisType"],
};

export interface TypeConversionPlan {
  fieldsToSet: Record<string, string>;
  extraText?: string;
}

/**
 * Computes a lossless field-mapping plan when converting between Zotero item types.
 * Compatible fields and semantic aliases are mapped into `fieldsToSet`; remaining non-empty
 * fields can be preserved in `extra` without overwriting existing `extra` content.
 */
export function planItemTypeConversion(
  snapshot: Record<string, string>,
  sourceType: string,
  targetType: string,
  validTargetFields: ReadonlySet<string>,
  preserveUnmappedInExtra = true,
): TypeConversionPlan {
  const fieldsToSet: Record<string, string> = {};
  const preservedLines: string[] = [];
  const baseExtra = String(snapshot.extra || "").trim();

  for (const [field, rawValue] of Object.entries(snapshot)) {
    if (field === "extra")
      continue;
    const value = String(rawValue || "").trim();
    if (!value)
      continue;

    if (validTargetFields.has(field)) {
      fieldsToSet[field] = value;
      continue;
    }

    const aliases = FIELD_EQUIVALENTS[field] || [];
    const targetAlias = aliases.find(alias => validTargetFields.has(alias) && !snapshot[alias]?.trim() && !fieldsToSet[alias]);
    if (targetAlias) {
      fieldsToSet[targetAlias] = value;
      continue;
    }

    if (preserveUnmappedInExtra) {
      const line = `${field} (${sourceType}): ${value}`;
      if (!baseExtra.includes(line))
        preservedLines.push(line);
    }
  }

  let extraText: string | undefined;
  if (preservedLines.length) {
    extraText = baseExtra ? `${baseExtra}\n${preservedLines.join("\n")}` : preservedLines.join("\n");
  }

  return { fieldsToSet, extraText };
}

export function convertItemType(
  item: Zotero.Item,
  targetType: string,
  preserveUnmappedInExtra = true,
): boolean {
  if (!targetType || item.itemType === targetType)
    return false;

  const sourceType = item.itemType;
  const sourceTypeID = Zotero.ItemTypes.getID(sourceType);
  const targetTypeID = Zotero.ItemTypes.getID(targetType);
  if (!sourceTypeID || !targetTypeID)
    return false;

  const sourceFields: string[] = (Zotero.ItemFields.getItemTypeFields(sourceTypeID) as number[])
    .map((id: number) => Zotero.ItemFields.getName(id))
    .filter((name): name is string => Boolean(name));

  const snapshot: Record<string, string> = {};
  for (const field of sourceFields) {
    const val = String(item.getField(field, false, true) || "");
    if (val.trim())
      snapshot[field] = val;
  }

  const targetFieldIDs = Zotero.ItemFields.getItemTypeFields(targetTypeID) as number[];
  const validTargetFields = new Set<string>(
    targetFieldIDs.map((id: number) => Zotero.ItemFields.getName(id)).filter((name): name is string => Boolean(name)),
  );

  item.setType(targetTypeID);

  const plan = planItemTypeConversion(snapshot, sourceType, targetType, validTargetFields, preserveUnmappedInExtra);
  for (const [field, value] of Object.entries(plan.fieldsToSet)) {
    const current = String(item.getField(field, false, true) || "").trim();
    if (!current || current !== value)
      item.setField(field, value);
  }
  if (plan.extraText !== undefined && validTargetFields.has("extra"))
    item.setField("extra", plan.extraText);

  return true;
}
