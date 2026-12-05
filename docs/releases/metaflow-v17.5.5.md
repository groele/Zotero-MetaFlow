# Zotero MetaFlow 17.5.5

## Fixed

- Read Crossref's incoming editorial notices from `updated-by`. Treat `update-to` as an outgoing link from a notice to the work it affects.
- Show multiple retractions, expressions of concern, and corrections in Journal Insights. Each notice links to its DOI when available.
- Remove a legacy false alert during an online metadata refresh when Crossref confirms the matching outgoing relationship. Preserve other Extra data and keep notice DOIs separate from the item's own identifier.

## Verification

- TypeScript, 923 unit tests, 29 architecture guards, and the local XPI checksum checks passed.
- The editorial-notice regression and production XPI activation passed in isolated Windows Zotero 10.0.10 profiles. Six EasyScholar-related cases failed in the broader journal-pane suite using its existing HTTP fixtures.
- XPI SHA-256 `86742065a8869cd51844773c4351ad59e409724348a3c64a476f5f09dc136225`.
