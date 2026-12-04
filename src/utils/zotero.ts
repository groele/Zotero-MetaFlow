export function isRegularItem() {
  const items = Zotero.getActiveZoteroPane()?.getSelectedItems() ?? [];
  const isRegularItem = items.some(item => item.isRegularItem());
  return isRegularItem;
}

const fieldValidityCache = new WeakMap<object, Map<string, boolean>>();
const allFieldNamesCache = new WeakMap<object, string[]>();

export function isFieldValidForItemType(field: _ZoteroTypes.Item.ItemField, itemTypeID: number): boolean;
export function isFieldValidForItemType(field: _ZoteroTypes.Item.ItemField, itemType: _ZoteroTypes.Item.ItemType): boolean;
export function isFieldValidForItemType(field: _ZoteroTypes.Item.ItemField, itemType: _ZoteroTypes.Item.ItemType | number) {
  const itemFields = Zotero.ItemFields;
  if (typeof itemType === "number") {
    return itemFields.isValidForType(itemFields.getID(field), itemType);
  }
  let cache = fieldValidityCache.get(itemFields);
  if (!cache) {
    cache = new Map<string, boolean>();
    fieldValidityCache.set(itemFields, cache);
  }
  const key = `${itemType}:${field}`;
  const cached = cache.get(key);
  if (cached !== undefined)
    return cached;
  const valid = Boolean(itemFields.isValidForType(
    itemFields.getID(field),
    Zotero.ItemTypes.getID(itemType),
  ));
  cache.set(key, valid);
  return valid;
}

export function getAllItemFieldNames(): string[] {
  const itemFields = Zotero.ItemFields;
  let cached = allFieldNamesCache.get(itemFields);
  if (!cached) {
    cached = (itemFields.getAll() as { id: number; name: string }[]).map(f => f.name);
    allFieldNamesCache.set(itemFields, cached);
  }
  return cached;
}

export function getUsedItemFields(item: Zotero.Item): _ZoteroTypes.Item.ItemField[] {
  return item.getUsedFields().map(Zotero.ItemFields.getName);
}

/**
 * Resolves the actual valid field name for an item when baseField or mappedField is used
 */
export function getActualField(item: Zotero.Item, baseField: _ZoteroTypes.Item.ItemField): _ZoteroTypes.Item.ItemField | undefined {
  if (isFieldValidForItemType(baseField, item.itemType)) {
    return baseField;
  }
  const mapped = (Zotero.ItemFields.getTypeFieldsFromBase(baseField, true) as _ZoteroTypes.Item.ItemField[])
    ?.find(f => isFieldValidForItemType(f, item.itemType));
  return mapped;
}
