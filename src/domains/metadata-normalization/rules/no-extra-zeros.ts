import { defineRule } from "../../../services/lint/rule-base";

export function removeLeadingZeros(input: string, field?: "pages" | "issue" | "volume"): string {
  const trimmed = input.trim();
  // Preserve 6-8 digit single-zero-padded electronic article IDs (e.g. APS Phys. Rev. B 045102, AIP 012304)
  if ((!field || field === "pages") && /^0[1-9]\d{4,6}(?:-[A-Z0-9]+)?$/i.test(trimmed))
    return input;

  return input.replace(/(?<!\d\.)\b(0+)([1-9]\d*)/g, (full, zeros: string, rest: string, offset: number) => {
    // Preserve abbreviated page range end such as 100-05 (= 100–105), while still normalizing 0005-0010 -> 5-10
    if (zeros.length === 1 && rest.length === 1 && offset >= 3) {
      const before = input.slice(0, offset);
      const rangeStart = before.match(/([1-9]\d+)[-–]$/);
      if (rangeStart)
        return full;
    }
    return rest;
  });
}

type Field = "pages" | "issue" | "volume";

function createRule(targetItemField: Field) {
  return defineRule({
    id: `no-${targetItemField}-extra-zeros`,
    scope: "field",
    targetItemTypes: ["journalArticle"],
    targetItemField,
    apply: ({ item }) => {
      const fieldValue = item.getField(targetItemField);
      if (!fieldValue)
        return;
      const newFieldValue = removeLeadingZeros(String(fieldValue), targetItemField);
      if (newFieldValue !== String(fieldValue)) {
        item.setField(targetItemField, newFieldValue);
      }
    },
  });
}

export const NoPagesExtraZeros = createRule("pages");
export const NoIssueExtraZeros = createRule("issue");
export const NoVolumeExtraZeros = createRule("volume");
