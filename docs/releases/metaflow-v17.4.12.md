# Zotero MetaFlow 17.4.12

## Fix Multi-Tab Reader Sidebar Bleed-Through (`actions-pane`)

- **Fix XUL `<deck>` Visibility Bleed-Through (`src/domains/workspace-ui/actions-pane-styles.ts`)**: Removed `visibility: visible !important` and `overflow: visible !important` from expanded `metaref-actions` `[data-type="body"]` rules. In Zotero 10's Reader Context Pane (`#zotero-context-pane-item-deck`), every open PDF reader tab mounts an `<item-details>` panel inside a XUL `<deck>` that hides inactive panels via `visibility: collapse`. Forcing `visibility: visible !important` on a descendant caused background reader tabs' action tiles and status cards to paint and intercept focus over the active tab's Info section.
- **Regression Guards & Live E2E Verification**:
  - Added an architecture guard check in `scripts/architecture-guard.mjs` prohibiting `visibility: visible !important` in production source files.
  - Added unit coverage in `src/domains/workspace-ui/actions-pane.test.ts` and live Zotero 10 GUI E2E verification in `test/tests/actions-pane.spec.ts` asserting both expanded body height after reordering/toggling and `visibility: collapse` inheritance inside deck containers.

## Verification

- `pnpm typecheck` (`src/` + `test/`): 0 errors
- `pnpm run guard`: 28/28 passed
- `pnpm exec vitest run src/domains/workspace-ui/actions-pane.test.ts`: 5/5 passed
- Focused live Zotero 10 E2E (`actions-pane.spec.ts`): 1/1 passed (`1654ms`)
- `python scripts/verify-release.py`: passed
- Artifact (`dist/zotero-metaflow.xpi`): `3306174` bytes
- SHA-256: `497adf32892bfddd6899c15a9144a211fa91652b1f36040d3c3915354b3a9115`
- SHA-512: `c788ddd8ca970aa6caed4f8890ec805f1a2e6c2da6050c71a525fb1b550653c2058718dda2d6fba2b7fba74b6ece008fa76feceeaf6d151aa79a1f9e80a80772`
