# Zotero MetaFlow 17.4.11

## Commercial-Readiness Hardening, L10n Alignment & CI Matrix

- **Test Suite TypeScript Alignment (`test/tsconfig.json`)**: Included `test/helpers/**/*.ts`, fixed 58 type drift errors across 12 E2E test files (`RuntimeRun` fixtures, `MainWindow` types, DOM null narrowing), and added `tsc -p test/tsconfig.json --noEmit` to `pnpm typecheck`.
- **Full Fluent Localization & Multi-Locale Support**: Removed hardcoded Chinese strings in `tldr.ts` note headings, `attachment-role-policy.ts` / `correct-attachment-roles.ts` attachment role labels, `workflow-settings.ts` radio fallbacks, and `en-US/addon.ftl` placeholder examples; added `Zotero.getString("itemFields.extra")` matching in `item-info-dom.ts`.
- **Core Orchestration Unit Tests**: Added `src/domains/lint-engine/batch-dispatch.test.ts` covering `localDOICheck`, `onLintInBatch` item filtering and `REMOTE_STANDARD_RULES` isolation, `runCoreWorkflow`, and `stopCoreWorkflows`.
- **UI Grid & Contract Cleanup**: Aligned `.metaref-pref-collapsible` padding/margins in `preferences.css` to the 16px baseline, fixed double-slash `rootURI` paths in `preference.ts`, and closed the dangling `@todo` annotation on `documentation` in `rule-base.ts`.
- **Distribution Audit & Cross-Platform CI**: Added `scripts/audit-distribution.mjs` (`pnpm run audit:dist`, supporting `--strict-commercial`) and upgraded `.github/workflows/ci.yml` with a static quality gate and `ubuntu-latest` / `windows-latest` / `macos-latest` build matrix.

## Verification

- `pnpm typecheck` (`src/` + `test/`): 0 errors
- `pnpm run guard`: 28/28 passed
- `pnpm test:unit`: 139 files / 882 tests passed
- `pnpm run audit:dist`: passed (40 XPI entries verified)
- `python scripts/verify-release.py`: passed
- `pnpm run smoke:launch`: 7/7 host contracts + headless launch passed (Zotero 10.0.8 / Gecko 140.17.0)
- `pnpm test:e2e`: Not executed in this release cycle
- Artifact (`dist/zotero-metaflow.xpi`): `3306184` bytes
- SHA-256: `68d88cc4d04f97c25474e81f7c1255b74c6ab30000e33d0061b0f727d150b2e6`
- SHA-512: `053a8274fa0c37011aae4554201d62e375380cc1aa1320b348b8cebb6acc2a4c92fb87bbdd7a7eaf2884738753bc46d6037f039133d331bc9ac56dffd08ed5c7`
