import { defineRule } from "../../../services/lint/rule-base";
import { sanitizeWebTitle } from "../../../services/metadata/tool-update-metadata/policy";

export function cleanTitleWebArtifacts(raw: string): string {
  const cleaned = sanitizeWebTitle(raw)
    .replace(/^(?:\[(?:PDF|Full\s*Text|Open\s*Access|Preprint)\]|\((?:PDF|Full\s*Text)\))\s*[:\-\u2013\u2014]?\s*/i, "")
    .replace(/\s*(?:\[(?:PDF|Full\s*Text)\]|\((?:PDF|Full\s*Text)\))$/i, "")
    .trim();
  if (!cleaned || cleaned.length < 3)
    return raw;
  return cleaned;
}

export const CorrectTitleWebArtifacts = defineRule({
  id: "correct-title-web-artifacts",
  scope: "field",
  targetItemField: "title",

  apply({ item }) {
    const raw = item.getField("title");
    if (!raw || typeof raw !== "string")
      return;
    const cleaned = cleanTitleWebArtifacts(raw);
    if (cleaned !== raw)
      item.setField("title", cleaned);
  },
});
