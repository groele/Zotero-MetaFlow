## no-item-duplication
rule-no-item-duplication =
  .label = No duplicate items added
rule-no-item-duplication-report-message = This item is a duplicate of an existing one.
rule-no-item-duplication-report-action = Go to merge
rule-no-item-duplication-search-failed = Unable to check duplicates in this library: { $error }


## no-article-webpage
rule-no-article-webpage =
  .label = No WebPage items linked to academic publishers
rule-no-article-webpage-report-message = The URL contains a major publisher domain, please confirm item type!


## no-journal-preprint
rule-no-journal-preprint =
  .label = No preprints typed as journal articles
rule-no-journal-preprint-report-message = This item has a preprint identifier but is typed as a journal article. Check its type and metadata.
rule-no-journal-preprint-report-action = Try updating metadata


## no-value-nullish
rule-no-value-nullish =
  .label = No nullish field values


## no-field-misuse
rule-no-field-misuse =
  .label = Clean up misused standard fields


## correct-attachment-roles
rule-correct-attachment-roles =
  .label = Attachment audit and organization · Apply naming rules in batches
rule-correct-attachment-roles-menu-item =
  .label = Decouple Manuscript & SI Roles
rule-correct-attachment-roles-option-rename-pdf =
  .label = Automatically rename PDF files by main and supplementary roles
rule-correct-attachment-roles-option-sync-title =
  .label = Sync attachment item titles (marked with [Main] and [Supplement])
rule-correct-attachment-roles-option-template = PDF safe rename template:
rule-correct-attachment-roles-option-template-description = Available placeholders: { "{" }author{ "}" }, { "{" }year{ "}" }, { "{" }title{ "}" }, { "{" }role{ "}" } (Main / Supplement). Default: { "{" }author{ "}" }_{ "{" }year{ "}" }_{ "{" }title{ "}" }_{ "{" }role{ "}" }.
rule-correct-attachment-roles-description =
  Automatically identify multiple attachments, classifying them into Manuscript and Supplementary Information (SI) with safe renaming and title synchronization. Note: PDF file renames are immediate filesystem changes and cannot be undone with batch rollback.
rule-correct-attachment-roles-report-message =
  Decoupled attachment roles: { $summary }
rule-correct-attachment-roles-report-renamed =
  Decoupled attachment roles: { $summary } (Attachment file renames cannot be undone with batch rollback)
rule-correct-attachment-roles-report-action =
  View attachments

## tool-complete-issn
rule-tool-complete-issn =
  .label = Complete missing ISSN


## require-language
rule-require-language =
  .label = Language should be ISO 639-1 code
rule-require-language-menu-item =
  .label = Auto detect item language
rule-require-language-menu-field =
  .label = Auto detect (Zotero MetaFlow)

rule-require-language-option-only =
  .label = Limit recognized languages to improve accuracy
rule-require-language-option-only-cmn =
  .label = Chinese (zh)
rule-require-language-option-only-eng =
  .label = English (en)
rule-require-language-option-only-other = and
rule-require-language-option-only-other-desc = Enter a comma-separated list of additional ISO 639-1 codes.
rule-require-language-option-only-other-doc = ISO 639-1 codes
  .href = https://github.com/groele/Zotero-MetaFlow/blob/main/docs/features.md#require-language-require-language
rule-require-language-option-verify-before =
  .label = Skip processing if the language field is already a valid ISO 639-1 code


## require-short-title
rule-require-short-title =
  .label = Require short title


## correct-title-sentence-case
rule-correct-title-sentence-case =
  .label = Title should be sentence case
rule-correct-title-sentence-case-menu-item =
  .label = Convert title to sentence case
rule-correct-title-sentence-case-menu-field =
  .label = Sentence case (Zotero MetaFlow)

rule-correct-title-sentence-option-custom-term = Custom term:
  .label = Custom terms
  .placeholder = Path of custom terms file
rule-correct-title-sentence-option-custom-term-button =
  .label = Choose
rule-correct-title-sentence-option-custom-term-desc = Custom terms file should be CSV: first column search term, second column replacement, no headers. Regex supported. Separator must be comma or semicolon (no tabs).
rule-correct-title-sentence-option-disabled-languages = Disable automatic title conversion for item languages:
  .label = Disable automatic title conversion for item languages
  .placeholder = zh,ja,ko
rule-correct-title-sentence-option-disabled-languages-doc = ISO 639-1 alpha2 codes
rule-correct-title-sentence-option-disabled-languages-desc = Enter a comma-separated list of ISO 639-1 alpha2 language codes.


## correct-title-punctuation
rule-correct-title-punctuation =
  .label = Punctuation in title shoule be normalized
rule-correct-title-punctuation-menu-field =
  .label = Normalize punctuation (Zotero MetaFlow)
rule-correct-title-punctuation-quotes =
  .label = Convert quotes to curly


## correct-creators-punctuation
rule-correct-creators-punctuation =
  .label = Punctuation in creators shoule be normalized
rule-correct-creators-punctuation-menu-field =
  .label = Normalize punctuation hyphens (Zotero MetaFlow)


## creator-name-style (metadata source & display preference)
rule-correct-creators-name-style =
  .label = Normalize creator name style during local check & repair
metadata-creators-protect-full-names =
  .label = Protect existing full names from being overwritten by initials-only sources
metadata-creators-allow-initials-fallback =
  .label = Fall back to initials for authorless items when no source provides full names
creator-name-style = Creator name style
creator-name-style-full =
  .label = Use full given names (e.g. John Doe)
creator-name-style-initials =
  .label = Use initials (e.g. J. Doe)


## correct-shortTitle-sentence-case
rule-correct-shortTitle-sentence-case =
  .label = ShortTitle should be sentence case
rule-correct-shortTitle-sentence-case-description = Shares config with '{ rule-correct-title-sentence-case.label }'


## no-title-trailing-dot
rule-no-title-trailing-dot =
  .label = No title ending with dot


## correct-title-chemical-formula
rule-correct-title-chemical-formula =
  .label = Automatically format chemical formulas in titles
rule-correct-title-chemical-formula-menu-item =
  .label = Format chemical formula subscripts and superscripts
rule-correct-title-chemical-formula-menu-field =
  .label = Chemical formula subscripts and superscripts (Zotero MetaFlow)


## require-creators
rule-require-creators =
  .label = Creators should be non-empty


## correct-creators-case
rule-correct-creators-case =
  .label = Creators should be capitalized
rule-correct-creators-case-menu-item =
  .label = Fix case of creators


## correct-creators-pinyin
rule-correct-creators-pinyin =
  .label = Chinese creators' Pinyin should be splitted (i.e. Zhang Sanfeng → Zhang San Feng)
rule-correct-creators-pinyin-menu-item =
  .label = Split creator Pinyin


## correct-date-format
rule-correct-date-format =
  .label = Date should be ISO YYYY-MM-DD format
rule-correct-date-format-menu-item =
  .label = Normalize date format to ISO
rule-correct-date-format-menu-field =
  .label = ISO format (Zotero MetaFlow)


rule-correct-filing-date-format =
  .label = Filing Date should be ISO YYYY-MM-DD format
rule-correct-issue-date-format =
  .label = Issue Date should be ISO YYYY-MM-DD format
rule-correct-priority-date-format =
  .label = Priority Date should be ISO YYYY-MM-DD format


## correct-extra-order
rule-correct-extra-order =
  .label = Extra fields should be in order
rule-correct-extra-order-menu-item =
  .label = Fix order of extra fields
rule-correct-extra-order-menu-field =
  .label = Fix order (Zotero MetaFlow)


## correct-publication-title-alias
rule-correct-publication-title-alias =
  .label = Publication title should be official name
rule-correct-publication-title-alias-menu-item =
  .label = Fix alias of publicationTitle
rule-correct-publication-title-alias-menu-field =
  .label = Fix alias (Zotero MetaFlow)


## correct-publication-title-case
rule-correct-publication-title-case =
  .label = Publication title should be Title Case
rule-correct-publication-title-case-menu-item =
  .label = Fix capitalization of publicationTitle
rule-correct-publication-title-case-menu-field =
  .label = Fix capitalization (Zotero MetaFlow)


## require-journal-abbr
rule-require-journal-abbr =
  .label = Journal abbreviations should be non-empty and ISO 4 format
rule-require-journal-abbr-menu-item =
  .label = Look up journal abbreviations
rule-require-journal-abbr-menu-field =
  .label = Lookup (Zotero MetaFlow)

rule-require-journal-abbr-option-infer =
  .label = Auto infer abbreviation via ISO 4 if missing
rule-require-journal-abbr-option-with-dots =
  .label = Keep periods in journal abbreviations
rule-require-journal-abbr-option-usefull = Use full name if abbreviation unavailable:
rule-require-journal-abbr-option-usefull-en =
  .label = English journal
rule-require-journal-abbr-option-usefull-zh =
  .label = Chinese journal
rule-require-journal-abbr-option-custom-data-label = Custom abbreviations file:
rule-require-journal-abbr-option-choose-custom-abbr-data-button =
  .label = Choose
rule-require-journal-abbr-option-choose-custom-abbr-data-input =
  .placeholder = Path of custom abbreviation file
rule-require-journal-abbr-option-custom-data-desc =
  A full journal abbreviation database is built in; no import is needed. This optional file provides custom overrides. Use a JSON mapping or two-column CSV, not a provenance audit file.
  JSON: `"publicationTitle": "abbreviation"`.
  CSV: first col = full title, second col = abbreviation. Separator must be comma or semicolon (no tabs).


## tool-query-esi
rule-tool-query-esi =
  .label = Check ESI journal disciplines (no field writes)
rule-tool-query-esi-menu-item =
  .label = Get Journal ESI Category
tool-query-nature-index =
    .label = Identify Nature Index journals
tool-query-nature-index-menu-item =
    .label = Identify Nature Index journals
tool-query-nature-index-description = Show journal membership in the independent section and list column. No tags or Archive Location values are written; membership does not prove article inclusion.

rule-tool-query-esi-option-format = List column display format:
rule-tool-query-esi-option-format-desc = Supported variables: { "{" }subject{ "}" } (Chinese name, e.g. "物理学"), { "{" }category{ "}" } (Uppercase English, e.g. "PHYSICS"), { "{" }en{ "}" } (English title case, e.g. "Physics"). Default: { "{" }subject{ "}" }ESI.
rule-tool-query-esi-option-custom-data-label = Custom dataset file:
rule-tool-query-esi-option-choose-custom-data-button =
  .label = Browse
rule-tool-query-esi-option-choose-custom-data-input =
  .placeholder = Path of custom ESI dataset
rule-tool-query-esi-option-custom-data-desc = Supports JSON and CSV. Built-in data uses Clarivate's 2026 Release 6 master list: 12,245 normalized journals across all 22 ESI fields. A custom file replaces the built-in list.


## require-doi
rule-require-doi =
  .label = DOI should be non-empty
rule-require-doi-menu-item =
  .label = Retrieve DOI by title
rule-require-doi-menu-field =
  .label = Retrieve DOI (Zotero MetaFlow)


## no-doi-prefix
rule-no-doi-prefix =
  .label = No URL prefix for DOI
rule-no-doi-prefix-menu-item =
  .label = Remove DOI prefix
rule-no-doi-prefix-menu-field =
  .label = Remove URL prefix (Zotero MetaFlow)


## correct-doi-long
rule-correct-doi-long =
  .label = Correct DOI to long format


## correct-pages-connector
rule-correct-pages-connector =
  .label = Pages connector should be `-` or `,`


## correct-pages-range
rule-correct-pages-range =
  .label = Review page range inferred from PDF


## no-issue-extra-zeros
rule-no-issue-extra-zeros =
  .label = No issue numbers starting with 0


## no-pages-extra-zeros
rule-no-pages-extra-zeros =
  .label = No page numbers starting with 0


## no-volume-extra-zeros
rule-no-volume-extra-zeros =
  .label = No volume numbers starting with 0


## correct-conference-abbr
rule-correct-conference-abbr =
  .label = Conference abbreviation should be in extra.shortConferenceName
rule-correct-conference-abbr-menu-item =
  .label = Look up conference abbreviations
rule-correct-conference-abbr-description = Shares config with '{ rule-require-journal-abbr.label }'


## correct-thesis-type
rule-correct-thesis-type =
  .label = Thesis type should include the word "thesis/dissertation"


## correct-university-punctuation
rule-correct-university-punctuation =
  .label = Brackets in university names should match language style


## require-university-place
rule-require-university-place =
  .label = University place should not be empty
rule-require-university-place-menu-item =
  .label = Fill university place
rule-require-university-place-menu-field =
  .label = Lookup (Zotero MetaFlow)


## correct-edition-numeral
rule-correct-edition-numeral =
  .label =  Edition should be numeral


## correct-volume-numeral
rule-correct-volume-numeral =
  .label =  Volume should be numeral


## correct-bookTitle-sentence-case
rule-correct-bookTitle-sentence-case =
  .label = Book title should be sentence case


## correct-proceedingsTitle-sentence-case
rule-correct-proceedingsTitle-sentence-case =
  .label = Proceedings title should be sentence case


## tool-title-guillemet
rule-tool-title-guillemet =
  .label = Convert 〈〉 and 《》 in title
rule-tool-title-guillemet-menu-item =
  .label = { rule-tool-title-guillemet.label  }


## tool-creators-ext
rule-tool-creators-ext =
  .label = Apply creators extended
rule-tool-creators-ext-menu-item =
  .label = { rule-tool-creators-ext.label  }


## tool-set-language
rule-tool-set-language =
  .label = Manually set item language
rule-tool-set-language-menu-item =
  .label = { rule-tool-set-language.label }


## tool-update-metadata
rule-tool-update-metadata =
  .label = Retrieve item metadata via identifier
rule-tool-update-metadata-menu-item =
  .label = Zotero MetaFlow: Update Metadata
rule-tool-update-metadata-option-semanticScholarToken = Semantic Scholar API Key:
  .label = Semantic Scholar Token
  .placeholder = Semantic Scholar Token
rule-tool-update-metadata-option-semanticScholarToken-desc =
  When updating field data, the plugin queries its bibliographic data from Semantic Scholar.
  The API key is stored in Zotero preferences and displayed as a password. Request a key to use Semantic Scholar's authenticated quota.
rule-tool-update-metadata-option-semanticScholarToken-link = Request API key

rule-tool-update-metadata-option-slient =
  .label = Use default settings without confirmation each time
rule-tool-update-metadata-dialog-title = Update Item Metadata
rule-tool-update-metadata-dialog-mode = Update Mode
rule-tool-update-metadata-dialog-mode-all =
  .label = All Fields
rule-tool-update-metadata-dialog-mode-blank =
  .label = Blank Fields Only
rule-tool-update-metadata-dialog-allow-type-changed =
  .label = Allow Change Item Type
rule-tool-update-metadata-dialog-notes = Notes
rule-tool-update-metadata-dialog-note-rate-limit = Some APIs have rate limits; please avoid bulk processing.
rule-tool-update-metadata-dialog-note-type-change = Ordinary bibliographic updates preserve the item type. Published-version lookup preserves the preprint and links its publication.


## tool-get-short-doi
rule-tool-get-short-doi-menu-item =
  .label = Retrieve short DOI


## tool-csl-helper
rule-tool-csl-helper =
  .label = CSL-M Field Helper
rule-tool-csl-helper-menu-item =
  .label = { rule-tool-csl-helper.label }
rule-tool-csl-helper-menu-field =
  .label = { rule-tool-csl-helper.label } (Zotero MetaFlow)


## tool-clean-extra
rule-tool-clean-extra =
  .label = Clean extra fields
rule-tool-clean-extra-menu-item =
  .label = { rule-tool-clean-extra.label }
rule-tool-clean-extra-empty = No extra fields found.
rule-tool-clean-extra-select = Select fields to clean

rule-correct-title-chemical-formula-option-normalize-spaces =
  .label = Remove extra spaces inside formulas and around heterostructure separators
rule-correct-title-chemical-formula-description = Enable to include formulas in standard metadata checks and automatic processing of new items. Disabled by default; run separately from the context menu or Ctrl+Alt+S (Cmd+Option+S on macOS). Handles MoS2, Fe(NO3)3 and Fe3+ while preserving existing scripts and nocase markup. Ambiguous abbreviations such as C4 or P3 need review. Menu visibility does not enable the automatic rule.
rule-no-article-webpage-report-action = Try updating metadata
rule-require-journal-abbr-custom-data-error = Custom abbreviations are unavailable; using built-in data: { $error }
rule-tool-update-metadata-no-identifiers = No usable identifier or URL was found.
rule-tool-update-metadata-no-data = No usable metadata was found. { $errors }
rule-tool-update-metadata-service-warning = Metadata updated via { $service }; some services failed: { $errors }
rule-tool-update-metadata-invalid-date = Invalid access date from the service; the original value was preserved.
rule-tool-update-metadata-invalid-creators = Invalid creator types from the service; the original creator list was preserved.
rule-tool-update-metadata-type-change-loss = Changing the item type would remove existing fields or change creator roles. The original type was preserved in blank-only mode; compatible empty fields were updated.
rule-tool-query-esi-custom-data-error = Custom ESI data are unavailable; using built-in data: { $error }
rule-tool-update-easyscholar = Look up and save journal rankings
rule-tool-update-easyscholar-description = Query EasyScholar rankings and save them to MetaFlow's local index, or also write them to Extra when enabled in settings. Run manually or explicitly enable lookups for added items. Supplemental sources have separate switches.
rule-tool-update-easyscholar-menu-item = Look up EasyScholar journal information
rule-tool-update-easyscholar-no-title = The item has no journal or conference title to look up.
rule-tool-update-easyscholar-unconfigured = Enter an EasyScholar API key in MetaFlow settings first.
rule-tool-update-easyscholar-not-found = EasyScholar returned no ranking data for “{ $title }”.
rule-tool-update-easyscholar-no-fields = EasyScholar returned a record for “{ $title }” but no ranking fields that can be written.
rule-tool-update-easyscholar-unchanged = The selected EasyScholar fields for “{ $title }” already match the current Extra content.
rule-tool-update-easyscholar-failed = EasyScholar lookup failed: { $error }
rule-tool-update-easyscholar-session-only = Journal index persistence is unavailable. New index values are available for this session only. Check the log and retry after restarting Zotero.
rule-tool-update-easyscholar-updated = Retrieved and saved { $count } journal fields for “{ $title }”.
rule-tool-update-easyscholar-cleared = Removed outdated index markers for “{ $title }” based on the latest EasyScholar response.
rule-no-field-misuse-review = Review { $field }: “{ $value }” may be metadata from another tool. The original value was preserved.
rule-no-value-nullish-review = Review { $field }: “{ $value }” may be a placeholder or legitimate text. The original value was preserved.
rule-tool-update-metadata-identity-conflict = Skipped the result from { $service }: its identity conflicts with this item or could not be verified.
rule-tool-update-metadata-incomplete = Core metadata is still missing; please review: { $fields }.
rule-tool-update-metadata-edited = { $field } changed while waiting for the service. Its current value was preserved.
rule-tool-update-metadata-type-fields-preserved = The original item type was preserved to avoid losing these fields: { $fields }.
rule-tool-update-metadata-type-roles-preserved = The original item type was preserved to keep the existing creator roles.
rule-tool-update-metadata-field-source = Updated { $field }. Source: { $source }.
rule-require-creators-missing = No creators are recorded. Please check the source.
rule-doi-unresolvable = This DOI could not be resolved.
rule-doi-missing = This item has no DOI.
rule-doi-invalid = This DOI is invalid.
rule-short-doi-failed = ShortDOI request failed: { $status }.
rule-short-doi-empty = No ShortDOI was returned.
tool-guillemet-choice = Conversion direction
tool-guillemet-double = Single 〈〉 to double { "\u300A\u300B" }
tool-guillemet-single = Double { "\u300A\u300B" } to single 〈〉
tool-guillemet-title = Convert title brackets
tool-creators-mark = Marker
tool-creators-country = Country
tool-creators-country-hint = Use existing creator information from Extra when empty
tool-creators-title = Creator annotations
tool-language-choice = Select a language
tool-language-input = Or enter a language
tool-language-title = Set item language
tool-single-item-only = Select one item to use this tool.
rule-rollback-failed = A failed rule could not be restored. Processing and saving this item were stopped; its stored state was reloaded when available.

## Library maintenance tools
rule-tool-creators-style = Annotate authors with bold or stars, or remove annotations
rule-tool-creators-style-menu-item = Annotate authors with bold or stars, or remove annotations
    .label = Annotate authors with bold or stars, or remove annotations
rule-tool-creators-swap = Swap creator first and last names
rule-tool-creators-swap-menu-item = Swap creator first and last names
    .label = Swap creator first and last names
rule-tool-title-replace = Find and replace text in item titles
rule-tool-title-replace-menu-item = Find and replace text in item titles
    .label = Find and replace text in item titles
rule-tool-publication-replace = Find and replace publication titles
rule-tool-publication-replace-menu-item = Find and replace publication titles
    .label = Find and replace publication titles
rule-tool-clear-all-extra = Clear all Extra content of selected items
rule-tool-clear-all-extra-menu-item = Clear all Extra content of selected items
    .label = Clear all Extra content of selected items
maintenance-author-action = Operation
maintenance-author-name = Author name (leave blank for all creators)
maintenance-author-bold = Add bold
maintenance-author-star = Add a star
maintenance-author-both = Add bold and a star
maintenance-author-removeBold = Remove bold
maintenance-author-removeStar = Remove stars
maintenance-author-removeAll = Remove bold and stars
maintenance-find = Find text (literal match)
maintenance-replacement = Replace with (may be empty)
maintenance-replace-all = Replace every occurrence in each field
maintenance-find-required = Find text must not be empty. No items were changed.
maintenance-clear-extra-confirm = Clear all Extra content in { $count } selected items, including manual notes and other plugins' fields?
metadata-auto-update-on-added = Fill missing article metadata when items are added
    .label = Fill missing article metadata when items are added
metadata-auto-update-description = Off by default. Requires automatic checking of added items. Fills blanks using identifiers; title searches require an existing year or author for corroboration. Respects the author switch, does not scan PDFs, and preserves item types.

rule-tool-update-easyscholar-supplemental-failed = Some supplemental sources failed: { $error }

rule-tool-update-easyscholar-disabled = No journal output fields are enabled; lookup skipped.
rule-tool-update-easyscholar-source-deadline = EasyScholar lookup failed or exceeded its source deadline.
rule-tool-update-easyscholar-summary = “{ $title }”: { $returned } returned, { $selected } selected; Extra keys added: { $added }, changed: { $updated }, removed: { $removed }.

rule-tool-update-easyscholar-no-selected-results = The response contains no usable values for the selected fields. Existing information was preserved.

abbr-match-ambiguous = The title matches conflicting abbreviations. Automatic replacement was skipped; use an exact title or custom mapping.
abbr-result = Journal abbreviation: { $value }; source: { $source }.
abbr-source-custom = Custom mapping
abbr-source-builtin = JabRef built-in mapping
abbr-source-iso4 = Offline ISO 4 inference
abbr-source-full = Full-title fallback
rule-fields-edited = Skipped a delayed result because these fields changed while waiting: { $fields }. Current values were preserved.

rule-correct-pages-range-review = The PDF has { $total } pages; the candidate range is { $range }. Check the published pagination for covers or supplements and enter it manually. No change was made.
rule-tool-review-metadata = Verify and Enrich References
rule-tool-review-metadata-description = Verify DOI, ISBN or arXiv records, discover identifiers in indexed PDFs, and adopt reviewed fields.
rule-tool-review-metadata-menu-item = Verify and Enrich References…
rule-tool-review-preprint = arXiv Preprint to Published
rule-tool-review-preprint-description = Look up official published records via arXiv-linked DOIs, converting preprints to formal publications in place or creating linked versions.
rule-tool-review-preprint-menu-item = arXiv Preprint to Published (Check Official Version)…
preprint-card-description = This item is an arXiv preprint. MetaFlow can locate the official publication DOI and convert it to a journal/conference paper in place while preserving existing notes and annotations.
preprint-converted-badge = Converted from arXiv
snapshot-card-badge = Webpage Snapshot
snapshot-card-description = This item is a webpage snapshot clipping. MetaFlow can sniff academic identifiers (DOI / arXiv ID / PMID) from the local HTML snapshot or original page, upgrading it to a formal scholarly paper with complete metadata.
snapshot-card-button = Sniff & Revive into Scholarly Paper…
snapshot-revived-badge = Revived from Snapshot
rule-tool-review-duplicates = Duplicate Decisions
rule-tool-review-duplicates-description = Compare potential duplicates within the same library, choose retained fields, and merge or relate them.
rule-tool-review-duplicates-menu-item = Compare and Resolve Duplicates…
review-source-item = Item fields
review-source-pdf = PDF full-text cache
review-source-snapshot-url = Snapshot URL identifier
review-source-snapshot-html = Snapshot HTML metadata
review-source-snapshot-live = Live page academic fingerprint
review-source-translator = Zotero identifier translator
review-snapshot-revived = Revived snapshot ({ $from }) and upgraded to scholarly item ({ $to })
review-arxiv-mismatch = The returned arXiv record or version does not match the request. No changes were accepted.
review-no-data = No valid metadata with a title was returned. This does not prove that the reference does not exist.
review-doi-unresolved = Could not resolve the ShortDOI to a full DOI. Retry later or verify it manually.
review-preprint-unpublished = arXiv returned version { $version } without a published DOI. The item was not modified.
review-field-itemType = Item type
review-field-creators = Authors and creators
review-identifier = Select an Identifier to Verify
review-skip = Skip
review-inspect = Query and Compare
review-cancel = Cancel
review-blocked = Returned identifiers or item types do not match. Adoption is blocked. Verify the identifier and query again.
review-conflict = Differences in: { $fields }. I verified the source, confirm this is the same work, and accept the selected changes.
review-action = Action:
review-update = Update selected fields of the current item
review-create-related = Create or relate a published record
review-adopt = Adopt
review-field = Field
review-before = Current value
review-after = Source suggestion
review-apply = Apply Selected Actions
review-unchanged = No differences in comparable fields.
review-skipped = No changes were made.
review-needs-acknowledgement = Identity differences have not been acknowledged. The item was not modified.
review-version-required = Adopt differences in both the published DOI and item type before updating the version.
review-stale = The item changed, was deleted, or became read-only during review. Save your edits and run the check again.
review-invalid-type = The item type is not valid for this operation. No changes were made.
review-date-preserved = Skipped { $after } from { $source } because it is invalid or less precise. Previous value: “{ $before }”.
review-field-applied = Adopted field: { $field }
review-published-duplicates = Multiple published records already have this DOI. Resolve duplicates before relating the publication.
review-publication-lookup-timeout = The library search for the published version timed out. No link was created. Try again later.
review-item-summary = Attachments { $attachments } · Notes { $notes } · Tags { $tags } · Collections { $collections }
review-duplicate-doi = Evidence: the same DOI within the same library.
review-duplicate-title = Evidence: the same normalized title, year and first creator. This is only a potential duplicate; verify it.
review-duplicate-arxiv = Evidence: the same base arXiv identifier within the same library. Versions may differ.
review-duplicate-pmid = Evidence: the same PubMed identifier (PMID) within the same library.
review-duplicate-pmcid = Evidence: the same PubMed Central identifier (PMCID) within the same library.
review-duplicate-isbn = Evidence: the same book ISBN within the same library.
review-duplicate-preprint-published = Evidence: a preprint and a formally published work share the same normalized title and first creator across adjacent years; relate them rather than merging.
review-merge-note = Merge only duplicate records of the same version. Choose the retained item and field sources. Zotero's native merge handles attachments, annotations, notes, tags, collections and citation redirection. Pairs involving processed items must be checked again.
review-relate-note = Different types, versions or DOIs may indicate related works. Only relating is available here, preserving both records.
review-relate = Relate both records without merging
review-merge = Merge into the retained item
review-master = Retained item:
review-keep-master = Keep the retained item's value
review-no-duplicates = No matching candidates found. Matching uses DOI, arXiv, or title + year + first creator; fuzzy title search is not included.
review-no-arxiv = No arXiv identifier was found. This tool currently handles arXiv-to-publication relationships only.
review-no-identifier = No usable DOI, arXiv ID or valid ISBN was found. Index the PDF or add an identifier and retry.
review-use-command = Use MetaFlow's Compare and Resolve Duplicates command to enable the confirmation and transaction workflow.
review-result-merged = Merged
review-result-related = Related
workflow-missing-doi = DOI is missing. Local checking does not query remote sources; use Update Metadata to verify and enrich it.
review-source-title = Title search (identity verification required)
duplicates-mark-not = Mark as Not Duplicates
review-result-excluded = Marked as not duplicates
review-operation-cancelled = Review stopped. Completed operations are retained.
review-related-applied = Linked to published item { $id }.

rule-correct-abstract-format =
    .label = Normalize abstract formatting
rule-correct-abstract-format-description = Remove excess whitespace, join wrapped lines and repair isolated chemical formula fragments while preserving meaning and paragraphs. Enabled by default; runs when automatic formatting of new items is enabled. Use Check and Fix Metadata for existing items.
rule-correct-abstract-format-menu-field = Normalize abstract formatting

rule-correct-url-clean =
    .label = Strip tracking parameters from URLs
rule-correct-url-clean-description = Remove utm_*, fbclid, gclid, and other tracking query parameters plus trailing empty ? or # markers while preserving scholarly IDs and anchors.
rule-correct-title-web-artifacts =
    .label = Clean web portal suffixes and badges from titles
rule-correct-title-web-artifacts-description = Locally removes trailing portal names (such as | Nature or - ScienceDirect) and [PDF] badges while leaving clean academic titles untouched.
rule-require-title =
    .label = Title should be non-empty
rule-require-title-description = Reports a warning when an item has an empty title.
rule-require-title-report-message = Item title is empty; review it or use Update Metadata to recover it.
rule-correct-identifier-format =
    .label = Normalize ISSN / ISBN format and verify checksums
rule-correct-identifier-format-description = Normalizes ISSN (XXXX-XXXX) and ISBN prefixes, fullwidth characters, and uppercase check digits, and warns when a checksum is invalid.
rule-correct-identifier-format-invalid-issn = Invalid ISSN check digit ({ $value }); please verify.
rule-correct-identifier-format-invalid-isbn = Invalid ISBN check digit ({ $value }); please verify.

## correct-publisher-name
rule-correct-publisher-name =
    .label = Normalize publisher names and corporate suffixes
rule-correct-publisher-name-menu-item =
    .label = Normalize publisher names
rule-correct-publisher-name-menu-field =
    .label = Normalize publisher (Zotero MetaFlow)

## correct-place-name
rule-correct-place-name =
    .label = Normalize place names and US state abbreviations
rule-correct-place-name-menu-item =
    .label = Normalize place names
rule-correct-place-name-menu-field =
    .label = Normalize place (Zotero MetaFlow)

## tool-normalize-entities
rule-tool-normalize-entities = Normalize Field Variants…
rule-tool-normalize-entities-menu-item =
    .label = Normalize Field Variants (Authors, Publishers, Places, Journals)…
normalize-field-creators = Creators (Authors / Editors)
normalize-option-field = Target field:
normalize-option-threshold = Similarity threshold (0.50–1.00):
normalize-option-diacritics = Group diacritic variants (e.g. Martínez / Martinez)
normalize-option-initials = Group author initial variants (e.g. Smith, J. / Smith, John)
normalize-no-variants = No normalizable variants were found in the selected items.
normalize-review-summary = Detected { $count } variant groups for "{ $field }". Review and edit canonical targets before applying:
normalize-review-apply = Apply Selected
normalize-review-cancel = Cancel

## tool-convert-item-type
rule-tool-convert-item-type = Convert Item Type…
rule-tool-convert-item-type-menu-item =
    .label = Convert Item Type…
convert-type-option-target = Target item type:
convert-type-option-preserve-extra = Preserve unmapped fields in Extra

## require-url-last-modified
rule-require-url-last-modified =
    .label = Fill missing dates from HTTP Last-Modified (may differ from publication date)
rule-require-url-last-modified-menu-item =
    .label = Fetch Webpage Last-Modified Date
rule-require-url-last-modified-menu-field =
    .label = Fetch Last-Modified Date (Zotero MetaFlow)

## tool-check-reproducibility
rule-tool-check-reproducibility = Check Replication Status (FORRT FLoRA)
rule-tool-check-reproducibility-menu-item =
    .label = Check Replication Status (FORRT FLoRA)
rule-tool-check-reproducibility-report = FORRT FLoRA: { $status } ({ $count } replication records)
reproducibility-status-replicated = Replicated
reproducibility-status-failed-to-replicate = Failed to replicate
reproducibility-status-mixed = Mixed outcomes
reproducibility-status-original-study = Original study
reproducibility-status-unknown = Recorded
reproducibility-view-flora = View on FLoRA

## tool-disambiguate-creators
rule-tool-disambiguate-creators =
    .label = Disambiguate and unify creator name variants
rule-tool-disambiguate-creators-menu-item =
    .label = Disambiguate & Normalize Creators

## tool-check-submission-compliance
rule-tool-check-submission-compliance =
    .label = Pre-submission metadata compliance audit
rule-tool-check-submission-compliance-menu-item =
    .label = Audit Submission Compliance Gaps

## tool-normalize-tags
rule-tool-normalize-tags =
    .label = Normalize and unify item tags
rule-tool-normalize-tags-menu-item =
    .label = Normalize & Merge Tags

## tool-audit-integrity-risks
rule-tool-audit-integrity-risks =
    .label = Audit retraction, correction, and journal warning risks
rule-tool-audit-integrity-risks-menu-item =
    .label = Audit Academic Integrity Risks

## tool-enrich-oa-grants
rule-tool-enrich-oa-grants =
    .label = Enrich Open Access (OA) status and grant funding
rule-tool-enrich-oa-grants-menu-item =
    .label = Enrich OA Links & Grants

## tool-audit-attachment-hygiene
rule-tool-audit-attachment-hygiene =
    .label = Offline audit for duplicate attachments, broken links & incomplete items
rule-tool-audit-attachment-hygiene-menu-item =
    .label = Audit Duplicate Attachments & Broken Links

## tool-replace-published-pdf
rule-tool-replace-published-pdf =
    .label = Smart published PDF replacement & annotation migration check
rule-tool-replace-published-pdf-menu-item =
    .label = Fetch Published PDF & Check Annotations

## tool-download-supplementary
rule-tool-download-supplementary =
    .label = Download supplementary materials (SI)
rule-tool-download-supplementary-menu-item =
    .label = Download Supplementary Materials (SI)

## tool-extract-publication-timeline
rule-tool-extract-publication-timeline =
    .label = Extract submission and publication timeline dates
rule-tool-extract-publication-timeline-menu-item =
    .label = Extract Submission & Publication Dates

review-protected = Kept protected field { $field }
review-science-preserved = Preserved scientific notation or existing title formatting
review-source-unknown = Unknown source
integrity-no-doi = No usable DOI for article notice checks
integrity-unavailable = Could not verify article notices. Retry later.
integrity-partial = Only one article notice source responded. Missing { $sources }
integrity-complete = Checked OpenAlex and Crossref. No article notices found.
integrity-retry = Retry missing sources only
integrity-journal-warning = Journal warning (does not indicate an article retraction) · { $warning }
submission-placeholder-author = A creator has a placeholder or anonymous name. Check the byline.
submission-invalid-doi = Invalid DOI format. Check the original source.
submission-conflicting-doi = Conflicting identifiers in the DOI field, URL or Extra
submission-elsewhere-doi = A DOI in the URL or Extra can be verified before filling the DOI field
submission-online-first = Published online. Awaiting final volume, pages or article number
submission-repeated-doi = Another selected record has the same DOI. Verify the work.
submission-linked-versions = A preprint and a related journal or conference paper are both selected. Verify the version to cite.
submission-journal-abbr = Different abbreviations for the same journal title and ISSN in the same year
submission-conflicting-titles = Records with the same DOI have conflicting scientific symbols in their titles. Check the article identity.
submission-incomplete-coverage = Some sources were unavailable in the previous article notice check
