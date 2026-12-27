import type { ParentItemMetadata } from "../metadata/attachment-role-policy";
import {
  classifyAttachment,
  formatAttachmentFilename,
  normalizeForMatch,
  sanitizeComponent,
  SUPPLEMENT_FILENAME_RE,
  truncateUtf8,
  utf8ByteLength,
} from "../metadata/attachment-role-policy";
import { getPref } from "../preferences/prefs";

export type HygieneAttachmentRole = "main_pdf" | "supplement" | "snapshot" | "other";
export type HygieneTagTarget = "attachment" | "parent" | "both";

export interface AttachmentHygieneRoleConfig {
  enabled: boolean;
  renameFiles: boolean;
  filenameTemplate: string;
  syncTitlePrefix: boolean;
  addRoleTags: boolean;
  addFormatTag: boolean;
  tagTarget: HygieneTagTarget;
  mainLabel: string;
  supplementLabel: string;
  snapshotLabel: string;
  customSupplementKeywords: string;
}

export interface HygieneRoleClassification {
  role: HygieneAttachmentRole;
  confidence: number;
  evidence: string[];
}

const SNAPSHOT_TITLE_RE = /(?:^|\s)(?:snapshot|web\s*page|网页快照|快照)(?:\s|$)/i;
const MAIN_PLACEHOLDER_RE = /^(?:full\s*text(?:\s*pdf)?|accepted\s*(?:version|manuscript)|submitted\s*version|published\s*version|preprint|pdf|已提交版本|已接受版本|正式版|全文|正文)$/i;
const NON_PDF_SI_LABEL_RE = /(?:^|[\s._-])(?:(?:table|fig(?:ure)?|movie|video|data(?:set)?)[\s._-]*s\d+|source[\s._-]*data)(?:[\s._-]|$)|源数据|补充表/i;
const MAX_FILENAME_BYTES = 240;

export function isHygieneTagTarget(value: unknown): value is HygieneTagTarget {
  return value === "attachment" || value === "parent" || value === "both";
}

export function loadAttachmentHygieneRoleConfig(defaults?: {
  mainLabel?: string;
  supplementLabel?: string;
  snapshotLabel?: string;
}): AttachmentHygieneRoleConfig {
  const rawTarget = getPref("duplicates.hygiene.classifyRoles.tagTarget" as any, "attachment");
  const mainLabel = String(getPref("duplicates.hygiene.classifyRoles.mainLabel" as any, "") || "").trim()
    || defaults?.mainLabel
    || "正文";
  const supplementLabel = String(getPref("duplicates.hygiene.classifyRoles.supplementLabel" as any, "") || "").trim()
    || defaults?.supplementLabel
    || "支撑材料";
  const snapshotLabel = String(getPref("duplicates.hygiene.classifyRoles.snapshotLabel" as any, "") || "").trim()
    || defaults?.snapshotLabel
    || "快照";
  const filenameTemplate = String(
    getPref("duplicates.hygiene.classifyRoles.filenameTemplate" as any, "{author}_{year}_{title}_{role}") || "",
  ).trim() || "{author}_{year}_{title}_{role}";

  return {
    enabled: getPref("duplicates.hygiene.classifyRoles" as any, true) !== false,
    renameFiles: getPref("duplicates.hygiene.classifyRoles.renameFiles" as any, true) !== false,
    filenameTemplate,
    syncTitlePrefix: getPref("duplicates.hygiene.classifyRoles.syncTitlePrefix" as any, true) !== false,
    addRoleTags: getPref("duplicates.hygiene.classifyRoles.addRoleTags" as any, true) !== false,
    addFormatTag: getPref("duplicates.hygiene.classifyRoles.addFormatTag" as any, false) === true,
    tagTarget: isHygieneTagTarget(rawTarget) ? rawTarget : "attachment",
    mainLabel,
    supplementLabel,
    snapshotLabel,
    customSupplementKeywords: String(
      getPref("duplicates.hygiene.classifyRoles.customSupplementKeywords" as any, "") || "",
    ).trim(),
  };
}

export function parseCustomKeywords(raw: string): string[] {
  return String(raw || "")
    .split(/[,;，；、\n]+/)
    .map(part => part.trim())
    .filter(part => part.length > 0);
}

function matchesCustomKeywords(haystack: string, keywords: readonly string[]): string | null {
  if (!haystack || keywords.length === 0)
    return null;
  const lower = haystack.toLowerCase();
  const norm = normalizeForMatch(haystack);
  for (const kw of keywords) {
    const kwLower = kw.toLowerCase();
    const kwNorm = normalizeForMatch(kw);
    if (kwLower.length <= 3 && /^[a-z0-9]+$/i.test(kwLower)) {
      const boundary = new RegExp(`(?:^|[._\\-\\s\\[\\]()（）])${kwLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:[._\\-\\s\\[\\]()（）]|$)`, "i");
      if (boundary.test(haystack))
        return kw;
    }
    else if (lower.includes(kwLower) || (kwNorm && norm.includes(kwNorm))) {
      return kw;
    }
  }
  return null;
}

export function isPdfAttachment(filename: string, contentType: string): boolean {
  const ct = (contentType || "").toLowerCase();
  const fn = (filename || "").toLowerCase();
  return ct === "application/pdf" || fn.endsWith(".pdf");
}

export function isSnapshotAttachment(filename: string, title: string, contentType: string): boolean {
  const ct = (contentType || "").toLowerCase();
  const fn = (filename || "").toLowerCase();
  if (ct === "text/html" || ct === "application/xhtml+xml" || fn.endsWith(".html") || fn.endsWith(".htm"))
    return true;
  if (!isPdfAttachment(filename, contentType) && SNAPSHOT_TITLE_RE.test(title || ""))
    return true;
  return false;
}

function matchesParentTitleInName(name: string, parentTitle?: string, fullOnly = false): boolean {
  if (!name || !parentTitle)
    return false;
  const normName = normalizeForMatch(name);
  const normTitle = normalizeForMatch(parentTitle);
  const minLen = /[\u3400-\u9FFF]/.test(parentTitle) ? 6 : 12;
  if (normTitle.length >= minLen && normName.includes(normTitle))
    return true;
  if (fullOnly)
    return false;
  const words = normTitle.split(/\s+/).filter(w => w.length >= 3);
  if (words.length >= 3) {
    const prefix = words.slice(0, 3).join(" ");
    if (prefix.length >= 10 && normName.includes(prefix))
      return true;
  }
  return false;
}

export function classifyHygieneAttachment(input: {
  filename: string;
  title: string;
  contentType: string;
  headText: string;
  parentMeta?: ParentItemMetadata;
  customSupplementKeywords?: string;
  isSoleNonSupplementPdf?: boolean;
}): HygieneRoleClassification {
  const filename = input.filename || "";
  const title = input.title || "";
  const contentType = input.contentType || "";
  const headText = input.headText || "";
  const keywords = parseCustomKeywords(input.customSupplementKeywords || "");

  if (isSnapshotAttachment(filename, title, contentType)) {
    return { role: "snapshot", confidence: 9, evidence: ["content-type-html"] };
  }

  const combinedName = `${filename} ${title}`.trim();
  const matchedCustom = matchesCustomKeywords(combinedName, keywords)
    || matchesCustomKeywords(headText.slice(0, 1500), keywords);
  if (matchedCustom) {
    return {
      role: "supplement",
      confidence: 8,
      evidence: [`custom-keyword:${matchedCustom}`],
    };
  }

  if (isPdfAttachment(filename, contentType)) {
    const base = classifyAttachment(combinedName || filename, headText, input.parentMeta || {});
    // A generated "_Main.pdf" suffix must not hide the complete parent title on the next scan.
    if (base.role === "main_pdf" && matchesParentTitleInName(filename, input.parentMeta?.title, true))
      base.evidence.push("filename-matches-parent-title");
    if (base.role !== "other")
      return base;
    if (matchesParentTitleInName(combinedName, input.parentMeta?.title)) {
      return {
        role: "main_pdf",
        confidence: 6,
        evidence: [...base.evidence, "filename-matches-parent-title"],
      };
    }
    if (MAIN_PLACEHOLDER_RE.test(title.trim()) || input.isSoleNonSupplementPdf) {
      return {
        role: "main_pdf",
        confidence: 5,
        evidence: [...base.evidence, "main-pdf-fallback"],
      };
    }
    // Non-supplement PDFs without conflicting SI signals default to manuscript role
    const hasSupplementSignal = base.evidence.some(e => e.includes("supplement"));
    if (!hasSupplementSignal) {
      return {
        role: "main_pdf",
        confidence: 4,
        evidence: [...base.evidence, "default-non-supplement-pdf"],
      };
    }
    return base;
  }

  if (
    SUPPLEMENT_FILENAME_RE.test(combinedName)
    || SUPPLEMENT_FILENAME_RE.test(normalizeForMatch(combinedName))
    || NON_PDF_SI_LABEL_RE.test(combinedName)
  ) {
    return {
      role: "supplement",
      confidence: 7,
      evidence: ["non-pdf-supplement"],
    };
  }

  return { role: "other", confidence: 0, evidence: [] };
}

export function detectAttachmentFormatTag(filename: string, contentType: string): string | null {
  const ct = (contentType || "").toLowerCase();
  if (ct === "application/pdf")
    return "PDF";
  if (ct === "text/html" || ct === "application/xhtml+xml")
    return "HTML";
  if (ct === "application/zip" || ct === "application/x-zip-compressed")
    return "ZIP";
  if (ct.includes("wordprocessingml") || ct === "application/msword")
    return "DOCX";
  if (ct.includes("spreadsheetml") || ct === "application/vnd.ms-excel")
    return "XLSX";
  if (ct.includes("presentationml") || ct === "application/vnd.ms-powerpoint")
    return "PPTX";
  if (ct === "text/csv")
    return "CSV";

  const extMatch = /\.([a-z0-9]{2,6})$/i.exec((filename || "").trim());
  if (!extMatch)
    return null;
  const ext = extMatch[1].toUpperCase();
  return ext === "HTM" ? "HTML" : ext;
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function stripExistingRolePrefix(title: string, extraLabels: readonly string[] = []): string {
  const builtIn = [
    "正文",
    "主手稿",
    "补充材料",
    "支撑材料",
    "快照",
    "网页快照",
    "Main",
    "Manuscript",
    "Supplement",
    "SI",
    "Snapshot",
  ];
  const allLabels = [...new Set([...builtIn, ...extraLabels.map(s => s.trim()).filter(Boolean)])]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  const re = new RegExp(`^\\[(?:${allLabels.join("|")})(?:\\s*\\d+)?\\]\\s*`, "i");
  let cleaned = (title || "").trim();
  while (re.test(cleaned))
    cleaned = cleaned.replace(re, "").trim();
  return cleaned;
}

export function formatHygieneAttachmentTitle(
  originalTitle: string,
  parentTitle: string,
  role: HygieneAttachmentRole,
  index: number,
  labels: { mainLabel: string; supplementLabel: string; snapshotLabel: string },
): string {
  const extra = [labels.mainLabel, labels.supplementLabel, labels.snapshotLabel];
  const cleanOriginal = stripExistingRolePrefix(originalTitle, extra);
  const cleanParent = stripExistingRolePrefix(parentTitle.replace(/<\/?(?:sub|sup|i|b|em|strong|span)\b[^>]*>/gi, ""), extra);

  if (role === "main_pdf") {
    const base = cleanParent || cleanOriginal || "PDF";
    return index > 1 ? `[${labels.mainLabel} ${index}] ${base}` : `[${labels.mainLabel}] ${base}`;
  }
  if (role === "supplement") {
    const useOriginal = cleanOriginal && !MAIN_PLACEHOLDER_RE.test(cleanOriginal);
    const base = useOriginal ? cleanOriginal : (cleanParent || "SI");
    return index > 1 ? `[${labels.supplementLabel} ${index}] ${base}` : `[${labels.supplementLabel}] ${base}`;
  }
  if (role === "snapshot") {
    const base = cleanOriginal || cleanParent || "Snapshot";
    return index > 1 ? `[${labels.snapshotLabel} ${index}] ${base}` : `[${labels.snapshotLabel}] ${base}`;
  }
  return cleanOriginal || originalTitle;
}

export function formatHygieneFilename(
  parentMeta: ParentItemMetadata,
  role: HygieneAttachmentRole,
  index: number,
  template: string,
  originalFilename: string,
): string | null {
  if (role !== "main_pdf" && role !== "supplement")
    return null;

  const extMatch = /(\.[a-z0-9]{1,8})$/i.exec((originalFilename || "").trim());
  const ext = extMatch ? extMatch[1].toLowerCase() : ".pdf";

  if (ext === ".pdf") {
    return formatAttachmentFilename(parentMeta, role, index, template);
  }

  const author = sanitizeComponent(parentMeta.firstAuthorLastName, "Unknown", 40);
  const year = sanitizeComponent(parentMeta.year, "0000", 10);
  const title = sanitizeComponent(parentMeta.title, "Untitled", 80);
  const roleTag = role === "main_pdf"
    ? (index > 1 ? `Main__${index}` : "Main")
    : (index > 1 ? `Supplement__${index}` : "Supplement");

  const stem = sanitizeComponent(
    (template || "{author}_{year}_{title}_{role}")
      .replace(/\{author\}/gi, author)
      .replace(/\{year\}/gi, year)
      .replace(/\{title\}/gi, title)
      .replace(/\{role\}/gi, roleTag),
    `${author}_${year}_${title}_${roleTag}`,
    180,
  );
  const budget = Math.max(1, MAX_FILENAME_BYTES - utf8ByteLength(ext));
  const fitted = truncateUtf8(stem, budget).replace(/[.\s]+$/, "");
  return `${fitted}${ext}`;
}

export function resolveHygieneTags(
  role: HygieneAttachmentRole,
  formatTag: string | null,
  config: Pick<AttachmentHygieneRoleConfig, "addRoleTags" | "addFormatTag" | "mainLabel" | "supplementLabel" | "snapshotLabel">,
): string[] {
  if (!config.addRoleTags)
    return [];
  const tags: string[] = [];
  if (role === "main_pdf")
    tags.push(config.mainLabel);
  else if (role === "supplement")
    tags.push(config.supplementLabel);
  else if (role === "snapshot")
    tags.push(config.snapshotLabel);

  if (config.addFormatTag && formatTag)
    tags.push(formatTag);

  return [...new Set(tags.map(t => t.trim()).filter(Boolean))];
}
