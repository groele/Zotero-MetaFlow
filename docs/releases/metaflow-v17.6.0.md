# Zotero MetaFlow 17.6.0

## Highlights

- **Multi-tier preprint-to-published resolution**: When arXiv XML or Crossref lacks a formal publication DOI, MetaFlow now performs verified fallback lookups through Semantic Scholar and OpenAlex with title and author corroboration, and includes OpenAlex in `resolvePublishedCandidate`.
- **Keyless academic metadata providers**: Added `DataCiteService` (for Zenodo, Figshare, Dryad, datasets, and software DOIs) and `EuropePMCService` (for biomedical PMID/PMCID lookups), extended `OpenAlexService` to support PMID, PMCID, arXiv, and `is_retracted` editorial retraction flags, and decomposed `metadata-inspector.ts` into `identifier-discovery.ts` and `preprint-inspector.ts`.
- **Expanded offline diagnostics & O(1) Metadata Health column**: Extended `inspectItemDefects` to 14+ offline dimensions (editorial retractions/concerns/corrections, unconverted preprints with direct upgrade action, unrevived web snapshots, conference/bookSection/thesis venue fields, ISSN/ISBN checksums, URL tracking parameters, and all-caps titles), and added a sortable, WeakMap-cached `metaHealth` column to the Zotero item tree.
- **Offline rule & duplicate matching precision**: Added same-key deduplication to `correct-extra-order`, expanded scientific and eponymous title terms in `correct-title-sentence-case`, added scholarly publisher tracking parameters to `correct-url-clean`, and extended `duplicate-matching` with `PMID`, `PMCID`, `ISBN`, and cross-year `preprint-published` matching.
- **Docked pre-apply field review & report exports**: Added an opt-in docked field-by-field review panel (`workflow.interactiveReview`, off by default for fast unattended batches; up to 15 items per manual run), plus structured summary chips and Markdown/CSV file export in the batch report dialog.

## Verification

- L1 `pnpm run typecheck`: passed (`src/` and `test/`).
- L2 `pnpm run guard`: 29/29 architecture assertions passed.
- L3 `pnpm run test:unit`: 153 test files / 942 unit tests passed.
- L4 `pnpm run lint:check`, `pnpm run audit:dist`, and `pnpm run smoke:host` (7/7 Zotero 10.0.10 host contracts): passed.
- XPI SHA-256 `db8d5c51a978d4c7a9239000a22ad05b22c8b31d6d5fb86bb483b924390f0aea`.
