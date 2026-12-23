# Zotero MetaFlow 19.4.1

Release date: 2026-12-23

- **Rule engine `attachment` scope**: Added `RuleForAttachment` (with optional `targetContentTypes` and `targetLinkModes` filters) across rule definitions, registry overloads, `shouldApplyRule`, workflow policy, batch dispatch, and item context menus.
- **Zotero 11 extended date protection**: Added `isZotero11ExtendedDate()` in `correct-date-format` so date ranges, approximate/uncertain dates, era suffixes, negative ISO years, and quoted literal dates are preserved instead of being flattened by `Zotero.Date.strToISO`.
- **Maintainability & hygiene**: Split `journal-browser.ts` into `journal-browser-helpers.ts` (bringing it well below the 360-line limit), logged invalid `journalList` preference JSON instead of ignoring silently, and gave `src/architecture.test.ts` a 15-second timeout under parallel IO.
- **Verification**: `pnpm run typecheck`, `pnpm run guard` (30/30), `pnpm run smoke:host` (7/7 against Zotero 11.0 / Gecko 153.9.0), ESLint on changed files, and `pnpm run test:unit` (215 files / 1225 tests) all pass.
