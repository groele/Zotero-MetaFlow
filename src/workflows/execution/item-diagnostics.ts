import type { ItemHealthSummary } from "./item-health";
import { removeTrailingDot } from "../../domains/metadata-normalization/rules/no-title-trailing-dot";
import { readEditorialNotices } from "../../services/metadata/editorial-notices";
import { isUnconvertedArxivPreprint, isUnconvertedBiorxivPreprint, isUnrevivedSnapshot } from "../../services/metadata/preprint-status";
import { isPlaceholderCreator } from "../../services/metadata/review-policy";
import { extractDOIFromUrl } from "../../services/metadata/tool-update-metadata/identifiers";
import { sanitizeWebTitle } from "../../services/metadata/tool-update-metadata/policy";
import { getString } from "../../utils/locale";
import { isFieldValidForItemType } from "../../utils/zotero";
import { buildItemHealthSummary, hasGluedTitleWords, inspectFormatAndIdentifierDefects, isAllCapsEnglishTitle, isIncompleteTwoFieldCreator } from "./item-health";

export type { ItemHealthSummary };
export type DefectFixAction = "update" | "format" | "preprint";

export interface ItemDefect {
  code: string;
  level: "error" | "warning" | "suggestion";
  field?: string;
  message: string;
  fixable: boolean;
  fixAction?: DefectFixAction;
}

export function inspectItemDefects(item: Zotero.Item): ItemDefect[] {
  const defects: ItemDefect[] = [];
  if (!item || !item.isRegularItem() || item.deleted)
    return defects;

  const itemType = item.itemType;
  const safeGet = (field: string) => {
    try {
      if (typeof Zotero !== "undefined" && Zotero.ItemFields && typeof isFieldValidForItemType === "function") {
        if (!isFieldValidForItemType(field as any, itemType))
          return "";
      }
      return String(item.getField(field) || "").trim();
    }
    catch {
      return "";
    }
  };

  const title = safeGet("title");
  const primaryDOI = safeGet("DOI");
  const extraRaw = safeGet("extra");
  const extraDOI = String((typeof ztoolkit !== "undefined" && ztoolkit.ExtraField ? ztoolkit.ExtraField.getExtraField(item, "DOI") : "") || "").trim();
  const rawDOI = primaryDOI || extraDOI;
  const url = safeGet("url");
  const urlDOI = extractDOIFromUrl(url) || "";
  const creators = item.getCreators?.() || [];
  const publication = safeGet("publicationTitle");
  const date = safeGet("date");
  const volume = safeGet("volume");
  const issue = safeGet("issue");
  const pages = safeGet("pages");
  const abstractNote = safeGet("abstractNote");

  // 0. Editorial integrity notices (Retraction / Expression of Concern / Correction)
  if (extraRaw) {
    for (const notice of readEditorialNotices(extraRaw, rawDOI)) {
      if (notice.kind === "retracted") {
        defects.push({
          code: "editorial-retracted",
          level: "error",
          field: "extra",
          message: getString("diag-editorial-retracted"),
          fixable: false,
        });
      }
      else if (notice.kind === "concern") {
        defects.push({
          code: "editorial-concern",
          level: "warning",
          field: "extra",
          message: getString("diag-editorial-concern"),
          fixable: false,
        });
      }
      else {
        defects.push({
          code: "editorial-correction",
          level: "suggestion",
          field: "extra",
          message: getString("diag-editorial-correction"),
          fixable: false,
        });
      }
    }
  }

  // 0b. Unconverted preprint / Unrevived web snapshot
  if (isUnconvertedArxivPreprint(item) || isUnconvertedBiorxivPreprint(item)) {
    defects.push({
      code: "unconverted-preprint",
      level: "warning",
      field: "itemType",
      message: getString("diag-unconverted-preprint"),
      fixable: true,
      fixAction: "preprint",
    });
  }
  else if (isUnrevivedSnapshot(item)) {
    defects.push({
      code: "unrevived-snapshot",
      level: "warning",
      field: "itemType",
      message: getString("diag-unrevived-snapshot"),
      fixable: true,
      fixAction: "update",
    });
  }

  // 1. Missing DOI on scholarly items
  if (["journalArticle", "preprint"].includes(itemType) && !rawDOI) {
    defects.push({
      code: "missing-doi",
      level: "warning",
      field: "DOI",
      message: urlDOI
        ? getString("diag-missing-doi-url", { args: { doi: urlDOI } })
        : getString("diag-missing-doi"),
      fixable: true,
      fixAction: "update",
    });
  }

  // 2. Non-standard DOI format or DOI stranded in Extra
  if (rawDOI && (rawDOI.startsWith("http") || /^doi:/i.test(rawDOI))) {
    defects.push({
      code: "non-standard-doi",
      level: "suggestion",
      field: "DOI",
      message: getString("diag-non-standard-doi"),
      fixable: true,
      fixAction: "format",
    });
  }
  else if (!primaryDOI && extraDOI && isFieldValidForItemType("DOI", itemType)) {
    defects.push({
      code: "doi-in-extra",
      level: "suggestion",
      field: "DOI",
      message: getString("diag-doi-in-extra", { args: { doi: extraDOI } }),
      fixable: true,
      fixAction: "format",
    });
  }

  // 3. Authors: missing or placeholders
  if (!creators.length) {
    defects.push({
      code: "missing-creators",
      level: "error",
      field: "creators",
      message: getString("diag-missing-creators"),
      fixable: true,
      fixAction: "update",
    });
  }
  else if (creators.every(isPlaceholderCreator)) {
    defects.push({
      code: "placeholder-creators",
      level: "error",
      field: "creators",
      message: getString("diag-placeholder-creators"),
      fixable: true,
      fixAction: "update",
    });
  }
  else if (creators.some(c => isPlaceholderCreator(c) || isIncompleteTwoFieldCreator(c))) {
    defects.push({
      code: "incomplete-creators",
      level: "warning",
      field: "creators",
      message: getString("diag-incomplete-creators"),
      fixable: true,
      fixAction: "update",
    });
  }

  // 4. Title anomalies
  if (!title) {
    defects.push({
      code: "missing-title",
      level: "error",
      field: "title",
      message: getString("diag-missing-title"),
      fixable: true,
      fixAction: "update",
    });
  }
  else {
    if (/\.pdf$/i.test(title) && !/\s/.test(title)) {
      defects.push({
        code: "unparsed-pdf-title",
        level: "warning",
        field: "title",
        message: getString("diag-unparsed-pdf-title"),
        fixable: true,
        fixAction: "update",
      });
    }
    const sanitized = sanitizeWebTitle(title);
    if (sanitized !== title) {
      defects.push({
        code: "contaminated-title",
        level: "warning",
        field: "title",
        message: getString("diag-contaminated-title"),
        fixable: true,
        fixAction: "format",
      });
    }
    if (removeTrailingDot(title) !== title) {
      defects.push({
        code: "trailing-dot-title",
        level: "suggestion",
        field: "title",
        message: getString("diag-trailing-dot-title"),
        fixable: true,
        fixAction: "format",
      });
    }
    if (isAllCapsEnglishTitle(title)) {
      defects.push({
        code: "all-caps-title",
        level: "suggestion",
        field: "title",
        message: getString("diag-all-caps-title"),
        fixable: true,
        fixAction: "format",
      });
    }
    if (hasGluedTitleWords(title)) {
      defects.push({
        code: "glued-title",
        level: "warning",
        field: "title",
        message: getString("diag-glued-title"),
        fixable: true,
        fixAction: "update",
      });
    }
  }

  // 5. Missing venue/container fields by item type
  if (itemType === "journalArticle" && !publication) {
    defects.push({
      code: "missing-publication",
      level: "error",
      field: "publicationTitle",
      message: getString("diag-missing-publication"),
      fixable: true,
      fixAction: "update",
    });
  }
  else if (itemType === "conferencePaper" && !safeGet("proceedingsTitle") && !safeGet("conferenceName")) {
    defects.push({
      code: "missing-conference",
      level: "warning",
      field: "proceedingsTitle",
      message: getString("diag-missing-conference"),
      fixable: true,
      fixAction: "update",
    });
  }
  else if (itemType === "bookSection" && !safeGet("bookTitle")) {
    defects.push({
      code: "missing-book-title",
      level: "warning",
      field: "bookTitle",
      message: getString("diag-missing-book-title"),
      fixable: true,
      fixAction: "update",
    });
  }
  else if (itemType === "thesis" && !safeGet("university")) {
    defects.push({
      code: "missing-university",
      level: "warning",
      field: "university",
      message: getString("diag-missing-university"),
      fixable: false,
    });
  }

  // 6. Missing publication date
  if (!date) {
    defects.push({
      code: "missing-date",
      level: "warning",
      field: "date",
      message: getString("diag-missing-date"),
      fixable: true,
      fixAction: "update",
    });
  }

  // 7. Missing Volume / Issue / Pages (issue-less electronic journals with both volume and pages/article-ID are complete)
  if (itemType === "journalArticle" && (!volume || !pages)) {
    const missingParts = [
      !volume && getString("diag-field-volume"),
      !issue && getString("diag-field-issue"),
      !pages && getString("diag-field-pages"),
    ]
      .filter(Boolean)
      .join(" / ");
    defects.push({
      code: "missing-pagination",
      level: "suggestion",
      field: "pages",
      message: getString("diag-missing-pagination", { args: { fields: missingParts } }),
      fixable: true,
      fixAction: "update",
    });
  }

  // 8. Missing Abstract
  if (["journalArticle", "preprint"].includes(itemType) && !abstractNote) {
    defects.push({
      code: "missing-abstract",
      level: "suggestion",
      field: "abstractNote",
      message: getString("diag-missing-abstract"),
      fixable: true,
      fixAction: "update",
    });
  }

  // 9. Present ISSN / ISBN checksum & format checks + URL tracking clutter
  defects.push(...inspectFormatAndIdentifierDefects(safeGet("ISSN"), safeGet("ISBN"), url));

  return defects;
}

export function summarizeItemHealth(item: Zotero.Item): ItemHealthSummary {
  return buildItemHealthSummary(inspectItemDefects(item));
}
