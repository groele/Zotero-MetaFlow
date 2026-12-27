import type { ProtectedField } from "../storage/tracking-data";
import { getPref } from "../preferences/prefs";
import { protectedFields, trackingBlocked, trackingEntries, trackKey } from "../storage/tracking-data";

export function isFieldProtected(item: Zotero.Item, field: string): boolean {
  if (!item?.libraryID || !item.key || !protectedFields.includes(field as ProtectedField))
    return false;
  return (trackingBlocked() || trackingEntries().get(trackKey(item))?.locks?.includes(field as ProtectedField) === true)
    && getPref("maintenance.protect" as any, true) === true;
}

/** A merge may retire a protected item key, losing even unchanged field locks. */
export function hasProtectedFields(item: Zotero.Item): boolean {
  if (!item?.libraryID || !item.key)
    return false;
  return (trackingBlocked() || !!trackingEntries().get(trackKey(item))?.locks?.length)
    && getPref("maintenance.protect", true) === true;
}
