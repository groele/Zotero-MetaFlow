import { getPref } from "./prefs";

export function subsystemAllowsRule(id: string): boolean {
  if (id === "standard")
    return getPref("subsystem.normalization", true) !== false;
  if (/duplication|review-duplicates/.test(id))
    return getPref("subsystem.duplicates", true) !== false;
  if (/easyscholar|esi|nature/.test(id))
    return getPref("subsystem.journals", true) !== false;
  if (/update-metadata|doi-long|url-last-modified|review-preprint/.test(id))
    return getPref("subsystem.enrichment", true) !== false;
  if (id.startsWith("tool-"))
    return getPref("subsystem.tools", true) !== false;
  return getPref("subsystem.normalization", true) !== false;
}
