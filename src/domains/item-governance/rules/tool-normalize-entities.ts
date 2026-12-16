import type { TagElementProps } from "zotero-plugin-toolkit";
import type { NormalizeFieldName, VariantCluster, VariantEntry } from "../../../utils/entity-clustering";
import { defineRule } from "../../../services/lint/rule-base";
import { useDialog, useSettingsDialog } from "../../../utils/dialog";
import {
  clusterCreatorVariants,
  clusterFieldVariants,
  formatCreatorDisplay,
  NORMALIZE_FIELD_OPTIONS,
  parseCreatorDisplay,
} from "../../../utils/entity-clustering";
import { getString } from "../../../utils/locale";

export interface NormalizeToolConfig {
  field: NormalizeFieldName;
  threshold: string;
  groupDiacritics: boolean;
  groupInitials: boolean;
}

export interface NormalizeToolOptions {
  field: NormalizeFieldName;
  replacements: Map<string, string>;
}

export function collectFieldVariantCounts(
  items: Pick<Zotero.Item, "getCreators" | "getField">[],
  field: NormalizeFieldName,
): VariantEntry[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (field === "creators") {
      for (const creator of item.getCreators()) {
        const display = formatCreatorDisplay(creator);
        if (display)
          counts.set(display, (counts.get(display) || 0) + 1);
      }
    }
    else {
      const value = String(item.getField(field as any, false, true) || "").trim();
      if (value)
        counts.set(value, (counts.get(value) || 0) + 1);
    }
  }
  return [...counts.entries()].map(([value, count]) => ({ value, count }));
}

export function buildReplacementMap(
  clusters: VariantCluster[],
  selections: Map<string, { enabled: boolean; canonical: string }>,
): Map<string, string> {
  const replacements = new Map<string, string>();
  for (const cluster of clusters) {
    const state = selections.get(cluster.id);
    if (!state?.enabled)
      continue;
    const target = state.canonical.trim();
    if (!target)
      continue;
    for (const variant of cluster.variants) {
      if (variant.value !== target)
        replacements.set(variant.value, target);
    }
  }
  return replacements;
}

export function applyEntityReplacements(
  item: Pick<Zotero.Item, "getCreators" | "setCreators" | "getField" | "setField">,
  field: NormalizeFieldName,
  replacements: Map<string, string>,
): boolean {
  if (!replacements.size)
    return false;
  if (field === "creators") {
    const creators = item.getCreators();
    let changed = false;
    for (const creator of creators) {
      const display = formatCreatorDisplay(creator);
      const target = replacements.get(display);
      if (!target || target === display)
        continue;
      const parsed = parseCreatorDisplay(target);
      creator.firstName = parsed.firstName;
      creator.lastName = parsed.lastName;
      creator.fieldMode = parsed.fieldMode;
      changed = true;
    }
    if (changed)
      item.setCreators(creators);
    return changed;
  }

  const current = String(item.getField(field as any, false, true) || "").trim();
  const target = replacements.get(current);
  if (target && target !== current) {
    item.setField(field as any, target);
    return true;
  }
  return false;
}

function getFieldLabel(field: NormalizeFieldName): string {
  if (field === "creators")
    return getString("normalize-field-creators");
  try {
    return Zotero.ItemFields.getLocalizedString(field) || field;
  }
  catch {
    return field;
  }
}

async function openClusterReviewDialog(
  field: NormalizeFieldName,
  clusters: VariantCluster[],
  signal?: AbortSignal,
): Promise<Map<string, string> | false> {
  const selections = new Map(
    clusters.map(c => [c.id, { enabled: true, canonical: c.canonical }]),
  );
  let confirmed = false;

  const dialog = new ztoolkit.Dialog(1, 1);
  const { openAndWaitClose } = useDialog(dialog, signal);

  const rows: TagElementProps[] = clusters.map((cluster) => {
    const state = selections.get(cluster.id)!;
    const summary = cluster.variants.map(v => `${v.value} (${v.count})`).join("  ·  ");
    return {
      tag: "div",
      styles: {
        display: "grid",
        gridTemplateColumns: "auto 1fr",
        gap: "8px",
        padding: "8px 10px",
        borderBottom: "1px solid var(--fill-quinary)",
        alignItems: "start",
      },
      children: [
        {
          tag: "input",
          attributes: { type: "checkbox" },
          properties: { checked: state.enabled },
          listeners: [{
            type: "change",
            listener: (e: Event) => {
              state.enabled = (e.target as HTMLInputElement).checked;
            },
          }],
        },
        {
          tag: "div",
          styles: { display: "flex", flexDirection: "column", gap: "4px" },
          children: [
            {
              tag: "div",
              properties: { textContent: summary },
              styles: { fontSize: "12px", color: "var(--fill-secondary)" },
            },
            {
              tag: "input",
              attributes: { type: "text" },
              properties: { value: state.canonical },
              styles: { width: "100%", padding: "4px 6px", fontSize: "13px" },
              listeners: [{
                type: "input",
                listener: (e: Event) => {
                  state.canonical = (e.target as HTMLInputElement).value;
                },
              }],
            },
          ],
        },
      ],
    };
  });

  dialog
    .addCell(0, 0, {
      tag: "div",
      styles: { padding: "12px", minWidth: "520px", maxWidth: "760px" },
      children: [
        {
          tag: "p",
          properties: { textContent: getString("normalize-review-summary", { args: { field: getFieldLabel(field), count: clusters.length } }) },
          styles: { margin: "0 0 10px 0", fontWeight: "600" },
        },
        {
          tag: "div",
          styles: { maxHeight: "360px", overflowY: "auto", border: "1px solid var(--fill-quinary)", borderRadius: "6px" },
          children: rows,
        },
      ],
    })
    .addButton(getString("normalize-review-apply"), "btn-ok", {
      callback: () => {
        confirmed = true;
      },
    })
    .addButton(getString("normalize-review-cancel"), "cancel");

  await openAndWaitClose(getString("rule-tool-normalize-entities"));
  if (!confirmed)
    return false;
  return buildReplacementMap(clusters, selections);
}

export const ToolNormalizeEntities = defineRule<NormalizeToolOptions>({
  id: "tool-normalize-entities",
  category: "tool",
  scope: "item",
  async prepare({ items, signal }) {
    const { dialog, openForSettings } = useSettingsDialog<NormalizeToolConfig>(signal);
    dialog.addSetting(getString("normalize-option-field"), "field", {
      tag: "select",
      children: NORMALIZE_FIELD_OPTIONS.map(field => ({
        tag: "option",
        properties: { value: field, textContent: getFieldLabel(field) },
      })),
    });
    dialog.addSetting(getString("normalize-option-threshold"), "threshold", {
      tag: "input",
      attributes: { type: "number", min: "0.5", max: "1.0", step: "0.05", value: "0.85" },
    });
    dialog.addSetting(getString("normalize-option-diacritics"), "groupDiacritics", {
      tag: "input",
      attributes: { type: "checkbox", checked: true },
    }, { valueType: "boolean" });
    dialog.addSetting(getString("normalize-option-initials"), "groupInitials", {
      tag: "input",
      attributes: { type: "checkbox", checked: true },
    }, { valueType: "boolean" });

    const config = await openForSettings(getString("rule-tool-normalize-entities"));
    if (!config)
      return false;

    const field = (config.field || "creators") as NormalizeFieldName;
    const rawThreshold = Number.parseFloat(config.threshold);
    const threshold = Number.isFinite(rawThreshold) ? Math.min(1, Math.max(0.5, rawThreshold)) : 0.85;
    const entries = collectFieldVariantCounts(items, field);
    const clusters = field === "creators"
      ? clusterCreatorVariants(entries, {
          threshold,
          groupDiacritics: config.groupDiacritics,
          groupInitials: config.groupInitials,
        })
      : clusterFieldVariants(entries, {
          field,
          threshold,
          groupDiacritics: config.groupDiacritics,
        });

    if (!clusters.length) {
      Zotero.alert(Zotero.getMainWindow(), addon.data.config.addonName, getString("normalize-no-variants"));
      return false;
    }

    const replacements = await openClusterReviewDialog(field, clusters, signal);
    if (!replacements || !replacements.size)
      return false;
    return { field, replacements };
  },
  apply({ item, options }) {
    applyEntityReplacements(item, options.field, options.replacements);
  },
});
