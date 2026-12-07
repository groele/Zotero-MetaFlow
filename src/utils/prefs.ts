import { config } from "../../package.json";
import { resolveAddonHost } from "../kernel/host-globals";

const PREFS_PREFIX = config.prefsPrefix;

type PluginPrefsMap = _ZoteroTypes.Prefs["PluginPrefsMap"];

export const DEFAULT_PREFS: Partial<PluginPrefsMap> = {
  "menu.compact": true,
  "workflow.remoteAuthorsOnCheck": false,
  "workflow.showActionsPane": true,
  "workflow.actionsPanePosition": "after-journal",
  "workflow.actionsPaneOrderSynced": false,
  "workflow.updateBibliographic": true,
  "workflow.updateVersions": true,
  "workflow.reviveSnapshots": true,
  "workflow.tldrEnabled": true,
  "workflow.tldrTarget": "note",
  "workflow.preprintUpgradeMode": "related",
  "metadata.politeEmail": "",
  "workflow.tldrExtraFormat": "tldr",
  "workflow.tldrShowInInfoPane": true,
  "workflow.formatAfterUpdate": true,
  "workflow.scanPDF": false,
  "workflow.searchTitle": false,
  "workflow.reviewDuplicatesOnCheck": false,
  "workflow.reviewDuplicatesOnUpdate": false,
  "workflow.interactiveReview": false,
  "duplicates.defaultAction": "cancel",
  "duplicates.masterStrategy": "oldest",
  "duplicates.concurrency": 3,
  "duplicates.mergeDifferentTypes": false,
  "duplicates.showStats": true,
  "duplicates.nonDuplicatePairs": "[]",
  "cache.customDirectory": "",
  "cache.easyScholarHours": 72,
  "cache.semanticScholarHours": 24,
  "cache.historyDays": 30,
  "cache.historyLimit": 200,
  "cache.maxMiB": 8,
  "cache.maxEntries": 1024,
  "metadata.repairCreators": true,
  "metadata.updateJournalInfo": true,
  "easyscholar.columns.esi": true,
  "rule.require-journal-abbr.tagSource": false,
  "rule.require-journal-abbr.letterCase": "keep",
  "rule.require-journal-abbr.existingPolicy": "known",
  "rule.require-journal-abbr.matchMode": "exact",
  "rule.require-journal-abbr.profile": "combined",
  "rule.require-journal-abbr.sourceMode": "auto",
  "insights.esiSourcePriority": "local-only",
  "insights.natureSourcePriority": "local-only",
  "insights.natureDatasetUUID": "",
  "lint.onAdded": true,
  "lint.onGroup": false,
  "lint.notify": true,
  "lint.numConcurrent": 1,
  "lint.delayOnAdded": 500,
  "richtext.toolBar": true,
  "richtext.hotkey": true,
  "shortcut.subscript": "accel,=",
  "shortcut.supscript": "accel,shift,=",
  "shortcut.bold": "accel,B",
  "shortcut.italic": "accel,I",
  "shortcut.nocase": "accel,N",
  "shortcut.lint": "accel,alt,L",
  "shortcut.chemicalFormula": "accel,alt,S",
  "shortcut.easyScholar": "accel,J",
  "shortcut.titleSentence": "accel,T",
  "shortcut.publicationCase": "accel,U",
  "shortcut.dataDirectory": "alt,D",
  "shortcut.profileDirectory": "alt,P",
  "metadata.autoUpdateOnAdded": false,
  "rule.no-item-duplication": true,
  "rule.no-article-webpage": true,
  "rule.no-journal-preprint": true,
  "rule.no-value-nullish": true,
  "rule.no-field-misuse": true,
  "rule.correct-attachment-roles": false,
  "rule.correct-attachment-roles.renamePdf": true,
  "rule.correct-attachment-roles.syncTitle": true,
  "rule.correct-attachment-roles.template": "{author}_{year}_{title}_{role}",
  "rule.no-title-trailing-dot": true,
  "rule.correct-title-web-artifacts": true,
  "rule.require-title": true,
  "rule.no-doi-prefix": true,
  "rule.no-issue-extra-zeros": true,
  "rule.no-pages-extra-zeros": false,
  "rule.no-volume-extra-zeros": true,
  "rule.require-language": true,
  "rule.require-language.only": true,
  "rule.require-language.only.cmn": true,
  "rule.require-language.only.eng": true,
  "rule.require-language.only.other": "",
  "rule.require-language.verify-before": false,
  "rule.require-short-title": true,
  "rule.require-journal-abbr": true,
  "rule.require-journal-abbr.infer": true,
  "rule.require-journal-abbr.usefull": false,
  "rule.require-journal-abbr.usefullZh": false,
  "rule.require-journal-abbr.withDots": true,
  "rule.require-journal-abbr.customDataPath": "",
  "insights.esiFormat": "{subject}ESI",
  "insights.esiCustomDataPath": "",
  "insights.showPane": true,
  "insights.shareMode": "silent",
  "insights.shareSilentFormat": "image",
  "insights.natureCustomDataPath": "",
  "easyscholar.secretKey": "",
  "easyscholar.writeToExtra": false,
  "easyscholar.autoUpdateOnAdded": false,
  "easyscholar.fields.jcr": true,
  "easyscholar.fields.casUpgrade": true,
  "easyscholar.fields.casBasic": true,
  "easyscholar.fields.casSmall": true,
  "easyscholar.fields.casTop": true,
  "easyscholar.fields.casWarning": true,
  "easyscholar.fields.impactFactor": true,
  "easyscholar.fields.impactFactor5Year": true,
  "easyscholar.fields.sci": true,
  "easyscholar.fields.ssci": true,
  "easyscholar.fields.ei": true,
  "easyscholar.fields.ahci": true,
  "easyscholar.fields.jci": true,
  "easyscholar.fields.esi": true,
  "easyscholar.fields.ajg": true,
  "easyscholar.fields.ccf": true,
  "easyscholar.fields.fms": true,
  "easyscholar.fields.utd24": true,
  "easyscholar.fields.ft50": true,
  "easyscholar.fields.cssci": true,
  "easyscholar.fields.pku": true,
  "easyscholar.fields.cscd": true,
  "easyscholar.fields.technologyCore": true,
  "rule.require-university-place": true,
  "rule.require-doi": true,
  "rule.require-creators": true,
  "rule.correct-title-sentence-case": true,
  "rule.correct-title-sentence-case.custom-term-path": "",
  "rule.correct-title-sentence-case.disabled-languages": "zh,de",
  "rule.correct-title-chemical-formula": true,
  "rule.correct-title-chemical-formula.normalize-spaces": true,
  "rule.correct-title-punctuation": true,
  "rule.correct-title-punctuation.quotes": false,
  "rule.correct-shortTitle-sentence-case": true,
  "rule.correct-creators-case": true,
  "rule.correct-creators-pinyin": false,
  "rule.correct-creators-punctuation": true,
  "rule.correct-creators-name-style": true,
  "metadata.creators.nameStyle": "full",
  "metadata.creators.protectFullNames": true,
  "metadata.creators.allowInitialsFallback": true,
  "rule.correct-date-format": true,
  "rule.correct-filing-date-format": true,
  "rule.correct-issue-date-format": true,
  "rule.correct-priority-date-format": true,
  "rule.correct-publication-title-alias": true,
  "rule.correct-publication-title-case": true,
  "rule.correct-pages-connector": true,
  "rule.correct-pages-range": false,
  "rule.correct-conference-abbr": true,
  "rule.correct-thesis-type": true,
  "rule.correct-university-punctuation": true,
  "rule.correct-doi-long": true,
  "rule.correct-identifier-format": true,
  "rule.correct-edition-numeral": true,
  "rule.correct-volume-numeral": true,
  "rule.correct-bookTitle-sentence-case": true,
  "rule.correct-proceedingsTitle-sentence-case": false,
  "rule.correct-extra-order": true,
  "rule.correct-place-name": true,
  "rule.correct-publisher-name": true,
  "rule.correct-url-clean": true,
  "rule.correct-abstract-format": true,
  "rule.tool-normalize-entities": true,
  "rule.tool-update-metadata.option.slient": false,
  "rule.tool-update-metadata.option.mode": "blank",
  "rule.tool-update-metadata.option.allow-type-changed": true,
  "semanticScholarToken": "",
  "menu.standard": true,
  "menu.correct-title-sentence-case": true,
  "menu.correct-title-chemical-formula": true,
  "menu.correct-creators-case": true,
  "menu.correct-creators-pinyin": true,
  "menu.require-language": true,
  "menu.tool-set-language": true,
  "menu.correct-publication-title-alias": true,
  "menu.correct-publication-title-case": true,
  "menu.require-journal-abbr": true,
  "menu.tool-query-esi": true,
  "menu.tool-update-easyscholar": true,
  "menu.correct-conference-abbr": true,
  "menu.require-university-place": true,
  "menu.tool-update-metadata": true,
  "menu.tool-title-guillemet": true,
  "menu.no-doi-prefix": true,
  "menu.tool-get-short-doi": true,
  "menu.correct-date-format": true,
  "menu.correct-attachment-roles": true,
  "menu.tool-clean-extra": true,
  "menu.tool-csl-helper": true,
  "menu.tool-creators-ext": true,
  "menu.tool-query-nature-index": true,
  "menu.correct-title-punctuation": true,
  "menu.correct-extra-order": true,
  "menu.correct-place-name": true,
  "menu.correct-publisher-name": true,
  "menu.tool-normalize-entities": true,
  "rule.tool-set-language": true,
  "rule.tool-title-guillemet": true,
  "rule.tool-clean-extra": true,
  "rule.tool-csl-helper": true,
  "rule.tool-creators-ext": true,
  "rule.tool-get-short-doi": true,
  "rule.tool-query-nature-index": true,
  "cleanExtra": false,
};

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
