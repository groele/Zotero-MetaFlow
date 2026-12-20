import type { Rule } from "./services/lint/rule-base";
import type { SubsystemId } from "./services/preferences/subsystems";
import { NoItemDuplication } from "./domains/duplicate-management/rules/no-item-duplication";
import { ToolAuditAttachmentHygiene } from "./domains/duplicate-management/rules/tool-audit-attachment-hygiene";
import { ToolCheckReproducibility } from "./domains/editing-tools/rules/tool-check-reproducibility";
import { ToolCreatorsExt } from "./domains/editing-tools/rules/tool-creators-ext";
import { ToolCSLHelper } from "./domains/editing-tools/rules/tool-csl-extra-helper";
import { ToolSetLanguage } from "./domains/editing-tools/rules/tool-set-language";
import { ToolTitleGuillemet } from "./domains/editing-tools/rules/tool-title-guillemet";
import { CorrectAttachmentRoles } from "./domains/item-governance/rules/correct-attachment-roles";
import { ToolCheckSubmissionCompliance } from "./domains/item-governance/rules/tool-check-submission-compliance";
import { ToolCleanExtra } from "./domains/item-governance/rules/tool-clean-extra";
import { ToolConvertItemType } from "./domains/item-governance/rules/tool-convert-item-type";
import { ToolClearAllExtra, ToolCreatorsStyle, ToolCreatorsSwap, ToolPublicationReplace, ToolTitleReplace } from "./domains/item-governance/rules/tool-library-maintenance";
import { ToolNormalizeEntities } from "./domains/item-governance/rules/tool-normalize-entities";
import { ToolNormalizeTags } from "./domains/item-governance/rules/tool-normalize-tags";
import { ToolQueryESI } from "./domains/journal-insights/rules/tool-query-esi";
import { ToolQueryNatureIndex } from "./domains/journal-insights/rules/tool-query-nature-index";
import { CorrectDOILong } from "./domains/metadata-enrichment/rules/correct-doi-long";
import { RequireDOI } from "./domains/metadata-enrichment/rules/require-doi";
import { RequireUrlLastModifiedDate } from "./domains/metadata-enrichment/rules/require-url-last-modified";
import { ToolAuditIntegrityRisks } from "./domains/metadata-enrichment/rules/tool-audit-integrity-risks";
import { ToolDisambiguateCreators } from "./domains/metadata-enrichment/rules/tool-disambiguate-creators";
import { ToolDownloadSupplementary } from "./domains/metadata-enrichment/rules/tool-download-supplementary";
import { ToolEnrichOAGrants } from "./domains/metadata-enrichment/rules/tool-enrich-oa-grants";
import { ToolGetShortDOI } from "./domains/metadata-enrichment/rules/tool-get-short-doi";
import { ToolReplacePublishedPdf } from "./domains/metadata-enrichment/rules/tool-replace-published-pdf";
import { CorrectAbstractFormat } from "./domains/metadata-normalization/rules/correct-abstract-format";
import { CorrectCreatorsCase } from "./domains/metadata-normalization/rules/correct-creators-case";
import { CorrectCreatorsNameStyle } from "./domains/metadata-normalization/rules/correct-creators-name-style";
import { CorrectCreatorsPinyin } from "./domains/metadata-normalization/rules/correct-creators-pinyin";
import { CorrectDateFormat, CorrectFilingDateFormat, CorrectIssueDateFormat, CorrectPriorityDateFormat } from "./domains/metadata-normalization/rules/correct-date-format";
import { CorrectEditionNumeral, CorrectVolumeNumeral } from "./domains/metadata-normalization/rules/correct-edition-numeral";
import { CorrectExtraOrder } from "./domains/metadata-normalization/rules/correct-extra-order";
import { CorrectIdentifierFormat } from "./domains/metadata-normalization/rules/correct-identifier-format";
import { CorrectPagesConnector } from "./domains/metadata-normalization/rules/correct-pages-connector";
import { CorrectPagesRange } from "./domains/metadata-normalization/rules/correct-pages-range";
import { CorrectPlaceName } from "./domains/metadata-normalization/rules/correct-place-name";
import { CorrectPublicationTitleAlias } from "./domains/metadata-normalization/rules/correct-publication-title-alias";
import { CorrectPublicationTitleCase } from "./domains/metadata-normalization/rules/correct-publication-title-case";
import { CorrectPublisherName } from "./domains/metadata-normalization/rules/correct-publisher-name";
import { CorrectCreatorsPunctuation, CorrectTitlePunctuation } from "./domains/metadata-normalization/rules/correct-punctuation";
import { CorrectThesisType } from "./domains/metadata-normalization/rules/correct-thesis-type";
import { CorrectTitleChemicalFormula } from "./domains/metadata-normalization/rules/correct-title-chemical-formula";
import { CorrectBookTitleSentenceCase, CorrectProceedingsTitleSentenceCase, CorrectShortTitleSentenceCase, CorrectTitleSentenceCase } from "./domains/metadata-normalization/rules/correct-title-sentence-case";
import { CorrectTitleWebArtifacts } from "./domains/metadata-normalization/rules/correct-title-web-artifacts";
import { CorrectUniversityPunctuation } from "./domains/metadata-normalization/rules/correct-university-punctuation";
import { CorrectUrlClean } from "./domains/metadata-normalization/rules/correct-url-clean";
import { NoArticleWebPage } from "./domains/metadata-normalization/rules/no-article-webpage";
import { NoDOIPrefix } from "./domains/metadata-normalization/rules/no-doi-prefix";
import { NoIssueExtraZeros, NoPagesExtraZeros, NoVolumeExtraZeros } from "./domains/metadata-normalization/rules/no-extra-zeros";
import { NoFieldMisuse } from "./domains/metadata-normalization/rules/no-field-misuse";
import { NoJournalPreprint } from "./domains/metadata-normalization/rules/no-journal-preprint";
import { NoTitleTrailingDot } from "./domains/metadata-normalization/rules/no-title-trailing-dot";
import { NoValueNullish } from "./domains/metadata-normalization/rules/no-value-nullish";
import { RequireCreators } from "./domains/metadata-normalization/rules/require-creators";
import { RequireLanguage } from "./domains/metadata-normalization/rules/require-language";
import { RequireShortTitle } from "./domains/metadata-normalization/rules/require-short-title";
import { RequireTitle } from "./domains/metadata-normalization/rules/require-title";
import { RequireUniversityPlace } from "./domains/metadata-normalization/rules/require-university-place";
import { ToolExtractPublicationTimeline } from "./domains/publication-timeline/rules/tool-extract-publication-timeline";
import { registerRuleCatalog, Rules } from "./services/lint/rule-registry";
import { ToolUpdateEasyScholar } from "./services/metadata/easyscholar-rule";
import { CorrectConferenceAbbr, RequireJournalAbbr } from "./services/metadata/journal-abbr-rule";
import { ToolReviewDuplicates, ToolReviewMetadata, ToolReviewPreprint } from "./services/metadata/review-rules";
import { ToolUpdateMetadata } from "./services/metadata/tool-update-metadata";
import { registerRuleSubsystems } from "./services/preferences/subsystems";

const register: Rule<any>[] = [
  // Item rules first
  NoItemDuplication,
  NoArticleWebPage,
  NoJournalPreprint,
  NoValueNullish,
  NoFieldMisuse,
  CorrectAttachmentRoles,

  // Language
  RequireLanguage,

  // Title
  CorrectTitleWebArtifacts,
  NoTitleTrailingDot,
  CorrectTitlePunctuation,
  RequireTitle,
  CorrectTitleSentenceCase,
  CorrectTitleChemicalFormula,
  RequireShortTitle,
  CorrectShortTitleSentenceCase,

  // Creators
  RequireCreators,
  CorrectCreatorsPunctuation,
  CorrectCreatorsCase,
  CorrectCreatorsPinyin,
  CorrectCreatorsNameStyle,

  // Other general fields
  CorrectAbstractFormat,
  CorrectDateFormat,
  CorrectExtraOrder,
  CorrectPlaceName,
  CorrectPublisherName,
  CorrectUrlClean,
  RequireUrlLastModifiedDate,

  // Identifiers
  RequireDOI,
  NoDOIPrefix,
  CorrectDOILong,
  CorrectIdentifierFormat,

  // Article specific fields
  CorrectPublicationTitleAlias,
  CorrectPublicationTitleCase,
  RequireJournalAbbr,
  CorrectPagesConnector,
  CorrectPagesRange,
  NoIssueExtraZeros,
  NoPagesExtraZeros,
  NoVolumeExtraZeros,

  // Conference specific fields
  CorrectConferenceAbbr,
  CorrectProceedingsTitleSentenceCase,

  // Thesis specific fields
  CorrectThesisType,
  CorrectUniversityPunctuation,
  RequireUniversityPlace,

  // Book
  CorrectEditionNumeral,
  CorrectVolumeNumeral,
  CorrectBookTitleSentenceCase,

  // Patent
  CorrectFilingDateFormat,
  CorrectIssueDateFormat,
  CorrectPriorityDateFormat,

  // Tools
  ToolQueryESI,
  ToolTitleGuillemet,
  ToolCreatorsExt,
  ToolSetLanguage,
  ToolUpdateMetadata,
  ToolReviewMetadata,
  ToolReviewPreprint,
  ToolReviewDuplicates,
  ToolDisambiguateCreators,
  ToolGetShortDOI,
  ToolQueryNatureIndex,
  ToolUpdateEasyScholar,
  ToolCSLHelper,
  ToolCleanExtra,
  ToolCreatorsStyle,
  ToolCreatorsSwap,
  ToolTitleReplace,
  ToolPublicationReplace,
  ToolClearAllExtra,
  ToolNormalizeEntities,
  ToolConvertItemType,
  ToolCheckReproducibility,
  ToolCheckSubmissionCompliance,
  ToolNormalizeTags,
  ToolAuditIntegrityRisks,
  ToolEnrichOAGrants,
  ToolAuditAttachmentHygiene,
  ToolReplacePublishedPdf,
  ToolDownloadSupplementary,
  ToolExtractPublicationTimeline,
];

export const SUBSYSTEM_RULE_GROUPS: Record<SubsystemId, readonly Rule<any>[]> = {
  normalization: [
    NoArticleWebPage,
    NoJournalPreprint,
    NoValueNullish,
    NoFieldMisuse,
    CorrectAttachmentRoles,
    RequireLanguage,
    CorrectTitleWebArtifacts,
    NoTitleTrailingDot,
    CorrectTitlePunctuation,
    RequireTitle,
    CorrectTitleSentenceCase,
    CorrectTitleChemicalFormula,
    RequireShortTitle,
    CorrectShortTitleSentenceCase,
    CorrectAbstractFormat,
    CorrectDateFormat,
    CorrectExtraOrder,
    CorrectPlaceName,
    CorrectPublisherName,
    CorrectUrlClean,
    NoDOIPrefix,
    CorrectIdentifierFormat,
    CorrectPublicationTitleAlias,
    CorrectPublicationTitleCase,
    CorrectPagesConnector,
    CorrectPagesRange,
    NoIssueExtraZeros,
    NoPagesExtraZeros,
    NoVolumeExtraZeros,
    CorrectConferenceAbbr,
    CorrectProceedingsTitleSentenceCase,
    CorrectThesisType,
    CorrectUniversityPunctuation,
    RequireUniversityPlace,
    CorrectEditionNumeral,
    CorrectVolumeNumeral,
    CorrectBookTitleSentenceCase,
    CorrectFilingDateFormat,
    CorrectIssueDateFormat,
    CorrectPriorityDateFormat,
  ],
  enrichment: [
    RequireUrlLastModifiedDate,
    RequireDOI,
    CorrectDOILong,
    ToolUpdateMetadata,
    ToolReviewMetadata,
    ToolReviewPreprint,
    ToolAuditIntegrityRisks,
    ToolEnrichOAGrants,
    ToolReplacePublishedPdf,
    ToolDownloadSupplementary,
    ToolGetShortDOI,
  ],
  journals: [
    RequireJournalAbbr,
    ToolQueryESI,
    ToolQueryNatureIndex,
    ToolUpdateEasyScholar,
  ],
  duplicates: [
    NoItemDuplication,
    ToolReviewDuplicates,
    ToolAuditAttachmentHygiene,
  ],
  timeline: [
    ToolExtractPublicationTimeline,
  ],
  authors: [
    RequireCreators,
    CorrectCreatorsPunctuation,
    CorrectCreatorsCase,
    CorrectCreatorsPinyin,
    CorrectCreatorsNameStyle,
    ToolDisambiguateCreators,
    ToolCreatorsExt,
    ToolCreatorsStyle,
    ToolCreatorsSwap,
  ],
  tools: [
    ToolTitleGuillemet,
    ToolSetLanguage,
    ToolCSLHelper,
    ToolCleanExtra,
    ToolTitleReplace,
    ToolPublicationReplace,
    ToolClearAllExtra,
    ToolNormalizeEntities,
    ToolConvertItemType,
    ToolCheckReproducibility,
    ToolCheckSubmissionCompliance,
    ToolNormalizeTags,
  ],
};

registerRuleCatalog(register);
registerRuleSubsystems(
  (Object.entries(SUBSYSTEM_RULE_GROUPS) as [SubsystemId, readonly Rule<any>[]][])
    .flatMap(([subsystem, rules]) => rules.map(rule => [rule.id, subsystem] as const)),
);

export { Rules };
