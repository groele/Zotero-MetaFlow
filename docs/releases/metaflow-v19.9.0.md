# Zotero MetaFlow 19.9.0

Release date: 2026-12-23

## Added

- Set a per-file limit for supplementary materials from 1 to 100 MiB. The default is 80 MiB. Europe PMC archives retain separate limits of 80 MiB compressed and 120 MiB extracted in total.
- Collapse gaps in annual stage charts, switch back to calendar spacing, and inspect the samples behind individual points. Chart spacing leaves the statistics and CSV export unchanged.
- Review item history and batch results in the actions pane. The new faceted checkmark appears in both the pane header and sidebar.

## Changed

- Supplementary discovery checks publisher links and open repositories, prioritizes PDFs, and skips identical attachments without consuming the per-item allowance.
- Streaming transfers can continue while data arrives. They stop after 60 seconds without progress or four minutes in total, within a five-minute budget per item.
- Numeric editors and runtime policies now share validation. Automatic import delays support 100 to 60,000 ms and still default to 500 ms. Cache settings combine consecutive edits before scanning storage.
- Title normalization preserves common material formulas and spectroscopy terms.

## Verification

Passed 1,284 unit tests, 30 architecture checks, 7 Zotero 11 host contract checks and 31 focused native tests including installation of the production XPI. The streaming downloader also retrieved a 65.3 MiB PLOS ONE supplement and matched the previously verified file hash.

The declared Zotero range is 10.0 through 12.*. Zotero 12 was not tested on a live host.
