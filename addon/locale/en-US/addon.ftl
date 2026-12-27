## General
prefs-title = Zotero MetaFlow

## Item tree
field-abbr = Abbr
field-first-author = First Author
field-last-author = Last Author
field-author-count = Authors (#)
    .value = Abbr
    .label = Abbr
field-tldr = TL;DR Takeaway
    .value = TL;DR Takeaway
    .label = TL;DR Takeaway
info-row-tldr = TL;DR Takeaway
    .value = TL;DR Takeaway
    .label = TL;DR Takeaway

## batch
info-batch-init = Preparing...
info-batch-no-selected = No selected items or rules
info-batch-running = Checking metadata...
info-batch-finish = Finished
info-batch-break = Click here to stop this process
info-batch-stop-next = Will stop when current item is complete
info-batch-has-error = Error exists, please check in the console

## dialog
confirm = Confirm
cancel = Cancel
subscript = Subscript
supscript = Supscript
bold = Bold
italic = Italic
no-case = Maintain case
small-caps = Small Caps
unimplemented = This feature is unimplemented.

info-batch-pending-save = Pending save...
info-batch-saving = Saving...
undo-action-lint-metadata = { $count ->
    [one] Organize Metadata
   *[other] Organize Metadata for { $count } Items
}
info-batch-cancelled = Stopped: processed { $processed }, skipped { $skipped }
info-batch-duration = Finished in { $seconds } seconds
report-export = Export report and field changes
report-export-failed = Export failed. Click to retry.
report-prepare-failed = Rule preparation failed
report-save-conflict = This item changed before the save retry. Current library data was preserved and this item's changes were not written. Review it before running again. Conflicting fields: { $fields }.
info-batch-details = Saved { $saved }; unchanged { $unchanged }; not applicable { $notApplicable }; warnings { $warnings }.

completion-notice-open = Click to view the report · Closes automatically after 5 seconds

report-search = Search title, item ID, rule or message
report-filter = Filter report items
report-filter-all = All items
report-filter-warning = Items with warnings
report-filter-error = Items with errors
report-filter-changed = Items with field changes
report-previous = Previous
report-next = Next
report-page = Page { $page } of { $pages } · { $count } items

native-duplicates-merge-all = Merge all duplicates in this library
native-duplicates-start = Start batch merge
native-duplicates-dismiss = Dismiss results
native-duplicates-scanning = Scanning all native duplicate groups in this library…
native-duplicates-empty = There are no duplicate groups to process in this library.
native-duplicates-confirmation = { $groups } groups, { $items } items. Master strategy: { $strategy }. Empty fields are filled; conflicting fields keep the master value. Zotero's native merge preserves attachments, notes, tags, collections and relations. Groups with different types, non-duplicate decisions or intervening edits are skipped. Start merging?
native-duplicates-progress = Processed { $completed }/{ $total } groups; merged { $merged } duplicate items; skipped { $skipped } groups; failed { $failed } groups.
native-duplicates-stopped = Stopped: processed { $completed }/{ $total } groups; merged { $merged } duplicate items; skipped { $skipped } groups; failed { $failed } groups. Completed merges are retained.
native-duplicates-error = Batch merge failed: { $error }

diag-missing-doi-url = DOI field is empty (extractable from URL: { $doi })
diag-missing-doi = Missing official scholarly DOI identifier
diag-non-standard-doi = DOI field contains an extra URL prefix or leading label
diag-missing-creators = Creators field is empty; author information is missing
diag-placeholder-creators = Creators field contains only unresolved placeholders (such as (First), (Last))
diag-incomplete-creators = Some creators are missing given names or contain unresolved placeholders
diag-contaminated-title = Title contains web/publisher scraping suffix (such as Wiley or ScienceDirect)
diag-glued-title = Title contains concatenated words missing spaces; update metadata or review
diag-trailing-dot-title = Title ends with an unnecessary trailing period
diag-missing-publication = Missing Publication Title
diag-missing-date = Missing publication date or year
diag-missing-pagination = Missing locator fields ({ $fields })
diag-field-volume = Volume
diag-field-issue = Issue
diag-field-pages = Pages
diag-missing-abstract = Missing abstract
tldr-note-heading = 💡 TL;DR (Semantic Scholar)
attachment-role-main-prefix = Main
attachment-role-supplement-prefix = Supplement
diag-missing-title = Missing item title
diag-unparsed-pdf-title = Title appears to be an unparsed PDF filename
diag-doi-in-extra = DOI is stored only in Extra (can move to DOI field: { $doi })
preprint-card-inplace-button = Upgrade in Place (Keep Notes & Annotations)
preprint-card-related-button = Create Linked Published Item
actions-pane-undo-last = Undo this item only
actions-pane-view-defects = View { $count } detected issues
actions-pane-done-partial = Completed with { $count } remaining issues
report-export-md = Export Markdown Report
report-select-failed-items = Select Failed Items in Library
report-retry-failed-metadata = Retry Metadata Update for Failed Items
report-retry-item-metadata = Retry
report-undo-batch = Undo All Changes
report-undo-done = Restored { $restored } items fully and { $partial } partially. Skipped { $skipped } items. Conflicting fields: { $conflicts }.
report-revert-field = Revert Field
report-revert-field-done = Reverted
report-revert-field-failed = Changed externally, cannot revert
report-undo-retry = Undo incomplete. Click to retry.
report-diff-before = Before
report-diff-after = After
report-diff-status-saved = Saved
report-diff-status-dry = Not saved
field-meta-health = Metadata Health
health-col-retracted = Retracted
diag-editorial-retracted = Editorial alert: this work has been retracted
diag-editorial-concern = Editorial alert: expression of concern issued
diag-editorial-correction = Editorial notice: correction or erratum issued
diag-unconverted-preprint = Unconverted preprint; check for a published version
diag-unrevived-snapshot = Web snapshot item; try reviving scholarly metadata
diag-all-caps-title = Title is in ALL CAPS; consider sentence case formatting
diag-missing-conference = Conference paper is missing proceedings or conference name
diag-missing-book-title = Book section is missing book title
diag-missing-university = Thesis is missing university or institution
diag-invalid-issn = ISSN checksum is invalid ({ $value })
diag-non-standard-issn = ISSN format can be normalized locally
diag-invalid-isbn = ISBN checksum is invalid ({ $value })
diag-non-standard-isbn = ISBN format can be normalized locally
diag-tracking-url = URL contains tracking parameters that can be cleaned locally
actions-pane-preprint-short = Upgrade
report-save-md = Save Markdown File
report-export-csv = Export CSV
report-stat-items = Items: { $count }
report-stat-changes = Saved changes: { $count }
report-stat-warnings = Warnings: { $count }
report-stat-errors = Errors: { $count }
review-panel-heading = Review Metadata Changes
review-panel-summary = Found { $changes } proposed field changes across { $items } items. Select fields to apply:
review-panel-apply = Apply Selected Changes
review-panel-confirm-conflict = Confirm overwriting differing fields: { $fields }

report-diff-status-failed = Save failed

report-diff-status-conflict = Conflict

report-diff-status-intermediate = Intermediate value

report-diff-status-reverted = Reverted

report-diff-status-unsaved = Not saved
report-open-tabs = Select flagged items in new tabs
report-tabs-selected = Selected { $selected } of { $total }
report-tabs-failed = Unable to locate items. Check and retry
sidebar-batch-heading = Last batch
sidebar-batch-counts = Notices ({ $notes }) · Edits ({ $fields })
sidebar-batch-open = Full report
sidebar-batch-more = { $count } more in the full report
sidebar-batch-error = Error
sidebar-batch-warning = Warning
sidebar-batch-info = Note
sidebar-batch-conflict = Save conflict
sidebar-batch-failed = Save failed
sidebar-batch-empty = Empty
sidebar-batch-intermediate = Intermediate
sidebar-batch-cancelled = Batch cancelled
sidebar-history-heading = Item history
sidebar-history-latest = Last processed
sidebar-history-saved = Last saved
sidebar-history-fields = Fields involved
sidebar-history-failed = Run had errors
sidebar-history-cancelled = Run cancelled
sidebar-history-hint = Historical summary only. Check the current item for changes.

si-manifest-title = Supplementary files
si-manifest-note = Last known results for discovered files and sources. Some materials may be missing. Restricted and oversized files can be retried after 24 hours. Raising the size limit allows an immediate retry of oversized files.
si-manifest-close = Close
si-manifest-empty = No files recorded. Run the supplementary download to see results here.
si-manifest-unavailable = Could not read or update the file list. Check the item’s attachments for downloaded files.
si-manifest-pending = Pending
si-manifest-attached = Attached
si-manifest-existing = Already local
si-manifest-oversized = Over size limit
si-manifest-restricted = Access restricted
si-manifest-filtered = Filtered by settings
si-manifest-failed = Failed, retry available
si-manifest-reference = Reference only
si-manifest-file = Supplementary file
si-manifest-data = Related data
si-manifest-video = Video
si-manifest-structure = Structure file
si-manifest-code = Code repository
si-manifest-figure = Figure
si-manifest-validator = Strong ETag recorded
si-manifest-payload = Invalid or incomplete file
si-manifest-timeout = Request timed out
si-manifest-transfer = Download or import failed
si-manifest-publisher = Open the article on the publisher’s site
si-manifest-open-code = View code repository
si-manifest-limit = File size limit at the time
