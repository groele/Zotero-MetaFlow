> Current architecture (7 subsystems, 9 settings tabs, 80 rules, 30 architecture guards): [MetaFlow 18.1.1+](subsystems.md). Release host checks use Zotero 11.0 on Windows (Gecko 153.9.0).

# Zotero MetaFlow Current Status & Verification Matrix

[Release **20.1.5**](releases/metaflow-v20.1.5.md) · 2027-01-02

Public and authenticated requests have separate rate limits. Concurrent HTTP 429 and 503 responses retain independent deadlines. Disconnected clients no longer block their peers, and an incompatible registry leaves local admission limits in place.

- 1,709 tests passed, including mixed rate limits and service cooldowns. TypeScript and lint checks passed on the changed code.
- All eight host contracts and 18 offline integration groups passed on Zotero 11.0.1 with BridgeFlow 6.1.6, AtlasFlow 0.0.23 and RefFlow 17.6.5. Provider responses were simulated.

[Release **20.1.4**](releases/metaflow-v20.1.4.md) · 2027-01-02

Cache admission measures the combined UTF-8 size of request keys and response bodies. Oversized keys skip disk reads. Alias storage excludes malformed URLs, other origins, URLs with credentials, duplicates and the original key.

- 1,705 tests passed, including cache limits and alias filtering. TypeScript and lint checks passed on the changed code.
- All eight host contracts and 17 offline integration groups passed on Zotero 11.0.1 with BridgeFlow 6.1.5, AtlasFlow 0.0.22 and RefFlow 17.6.4. Provider responses were simulated.

[Release **20.1.3**](releases/metaflow-v20.1.3.md) · 2027-01-01

Concurrent lookups share one in-flight request even during loader startup. Invalidating a key releases waiters and prevents late results from restoring stale data. Verification covered 1,702 unit tests, 30 architecture checks, 8 host contracts and 17 offline integration scenarios on Zotero 11.0.1 with BridgeFlow 6.1.3 and RefFlow 17.6.3. Network responses were simulated.

[Release **20.1.2**](releases/metaflow-v20.1.2.md) · 2026-12-30

Windows verification covered Zotero 10.0.6 and 11.0, including local group conflict handling and request scheduling. The suite passed 1,683 automated tests and 30 architecture checks. Group fixtures ran offline.

[Release **20.0.8**](releases/metaflow-v20.0.8.md) · 2026-12-29

Each continuous OpenAlex lookup verifies the author profile once and checks each work separately. A retry starts a new verification. A 100-page transport fixture made one profile request and 100 works requests for both supported ORCID lookup paths. The release also includes the local 20.0.6 and 20.0.7 changes to preflight, metadata updates and batch processing.

[Release **20.0.5**](releases/metaflow-v20.0.5.md) · 2026-12-27

Local and online works now share a search function for scientific text and DOI links. Full links match exact identifiers. While additional pages arrive, the online list keeps the current rows and presents new matches immediately. Author identity checks and permissions remain unchanged.

[Release **20.0.4**](releases/metaflow-v20.0.4.md) · 2026-12-27

Author analysis now stops outdated collection scans before loading more records. Deep collection trees use an iterative traversal. A search of online works reuses prepared text in the open profile and checks only newly appended works when the query is unchanged. Two consecutive pages containing only known work IDs pause automatic requests and allow a manual retry.

Verified on Windows with Zotero 11.0 in isolated profiles. All 30 architecture checks, 1,622 unit tests, 248 native tests, two cache path tests and eight host contract checks passed. Independent builds produced identical installers.

[Release **20.0.1**](releases/metaflow-v20.0.1.md) · 2026-12-27

A new profile on Unix can load publication tracking before the first cache write. MetaFlow checks the nearest existing directory and preserves missing child names. Unsafe paths and unreadable tracking records keep field protections active.

[Release **20.0.0**](releases/metaflow-v20.0.0.md) · 2026-12-27

Author profiles now expose the local bylines behind each group. DOI-matched cached authorships, name-only groups and cases requiring review can be inspected separately. Identifier conflicts never authorize changing a Zotero creator. Journal intervals show their own eligible counts, distribution and source papers. The receipt-to-acceptance interval includes time spent on revisions.

Expand local papers in a profile, optionally include the whole current library and inspect name-only candidates separately. Request the author's indexed works from OpenAlex on demand. Loading more than the first 100 works requires a validated API key. No results are imported.

The item pane and collection checks now share a maintenance dialog. Background checks and online notice checks require explicit opt-in. See [publication tracking and author searches](publication-tracking.md).

Switching between author views reuses one scoped analysis. Author evidence, collaboration groups and the publication timeline share a consistent date filter. Missing creators generate a single warning while a successful edit stays recorded as saved. Window cleanup, request cancellation and background checks now discard stale work after a newer operation or restore.

[Release **19.9.15**](releases/metaflow-v19.9.15.md) · 2026-12-26

Automatic metadata updates preserve more precise publication dates already on the item.

[Release **19.9.10**](releases/metaflow-v19.9.10.md) · 2026-12-26

Snapshot checks now cover the complete file tree. Unverified copies remain on disk and do not count toward automatic retention.

[Release **19.9.8**](releases/metaflow-v19.9.8.md) · 2026-12-26

Backup settings now group the folder, schedule and snapshot list together. Verify the selected copy before restoring either dataset. Manual and pre-restore copies stay outside automatic retention.

[Release **19.9.7**](releases/metaflow-v19.9.7.md) · 2026-12-26

Added local, profile-scoped snapshots for committed operation history and publication timelines. MetaFlow keeps its existing working directory and independent backup preferences. Each confirmed restore replaces only one dataset, after verifying its schema and protecting the current state.

[Release **19.9.6**](releases/metaflow-v19.9.6.md) · 2026-12-25

The overview pairs each module switch with a direct settings link. Online update exposes preprint, integrity, funding and published PDF options. Batch reports and undo are the first group under Data.

[Release **19.9.5**](releases/metaflow-v19.9.5.md) · 2026-12-25

The dependency patch pins pnpm 12.10.0 and locks es-toolkit to 1.54.0. The production audit passed locally with the existing high-severity threshold. Platform results below refer to the versions tested.

[Release **19.9.4**](releases/metaflow-v19.9.4.md) · 2026-12-25

The packaged installer passed 34 focused tests on each of Zotero 10.0 and 11.0 on Linux. Both Windows distributions passed static host contract checks. The Windows path model passed 16 tests. Live Windows junction checks remain outstanding. The matrix below includes earlier test runs and does not certify every platform for this release.

19.9.3 preserves journal cards when Zotero reassigns the same item and restores empty sections on expansion.

19.9.2 expands the illustrated guides with batch review, action-specific troubleshooting and navigation checks. It corrects the date lookup setting label in both languages and the English batch count wording. The existing default allows Crossref lookups when dates are missing. The offline Check & Fix workflow bypasses that lookup.

The B1 icon appears in the item pane header and navigation. The main add-on and menu icons are unchanged. Numeric settings share range checks. The automatic import delay accepts 100–60,000 ms and defaults to 500 ms.

Supplementary files default to 80 MiB each, configurable from 1 to 100 MiB. Europe PMC bundles retain their 80 MiB archive and 120 MiB total extraction limits. Streaming transfers allow up to 60 seconds of inactivity and four minutes in total, subject to a five-minute per-item rule budget. The generic published-PDF importer retains its own 50 MiB default.

This document records the authoritative runtime status, compatibility boundaries, verification coverage, and known unimplemented contracts for Zotero MetaFlow.

---

## 1. Compatibility: Declared Range vs. Verified Host Matrix

| Dimension | Declared in `manifest.json` / `update.json` | Verification history | Notes |
| --- | --- | --- | --- |
| **Zotero Host** | `10.0` – `12.*` | **Zotero 10.0.11 & 11.0** (Windows, Gecko 140.17.0 / 153.9.0) | Host contracts (`smoke:host`) verified 8/8 against real Zotero 11.0 `omni.ja`. Zotero 12 compatibility remains forward-looking and has **not** yet been verified on real Zotero 12 binaries. |
| **Operating Systems** | Windows, macOS, Linux | **Windows** | macOS and Linux real-host runs are not part of the local verification baseline. |

---

## 2. Automated Verification Boundaries

| Tier | Command | Current Scope | What It Does **Not** Prove |
| --- | --- | --- | --- |
| **L1 Typecheck** | `pnpm run typecheck` | Strict TypeScript 6 (`tsc --noEmit`) across all `src/` and generated `typings/` | Runtime Zotero DOM/SQLite behavior |
| **L2 Architecture Guard** | `pnpm run guard` | **30** automated assertions (layering, zero-network standard rules, unique `defineRule` IDs, Fluent parity, version alignment, README count sync, deterministic XPI checksums, cache taxonomy & audit redaction, explicit subsystem rule catalog) | Live UI interaction flows |
| **L3 Unit Tests** | `pnpm run test:unit` | **259** test files / **1616** Vitest cases. Covers attachment rule scope, Zotero 11 extended date preservation, notice DOI exclusion, workflow switches, cancellation during saving, draft recovery after reload, and undo across multiple stages. | Real Zotero GUI, live external API quotas |
| **Host Contract Smoke** | `pnpm run smoke:host` | **8/8** real `omni.ja` host contract checks (`duplicateGroups`, `itemTreeManager`, `itemPaneManager`, `preferencePanes`, `collectionTreeRow`, `duplicatesMergePane`, `editableText`, `progressWindow`) | Full end-to-end user workflows |
| **Isolated Zotero tests** | `pnpm test:e2e` and `pnpm test:cache-paths` | **248** checks across journals (18), menus (6) and workflows (224), plus **2** cache path checks on Windows with Zotero 11.0. | Availability or coverage of third-party services outside test fixtures |

---

## 3. Pipeline & Security Disclosures

1. **Local Offline Pipeline (100% Zero-Network, Machine-Guarded)**:
   - `scripts/architecture-guard.mjs` enforces that standard rules under `src/domains/` touching any network primitive must strictly equal `REMOTE_STANDARD_RULES` (`require-doi`, `correct-doi-long`), and both `core-workflow.ts` and `batch-dispatch.ts` filter `REMOTE_STANDARD_RULES` out of local execution.
   - `addon.api.getJournalInsights(item, options)` is strictly local unless `{ queryAPI: true }` is explicitly passed.
2. **NJAU 2024 Supplemental Source (Plaintext HTTP, Off by Default)**:
   - `http://phq.njau.edu.cn/admin_getJournal2024.action` is an upstream plaintext HTTP endpoint (no valid HTTPS available).
   - It is **disabled by default** (`easyscholar.fields.njauQuality = false`), transmits only the journal title with no credentials, and enforces strict `matchesJournalIdentity` verification (rejecting responses that lack matching title or ISSN).
3. **Attachment Renaming & Staged Workflow Commits**:
   - `correct-attachment-roles` performs filesystem renames (`renameAttachmentFile`) that cannot be undone via batch metadata rollback; reports and batch feedback explicitly notify the user when file renames occur.
   - Multi-stage workflows (`core-workflow.ts`) commit each stage independently. Cancellation during rule execution retains completed rules. Cancellation during saving stops new writes and removes pending plugin changes. Writes already in progress can finish.
   - Undo follows the last saved value of each field back through continuous writes. A conflicting manual edit interrupts that history. A failed undo restores the affected values in memory so the user can retry.
4. **Built-in Reference Data Redistribution Boundary**:
   - Built-in datasets (`data/esi/esi-journals.json`, `data/nature-index/nature-index-journals.json`, `data/njau-core-2010.json`) are provided for local scholarly lookup under non-commercial research use; independent legal clearance for commercial redistribution has **not** been completed (see [THIRD_PARTY.md](../THIRD_PARTY.md)).

---

## 4. Known P3 Unimplemented Contracts & Backlog

- The runner supports item, field, tag, and attachment rules (`RuleForAttachment` with optional `targetContentTypes` and `targetLinkModes`). Existing built-in attachment tools still operate through parent items; no built-in rule currently declares `scope: "attachment"`.
- **Zotero 11 Extended Date protection**: `correct-date-format` preserves Zotero 11 / EDTF extended date expressions (ranges, approximate/uncertain dates, eras, negative ISO years, and quoted literals) instead of flattening them with `Zotero.Date.strToISO`.
- **Docked pre-save field-by-field review panel**: Implemented as an opt-in workflow (`workflow.interactiveReview`, off by default for fast unattended batches; up to 15 items per manual review).
- **Planned rules**: Additional roadmap rules such as `correct-creators-full` remain future work.
