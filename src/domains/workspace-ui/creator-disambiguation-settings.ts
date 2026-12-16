import type {
  CjkCreatorFormat,
  CreatorStorageFormatOptions,
  PinyinCreatorFormat,
  WesternCreatorFormat,
} from "../../services/metadata/creator-name-formatter";
import { isCreatorApiProfile } from "../../services/metadata/creator-disambiguation-api";
import { isCreatorFormatPreset } from "../../services/metadata/creator-disambiguation-format";
import {
  buildCreatorFormatPreview,
  isCjkCreatorFormat,
  isPinyinCreatorFormat,
  isWesternCreatorFormat,
} from "../../services/metadata/creator-name-formatter";
import { preferenceListeners } from "../../services/preferences/preference-listeners";
import { getPref, setPref } from "../../services/preferences/prefs";
import { bumpLintPrefsRevision } from "../../utils/lint-fingerprint-cache";
import { flashSavedFeedback } from "./settings-bridgeflow-ui";

const QUICK_PRESETS: Record<string, CreatorStorageFormatOptions> = {
  recommended: { western: "full", pinyin: "joined", cjk: "split" },
  engineering: { western: "full-middle-initial", pinyin: "hyphenated", cjk: "split" },
  gbt7714: { western: "initials-compact", pinyin: "initials-compact", cjk: "split" },
  preserve: { western: "preserve", pinyin: "preserve", cjk: "preserve" },
};

export function setupCreatorDisambiguationSettings(pane: Element) {
  const listen = preferenceListeners(pane);
  const formatSelect = pane.querySelector<HTMLSelectElement>("#metaref-creator-disambiguation-format");
  const apiSelect = pane.querySelector<HTMLSelectElement>("#metaref-creator-disambiguation-api-profile");
  const westernSelect = pane.querySelector<HTMLSelectElement>("#metaref-creator-format-western");
  const pinyinSelect = pane.querySelector<HTMLSelectElement>("#metaref-creator-format-pinyin");
  const cjkSelect = pane.querySelector<HTMLSelectElement>("#metaref-creator-format-cjk");
  const previewWestern = pane.querySelector<HTMLElement>("#metaref-creator-preview-western");
  const previewPinyin = pane.querySelector<HTMLElement>("#metaref-creator-preview-pinyin");
  const previewCjk = pane.querySelector<HTMLElement>("#metaref-creator-preview-cjk");

  const readStorageOptions = (): CreatorStorageFormatOptions => {
    const rawW = getPref("creators.format.western" as any, "preserve");
    const rawP = getPref("creators.format.pinyin" as any, "preserve");
    const rawC = getPref("creators.format.cjk" as any, "preserve");
    const western: WesternCreatorFormat = isWesternCreatorFormat(rawW) ? rawW : "preserve";
    const pinyin: PinyinCreatorFormat = isPinyinCreatorFormat(rawP) ? rawP : "preserve";
    const cjk: CjkCreatorFormat = isCjkCreatorFormat(rawC) ? rawC : "preserve";
    return { western, pinyin, cjk };
  };

  const renderPreview = (opts: CreatorStorageFormatOptions) => {
    const preview = buildCreatorFormatPreview(opts);
    if (previewWestern)
      previewWestern.textContent = preview.western;
    if (previewPinyin)
      previewPinyin.textContent = preview.pinyin;
    if (previewCjk)
      previewCjk.textContent = preview.cjk;
  };

  const sync = () => {
    if (formatSelect) {
      const current = getPref("creators.disambiguation.format" as any, "full-western");
      formatSelect.value = isCreatorFormatPreset(current) ? current : "full-western";
    }
    if (apiSelect) {
      const current = getPref("creators.disambiguation.apiProfile" as any, "auto");
      apiSelect.value = isCreatorApiProfile(current) ? current : "auto";
    }
    const opts = readStorageOptions();
    if (westernSelect)
      westernSelect.value = opts.western;
    if (pinyinSelect)
      pinyinSelect.value = opts.pinyin;
    if (cjkSelect)
      cjkSelect.value = opts.cjk;
    renderPreview(opts);
  };

  if (formatSelect) {
    listen(formatSelect, "change", () => {
      if (isCreatorFormatPreset(formatSelect.value))
        setPref("creators.disambiguation.format" as any, formatSelect.value);
    });
  }
  if (apiSelect) {
    listen(apiSelect, "change", () => {
      if (isCreatorApiProfile(apiSelect.value))
        setPref("creators.disambiguation.apiProfile" as any, apiSelect.value);
    });
  }
  if (westernSelect) {
    listen(westernSelect, "change", () => {
      if (isWesternCreatorFormat(westernSelect.value)) {
        setPref("creators.format.western" as any, westernSelect.value);
        bumpLintPrefsRevision();
        renderPreview(readStorageOptions());
      }
    });
  }
  if (pinyinSelect) {
    listen(pinyinSelect, "change", () => {
      if (isPinyinCreatorFormat(pinyinSelect.value)) {
        setPref("creators.format.pinyin" as any, pinyinSelect.value);
        bumpLintPrefsRevision();
        renderPreview(readStorageOptions());
      }
    });
  }
  if (cjkSelect) {
    listen(cjkSelect, "change", () => {
      if (isCjkCreatorFormat(cjkSelect.value)) {
        setPref("creators.format.cjk" as any, cjkSelect.value);
        bumpLintPrefsRevision();
        renderPreview(readStorageOptions());
      }
    });
  }

  for (const btn of pane.querySelectorAll<HTMLButtonElement>(".metaref-creator-preset-btn[data-creator-preset]")) {
    listen(btn, "click", () => {
      const key = btn.getAttribute("data-creator-preset") || "";
      const preset = QUICK_PRESETS[key];
      if (!preset)
        return;
      setPref("creators.format.western" as any, preset.western);
      setPref("creators.format.pinyin" as any, preset.pinyin);
      setPref("creators.format.cjk" as any, preset.cjk);
      bumpLintPrefsRevision();
      sync();
      flashSavedFeedback(pane);
    });
  }

  listen(pane, "metaref-preferences-synced", sync);
  sync();
}
