# Zotero MetaFlow v19.0.1

Comprehensive logic audit, security hardening, and CI green release.

## High-Priority Fixes

- **Editorial Notice Self-Flagging Fix**: `assessIntegrityRisk` now iterates only over `editorial.incoming`, preventing retraction/correction notice items themselves from being tagged `MetaFlow:Retracted` or `MetaFlow:Correction`.
- **Published PDF Replacement Safety**: `tool-replace-published-pdf` deletes an existing PDF only when it matches preprint/manuscript heuristics, and `discoverPublishedPdfCandidate` rejects preprint host URLs.
- **Cache Migration Rollback Safety**: Resetting a custom cache directory backs up overwritten destination files in staging and restores them on failure instead of deleting them; `API_CACHE_FILE` size cap now scales dynamically with `cache.maxMiB`.
- **Stored ZIP Size Cap Hardening**: Enforces `Math.max(effectiveSize, compressedSize)` against total/per-entry limits and validates `compressedSize === uncompressedSize` when extracting method-0 entries.
- **Timeline Conflict Preservation**: `mergeTimeline` preserves `needs-review` status for date inversions, unusually long cycles, and unresolved conflict issues.
- **Forecast Timezone Fix**: Parses `forecastDate` as local calendar dates so negative UTC-offset timezones no longer shift forecasts backward by 1 day.
- **Settings Button Double-Fire Fix**: Removed duplicate `click` listeners on XUL buttons in Timeline settings (Export CSV and Clear Cache).
- **Actions Pane Undo & Ingest Stability**: Added `try/catch/finally` and `activeActions` mutual exclusion to Undo, and attached rejection handlers to tracked promises in `AutomaticIngestBridge`.

## Medium & Low Fixes & CI Cleanup

- Fixed HTML report export selector (`.audit-controls,.audit-filters`), diagnostic secret redaction (`semanticScholarToken`, `access_token`, `key`), `SENSITIVE_QUERY_RE` parity, `RuntimeDataStore.resetSession()` debounce cleanup, v3 cache TTL clamping on load, TL;DR `$&`/`$$` literal replacement, cross-type duplicate `MetaFlow preserved` retention, `preserveManualFullName` strict `>` comparison, `abstractNote` rollback, Audit view editability/staleness guards and `online` date sorting, `doi:` deduplication, year floor alignment (1900), and sidebar status element reuse.
- Cleared all repository ESLint errors (0 errors, 0 warnings across `eslint .`), added `docs/releases/metaflow-v19.0.0.md` and `docs/releases/metaflow-v19.0.1.md`, and updated `docs/CURRENT-STATUS.md`.

## Verification

- `tsc --noEmit`: passed (0 errors)
- `scripts/architecture-guard.mjs`: 30 / 30 passed
- `vitest run`: 195 / 195 test files, 1129 tests passed
- `smoke:host`: 7 / 7 host contracts passed (Zotero 10.0.11 / Gecko 140.17.0)
- `audit:dist`: 41 XPI entries passed
- `eslint .`: 0 errors, 0 warnings

## Compatibility & Checksums

- **Zotero**: `10.0` - `12.*`
- **XPI**: `zotero-metaflow.xpi` (3,468,875 bytes)
- **SHA-256**: `85bb8d2d5d697f49ab62dab798abe3e9bf63202d7373f8865b7566ffc5323329`
