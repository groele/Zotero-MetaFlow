/** Local checking must not silently perform remote enrichment. */
export const REMOTE_STANDARD_RULES = new Set(["require-doi", "correct-doi-long", "require-url-last-modified"]);

export const CORE_COMMANDS = new Set(["standard", "tool-update-metadata"]);

export function commandVisible(key: string, compact: boolean, enabled: boolean): boolean {
  return enabled && (!compact || CORE_COMMANDS.has(key));
}

export function commandPrimary(key: string, compact: boolean, configured: boolean): boolean {
  return compact ? CORE_COMMANDS.has(key) : configured;
}

export function ruleSupportsItems(
  rule: {
    scope: string;
    targetItemTypes?: readonly string[];
    ignoreItemTypes?: readonly string[];
    targetContentTypes?: readonly string[];
    targetLinkModes?: readonly number[];
  },
  items: {
    itemType: string;
    isAttachment?: () => boolean;
    attachmentContentType?: string;
    attachmentLinkMode?: number;
  }[],
): boolean {
  if (rule.scope === "attachment") {
    return items.some((item) => {
      const isAtt = item.isAttachment ? item.isAttachment() : item.itemType === "attachment";
      if (!isAtt)
        return false;
      if (rule.targetContentTypes?.length && !rule.targetContentTypes.includes(item.attachmentContentType || ""))
        return false;
      if (rule.targetLinkModes?.length && (item.attachmentLinkMode === undefined || !rule.targetLinkModes.includes(item.attachmentLinkMode)))
        return false;
      return true;
    });
  }
  return (rule.scope === "item" || rule.scope === "field" || rule.scope === "tag")
    && items.some(item => (!rule.targetItemTypes || rule.targetItemTypes.includes(item.itemType)) && !rule.ignoreItemTypes?.includes(item.itemType));
}
