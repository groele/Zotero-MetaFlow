import { defineRule } from "../../../services/lint/rule-base";
import { getAllItemFieldNames } from "../../../utils/zotero";

const COLLATOR = new Intl.Collator("en", { sensitivity: "base" });

export const CorrectExtraOrder = defineRule({
  id: "correct-extra-order",
  scope: "field",
  targetItemField: "extra",
  fieldMenu: {
    l10nID: "rule-correct-extra-order-menu-field",
  },
  async apply({ item }) {
    if (!item.getField?.("extra"))
      return;
    const zoteroFields = getAllItemFieldNames();
    const extraFields = ztoolkit.ExtraField.getExtraFields(item);
    if (!extraFields || extraFields.size === 0)
      return;

    const newExtraFields = sortExtraFieldMap(extraFields, zoteroFields);
    const oldKeys = [...extraFields.keys()];
    const newKeys = [...newExtraFields.keys()];
    const hasChanged = oldKeys.length !== newKeys.length
      || oldKeys.some((k, i) => {
        if (k !== newKeys[i])
          return true;
        const beforeVals = extraFields.get(k) || [];
        const afterVals = newExtraFields.get(k) || [];
        return beforeVals.length !== afterVals.length || beforeVals.some((v, j) => v !== afterVals[j]);
      });

    if (hasChanged) {
      await ztoolkit.ExtraField.replaceExtraFields(item, newExtraFields, { save: false });
    }
  },
});

export function sortExtraFieldMap(
  input: Map<string, string[]>,
  zoteroFields: string[] = [],
): Map<string, string[]> {
  const isCitationKey = (key: string) => key.toLowerCase() === "citation key" || key.toLowerCase() === "citation-key";
  const isOriginalField = (key: string) => key.toLowerCase().startsWith("original-");

  const entries = [...input.entries()];
  const standardFields = new Set(zoteroFields.map(field => field.toLowerCase()));
  const collator = COLLATOR;

  entries.sort(([keyA], [keyB]) => {
    const a = keyA.toLowerCase();
    const b = keyB.toLowerCase();

    // 1️⃣ citation key first
    const aIsCitation = isCitationKey(keyA);
    const bIsCitation = isCitationKey(keyB);
    if (aIsCitation && !bIsCitation)
      return -1;
    if (!aIsCitation && bIsCitation)
      return 1;

    // 2️⃣ Zotero build-in fields
    const aIsZotero = standardFields.has(a);
    const bIsZotero = standardFields.has(b);
    if (aIsZotero && !bIsZotero)
      return -1;
    if (!aIsZotero && bIsZotero)
      return 1;

    if (aIsZotero && bIsZotero) {
      if (a === "type" && b !== "type")
        return -1;
      if (b === "type" && a !== "type")
        return 1;
      return collator.compare(a, b);
    }

    // 3️⃣ Start with original-
    const aIsOriginal = isOriginalField(keyA);
    const bIsOriginal = isOriginalField(keyB);
    if (aIsOriginal && !bIsOriginal)
      return -1;
    if (!aIsOriginal && bIsOriginal)
      return 1;

    // 4️⃣ __nonStandard__ keep last
    if (keyA === "__nonStandard__" && keyB !== "__nonStandard__")
      return 1;
    if (keyB === "__nonStandard__" && keyA !== "__nonStandard__")
      return -1;

    // 5️⃣ Others, alphabetical
    return collator.compare(keyA, keyB);
  });

  const deduped = new Map<string, string[]>();
  for (const [key, values] of entries) {
    const isDoiKey = key.toLowerCase() === "doi";
    const seen = new Set<string>();
    const kept: string[] = [];
    for (const rawVal of values) {
      const trimmed = typeof rawVal === "string" ? rawVal.trim() : String(rawVal ?? "").trim();
      const norm = isDoiKey ? trimmed.toLowerCase() : trimmed;
      if (norm && seen.has(norm))
        continue;
      if (norm)
        seen.add(norm);
      kept.push(rawVal);
    }
    deduped.set(key, kept);
  }

  return deduped;
}
