# Zotero MetaFlow 17.5.0

## Deep Optimization & New Offline Governance Rules

- **4 New Offline Governance Rules (64 Rules Total)**:
  - `correct-url-clean`: Strips tracking query parameters (`utm_*`, `fbclid`, `gclid`, etc.) and trailing empty `?`/`#` markers while preserving scholarly IDs and anchors.
  - `correct-title-web-artifacts`: Locally removes trailing web portal suffixes and `[PDF]` / `(PDF)` badges from titles.
  - `require-title`: Reports a warning when an item title is empty.
  - `correct-identifier-format`: Normalizes ISSN (`XXXX-XXXX`) and ISBN formatting, fullwidth digits, and uppercase `X`, and flags invalid checksums.
- **Interactive Sidebar Defect Drawer & Inline Undo**:
  - Added expandable defect diagnostics drawer and one-click fix buttons in the right Actions Pane, preventing partial saves from masking remaining issues, plus inline batch undo pill.
- **Visual Diff Report & Dark Mode Share Card**:
  - Added localized Before/After visual diff cards, per-field revert (`revertSingleFieldChange`), batch undo, Markdown report export, 10s completion notice retention for warnings/errors, and dark-mode adaptation in `journal-card-share.ts`.
- **Preprint Dual-Mode & Provider Controls**:
  - Added dual buttons (in-place upgrade preserving annotations/notes vs. linked published item) in the preprint sidebar card, configurable default `workflow.preprintUpgradeMode`, live Semantic Scholar connection test (`testSemanticScholarConnection`), and `metadata.politeEmail` preference.
- **Performance, Memory & Cache Safety**:
  - Removed unused `csvtojson` runtime dependency (replaced with zero-dependency RFC-4180 CSV parser), released raw reference JSON after index initialization, eliminated redundant v3 disk cache `responseText`, and fixed `cache-directory-migration.ts` reset-to-default migration after custom directory writes.
- **Architecture Guards (29/29)**:
  - Added `DEFAULT_PREFS` vs `addon/prefs.js` synchronization guard (`29` guards total).

## Verification

- `pnpm lint:check`: 0 issues
- `pnpm typecheck` (`src/` + `test/`): 0 errors
- `pnpm build`: 29/29 architecture guards passed
- `pnpm test:unit`: 147 test files, 904/904 passed
- `pnpm run audit:dist`: passed
- `pnpm run smoke:launch`: 7/7 host contracts + isolated Zotero 10.0.8 launch passed
- `pnpm test:e2e`: 229/229 passed across 3 isolated profiles
