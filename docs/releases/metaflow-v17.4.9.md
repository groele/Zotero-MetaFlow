# Zotero MetaFlow 17.4.9

## Categorized Cache Governance & Event Audit Trail

- **Five-Category Storage Taxonomy & Settings UI**: Refactored the Maintenance tab (`#metaref-cache-settings-group`) into five distinct storage cards (`api-cache.json`, `journal-rankings.json`, `operation-history.json`, in-memory LRU/WeakMap caches, and `cache-audit.json`) with per-provider clearing, JSON backup export, and explicit clear actions.
- **Local Journal Ranking Index Integration**: Moved `journal-rankings.json` into `metaflowCacheDirectory()` with automatic migration from legacy `Profile/metaflow-journal-rankings-v1.json`, `.bak` recovery, JSON export, and clean reset.
- **Whitelist-Sanitized Event Audit Trail (`cache-audit.json`)**: Added `normalizeCacheAuditEvent` and `CacheAuditStore` (`cache-audit-policy.ts`, `cache-audit.ts`), broadcasting `cache:audit-recorded` over `TypedEventBus` and rendering a live timeline of clear, sweep, directory, policy, quarantine, and recovery events without persisting secrets, URLs, titles, or local paths.
- **Safe I/O, Quarantine & Hygiene**: Added `cache-io.ts` (`readJsonOutcome` distinguishing missing/oversized/corrupt/io-error to block silent overwrites, plus `.corrupt-*` quarantine), `cache-hygiene.ts` (sweeping stale owned `.tmp` and expired quarantine files), and `validateCustomCacheDirectory` (blocking Zotero `DataDirectory.dir` and `storage/`).
- **Coordinator & CI Fixes**: Wired `clearSemanticScholarCache`, `DataLoader.clearBatchCache`, and `journal-pane` fragment cache into `CacheCoordinatorService`; added Architecture Guard #28; fixed `.github/workflows/release.yml` to fetch annotated tags during release builds.

## Verification

- `tsc --noEmit`: 0 errors
- `pnpm run lint:check`: 0 issues
- `pnpm run guard`: 28/28 passed
- `pnpm test:unit`: 137 files / 875 tests passed
- `pnpm run smoke:host`: 7/7 host contracts passed (Zotero 10.0.8 / Gecko 140.17.0)
- `pnpm test:e2e`: Not executed in this release cycle
- Artifact (`dist/zotero-metaflow.xpi`): `3302928` bytes
- SHA-256: `b7f61640a98873799b41025ef33528486f72f9f9ff431eb1ef6dedb67a6fcb60`
- SHA-512: `457fcfa59f7102389f17c1569cc7f62e88b48a28e89fbe607ae80e011cdf2d9d362edfb2a6537e0a7bc380f8382f7943a11739157ecc24f434dcd8c6e473c4cf`
