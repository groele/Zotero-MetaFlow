import { config } from "../../../package.json";
import { resolveAddonHost } from "../../kernel/host-globals";
import { DEFAULT_PREFS } from "./preference-defaults";

const PREFS_PREFIX = config.prefsPrefix;

type PluginPrefsMap = _ZoteroTypes.Prefs["PluginPrefsMap"];

export { DEFAULT_PREFS };

export function getPref<K extends keyof PluginPrefsMap>(key: K, fallback?: PluginPrefsMap[K]) {
  const effectiveFallback = (fallback !== undefined ? fallback : DEFAULT_PREFS[key]) as PluginPrefsMap[K];
  const kernelPrefs = resolveAddonHost()?.kernel?.prefs;
  if (kernelPrefs)
    return kernelPrefs.get(key, effectiveFallback) as PluginPrefsMap[K];
  if (typeof Zotero === "undefined" || !Zotero.Prefs) {
    return effectiveFallback;
  }
  const value = Zotero.Prefs.get(`${PREFS_PREFIX}.${key}`, true) as PluginPrefsMap[K];
  return (value !== undefined ? value : effectiveFallback) as PluginPrefsMap[K];
}

export function setPref<K extends keyof PluginPrefsMap>(key: K, value: PluginPrefsMap[K]) {
  const kernelPrefs = resolveAddonHost()?.kernel?.prefs;
  if (kernelPrefs)
    return kernelPrefs.set(key, value);
  if (typeof Zotero === "undefined" || !Zotero.Prefs) {
    return;
  }
  return Zotero.Prefs.set(`${PREFS_PREFIX}.${key}`, value, true);
}

export function clearPref(key: string) {
  const kernelPrefs = resolveAddonHost()?.kernel?.prefs;
  if (kernelPrefs)
    return kernelPrefs.clear(key);
  if (typeof Zotero === "undefined" || !Zotero.Prefs) {
    return;
  }
  return Zotero.Prefs.clear(`${PREFS_PREFIX}.${key}`, true);
}

export function readIntPref(key: string, fallback: number, min: number, max: number): number {
  try {
    const value = (Zotero as any)?.Prefs?.get?.(`${PREFS_PREFIX}.${key}`, true);
    const num = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN;
    return Number.isInteger(num) && num >= min && num <= max ? num : fallback;
  }
  catch {
    return fallback;
  }
}
