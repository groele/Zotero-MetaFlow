import { defineRule } from "../../../services/lint/rule-base";
import { useSettingsDialog } from "../../../utils/dialog";
import { CONVERTIBLE_ITEM_TYPES, convertItemType } from "../../../utils/item-type-converter";
import { getString } from "../../../utils/locale";

interface ConvertItemTypeOptions {
  targetType: string;
  preserveUnmappedInExtra: boolean;
}

function getItemTypeLabel(itemType: string): string {
  try {
    return Zotero.ItemTypes.getLocalizedString(itemType) || itemType;
  }
  catch {
    return itemType;
  }
}

export const ToolConvertItemType = defineRule<ConvertItemTypeOptions>({
  id: "tool-convert-item-type",
  category: "tool",
  scope: "item",
  async prepare({ signal }) {
    const { dialog, openForSettings } = useSettingsDialog<ConvertItemTypeOptions>(signal);
    dialog.addSetting(getString("convert-type-option-target"), "targetType", {
      tag: "select",
      children: CONVERTIBLE_ITEM_TYPES.map(type => ({
        tag: "option",
        properties: { value: type, textContent: getItemTypeLabel(type) },
      })),
    });
    dialog.addSetting(getString("convert-type-option-preserve-extra"), "preserveUnmappedInExtra", {
      tag: "input",
      attributes: { type: "checkbox", checked: true },
    }, { valueType: "boolean" });
    return await openForSettings(getString("rule-tool-convert-item-type"));
  },
  apply({ item, options, debug }) {
    if (!options?.targetType)
      return;
    const prevType = item.itemType;
    if (convertItemType(item, options.targetType, options.preserveUnmappedInExtra))
      debug(`Converted itemType: ${prevType} -> ${options.targetType}`);
  },
});
