> Current architecture (6 subsystems, 8 settings tabs, 80 rules, 30 architecture guards): [MetaFlow 18.1.1+](subsystems.md). Verified on Zotero 10.0.11 (Gecko 140.17.0).

# Zotero MetaFlow Current Status & Verification Matrix

Updated 2026-12-20 · Local candidate **19.0.3**

This document records the authoritative runtime status, compatibility boundaries, verification coverage, and known unimplemented contracts for Zotero MetaFlow.

---

## 1. Compatibility: Declared Range vs. Verified Host Matrix

| Dimension | Declared in `manifest.json` / `update.json` | Verified in Current Cycle | Notes |
| --- | --- | --- | --- |
| **Zotero Host** | `10.0` – `12.*` | **Zotero 10.0.11** (Windows, Gecko 140.17.0) | Verified against real `omni.ja` host contracts. Zotero 11 / 12 compatibility is forward-looking (ESM, Firefox 140+ target, Gecko 153 checks) and has **not** yet been verified on real Zotero 11/12 binaries. |
| **Operating Systems** | Windows, macOS, Linux | **Windows** | macOS and Linux real-host runs are not part of the local verification baseline. |

---

## 2. Automated Verification Boundaries

| Tier | Command | Current Scope | What It Does **Not** Prove |
| --- | --- | --- | --- |
| **L1 Typecheck** | `pnpm run typecheck` | Strict TypeScript 6 (`tsc --noEmit`) across all `src/` and generated `typings/` | Runtime Zotero DOM/SQLite behavior |
| **L2 Architecture Guard** | `pnpm run guard` | **30** automated assertions (layering, zero-network standard rules, unique `defineRule` IDs, Fluent parity, version alignment, README count sync, deterministic XPI checksums, cache taxonomy & audit redaction, explicit subsystem rule catalog) | Live UI interaction flows |
| **L3 Unit Tests** | `pnpm run test:unit` | **197** test files / **1156** Vitest cases. The four-worker run covers notice DOI exclusion, workflow switches, cancellation during saving, draft recovery after reload, and undo across multiple stages. | Real Zotero GUI, live external API quotas |
| **Host Contract Smoke** | `pnpm run smoke:host` | **7/7** real `omni.ja` host contract checks (`itemTreeManager`, `itemPaneManager`, `preferencePanes`, `collectionTreeRow`, `duplicatesMergePane`, `editableText`, `progressWindow`) | Full end-to-end user workflows |
| **Journal E2E** | Isolated Zotero test runner | **17/17** checks passed for columns, custom data, journal panels, editorial notice links, source priorities and delayed responses. | Availability of third-party services outside the test fixtures |

---

## 3. Pipeline & Security Disclosures

1. **Local Offline Pipeline (100% Zero-Network, Machine-Guarded)**:
   - `scripts/architecture-guard.mjs` enforces that standard rules under `src/domains/lint-engine/rules/` touching any network primitive must strictly equal `REMOTE_STANDARD_RULES` (`require-doi`, `correct-doi-long`), and both `core-workflow.ts` and `batch-dispatch.ts` filter `REMOTE_STANDARD_RULES` out of local execution.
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

- The runner supports item, field and tag rules. Attachment tools operate through parent items. A separate attachment rule scope is unavailable.
- **Docked pre-save field-by-field review panel**: Implemented as an opt-in workflow (`workflow.interactiveReview`, off by default for fast unattended batches; up to 15 items per manual review).
- **Planned rules**: Additional roadmap rules such as `correct-creators-full` remain future work.
