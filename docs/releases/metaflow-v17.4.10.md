# Zotero MetaFlow 17.4.10

## Atomic Cache Directory Migration, Symlink Guards & Mutation Serialization

- **Staged Atomic Cache Directory Migration (`switchCacheDirectory`)**: Added staged migration in `src/utils/cache-directory-migration.ts` verifying source/destination schemas, version ceilings, and file size limits, staging copies with SHA-256 verification before `noOverwrite` publish, rolling back partially published files on error, refusing conflicting destination files, and preserving original/legacy files (`api-responses-v1.json`, `operation-history-v1.json`).
- **Windows Reparse-Point & Symlink Ancestor Protection**: Added `windowsFileAttributes` (`src/services/host/windows-file-attributes.ts`) inside the host anti-corruption layer to inspect Windows file attributes (`0x400` reparse-point / junction guard) alongside Gecko `isSymlink()` checks across every ancestor directory and cache file.
- **Serialized Cache Mutation Queue (`cacheMutation`)**: Added `src/utils/cache-mutation.ts` to coordinate cache reads, writes, flushes, clears, hygiene sweeps, and directory switches across `service-cache-storage.ts`, `runtime-data-storage.ts`, `journal-ranking-index.ts`, `cache-audit.ts`, `cache-maintenance.ts`, and `cache-directory-migration.ts`.
- **Audit, Backup & Maintenance UI Hardening**: Removed the unused `cache:clear-requested` event from `MetaFlowEventMap`, synchronized empty `.bak` snapshots when clearing `journal-rankings.json` or `operation-history.json`, recorded `clear-audit-log` on audit reset, surfaced protected/read-only badges and migration error diagnostics in Maintenance settings, and fail-closed `confirmAction` when `confirm()` is unavailable.

## Verification

- `tsc --noEmit`: 0 errors
- `pnpm run lint:check`: 0 issues
- `pnpm run guard`: 28/28 passed
- `pnpm test:unit`: 138 files / 879 tests passed
- `pnpm run smoke:host`: 7/7 host contracts passed (Zotero 10.0.8 / Gecko 140.17.0)
- `pnpm test:e2e`: Not executed in this release cycle
- Artifact (`dist/zotero-metaflow.xpi`): `3305979` bytes
- SHA-256: `c44f4574043dd40306c54cb65be3574cb74817da22352160da94d59b9017056e`
- SHA-512: `93e4e92f6e164ee64861b16f0653d27e8f7a0a747d51eadd40cdf06d01692e3c244d8e9d33ec2f271b479849930ac433646f3828a7541ac2f064dfd9c9bd1579`
