## menu
richtext-toolbar-label = Title formatting toolbar
menuitem-label = 
  .label = Zotero MetaFlow
menuitem-stdFormatFlow = 
  .label = Zotero MetaFlow: Check and Fix Metadata
field-nature-index = Nature Index
    .value = Nature Index
    .label = Nature Index

menu-group-primary = Common actions
menu-group-title = Title & rich text
menu-group-creators = Authors & creators
menu-group-publication = Language & publication
menu-group-indexing = Journal index insights
menu-group-maintenance = Identifiers, dates & Extra
journal-insights-heading =
    .label = Zotero MetaFlow journal insights
    .tooltiptext = ESI disciplines and Nature Index journal membership
journal-insights-loading = Loading journal index datasets…
field-esi = ESI disciplines
field-timeline-cycle = Review Cycle
journal-insights-member = Yes
journal-insights-unmatched = No matching record
journal-insights-unavailable = Dataset unavailable
journal-insights-basis-ISSN = ISSN
journal-insights-basis-publicationTitle = Publication title
journal-insights-basis-journalAbbreviation = Journal abbreviation
journal-insights-source = Database versions
journal-insights-custom-fallback = Custom ESI data is unavailable; the built-in dataset is being used.
journal-insights-boundary = Journal-list matches do not establish article inclusion or quality.
journal-insights-esi-custom = ESI · Custom database
journal-insights-esi-builtin = ESI · Clarivate 2026 release 6
journal-insights-nature-custom = Nature Index · Custom database
journal-insights-nature-builtin = Nature Index · June 2026
journal-insights-nature-fallback = Custom Nature Index data is unavailable; using the built-in list.
journal-database-working = Validating or reading the database…
journal-database-choose-title = Choose a journal database
journal-database-export-title = Export the built-in journal database
journal-database-exported = Built-in database exported to: { $path }
journal-database-valid = Validated: { $count } journal records; source: { $source }
journal-database-builtin = Built-in database
journal-database-error = Database operation failed: { $error }
journal-database-fallback = Custom Nature Index data is unavailable; using built-in data: { $error }

journal-database-record-error = Record { $row }: { $detail }
journal-database-issue-records = The database must contain 1–100000 records.
journal-database-issue-object = Expected a journal object.
journal-database-issue-text = Field { $field } must be text.
journal-database-issue-esi-required = Requires a discipline category and a journal title or ISSN.
journal-database-issue-issn = Invalid ISSN format. Preserve leading zeros and use text.
journal-database-issue-list = Field { $field } must be text or an array of text.
journal-database-issue-type = type must be journal or conference.
journal-database-issue-nature-required = Requires a journal title or ISSN.
journal-database-issue-journals = At least one journal is required; conference-only lists are unsupported.

journal-insights-match-detail = Match basis · { $basis }
journal-insights-match-issn-detail = Match basis · ISSN · { $issn }

journal-insights-scope-note = Journal-level identification, for reference.

menu-show-data-directory = Open the Zotero data directory
    .label = Open the Zotero data directory
menu-show-profile-directory = Open the Zotero profile directory
    .label = Open the Zotero profile directory

journal-rankings-heading = Evaluation & metrics
journal-indexing-heading = Disciplines & indexing
journal-rankings-empty = No saved rankings. Click the MetaFlow sidebar icon to complete journal information.
journal-rankings-refresh-failed = Journal refresh failed. Check your connection and data source settings, then click the MetaFlow icon again.
journal-insights-unnamed = Journal name missing
journal-insights-saved-source = ESI · Previously saved item information
journal-rankings-saved-note = Saved journal quartiles and rankings, for reference.

journal-rankings-cancelled = This lookup was cancelled. Previously saved data is retained.
journal-rankings-query-complete = Lookup complete. Saved journal information is shown below.

journal-insights-api-source = EasyScholar API
journal-insights-basis-API = API journal-name lookup
journal-insights-basis-saved = MetaFlow local journal ranking index
journal-insights-api-missing = No usable API value: not yet queried, request failed, no match, or the dataset is not enabled in your account.
journal-insights-api-fallback = No usable API value; showing local database results. Run an index query from the context menu to fetch API data.
field-esi-match = ESI match basis
field-nature-match = Nature Index match basis
field-esi-source = ESI data source
field-nature-source = Nature Index data source
journal-share-card = Share Journal Card
journal-share-copied = Journal card generated and copied to clipboard!
journal-share-copy-image = Copy Image
journal-share-save-image = Save Image
journal-share-copy-text = Copy Text

journal-share-copied-short = Copied!

journal-share-image-copied = Image copied. Ready to paste.
journal-share-text-copied = Text card copied.
journal-share-failed = Copy failed. Retry or save the image.
journal-share-busy = Generating and copying card…

journal-issn-unresolved = No verified ISSN found, or lookup services unavailable. The field remains blank. Check the full journal name or DOI and retry.

journal-share-brand = Zotero MetaFlow · Journal
journal-share-footer = Generated by Zotero MetaFlow · Academic reference only
journal-share-basis = Match basis
journal-share-saved = Image saved
journal-share-close = Close share preview

journal-share-preview-ready = Preview ready. Choose Copy or Save.
journal-share-save-failed = Image could not be saved. Check the location and retry.

journal-refresh-rankings = Force refresh journal metrics (bypass cache)
journal-refresh-busy = Refreshing journal metrics…
journal-refresh-done = Refreshed journal metrics for “{ $title }”
journal-refresh-local-only = Refreshed local journal indexing for “{ $title }”
editorial-notice-retracted = ⚠️ Academic Alert: This paper has been Retracted
editorial-notice-concern = ⚠️ Academic Alert: Expression of Concern issued
editorial-notice-correction = ℹ️ Official Correction / Erratum on record

actions-pane-heading =
    .label = Zotero MetaFlow Metadata Actions
    .tooltiptext = Check and Fix Metadata / Update Metadata
actions-pane-check-label = Check and Fix Metadata
actions-pane-check-hint = 100% offline local formatting, abbreviations & repair
actions-pane-check-short = Check & Fix
actions-pane-check-mode = Offline
actions-pane-update-label = Update Metadata
actions-pane-update-hint = Online verification, enrichment, preprints & rankings
actions-pane-update-short = Update Metadata
actions-pane-update-mode = Online
actions-pane-status-idle = Not checked yet · Click to check
actions-pane-status-readonly = Read-only item; metadata cannot be edited
actions-pane-status-healthy = Metadata complete · Click to recheck
actions-pane-status-defects = { $count } item(s) to improve · Click to fix
actions-pane-status-last-check = Last check: { $time } · { $summary }
actions-pane-status-last-update = Last update: { $time } · { $summary }
actions-pane-summary-clean = No changes needed
actions-pane-summary-saved = Metadata updated
actions-pane-summary-cancelled = Stopped
actions-pane-summary-failed = With issues
actions-pane-summary-warning = Warnings found
actions-pane-running-check = Checking and fixing metadata…
actions-pane-running-update = Updating metadata…
actions-pane-done-saved = Completed; item metadata updated.
actions-pane-done-clean = Check complete; no changes needed.
actions-pane-done-cancelled = Operation stopped.
actions-pane-done-failed = Completed with issues; check the latest report in Settings.
actions-pane-chip-si = Get SI
actions-pane-chip-timeline = Timeline
actions-pane-chip-hygiene = Hygiene

timeline-pane-heading = Publication Timeline
timeline-pane-not-extracted = Not extracted yet. Extract publication dates from PDF or DOI.
timeline-pane-received = Received
timeline-pane-revised = Revised
timeline-pane-accepted = Accepted
timeline-pane-online = Online
timeline-pane-published = Published
timeline-pane-days = { $days } d
timeline-pane-inverted = ⚠ Inverted
timeline-pane-empty = Status: No explicit dates extracted ({ $status })
timeline-pane-summary = Submission to acceptance: { $days } days
timeline-pane-summary-manual = Submission to acceptance: { $days } days (manual override)
timeline-pane-conflict = Date conflict or new candidate detected; manual review advised.
