> Current architecture (6 subsystems, 8 settings tabs, 80 rules, 30 architecture guards): [MetaFlow 18.1.1+](subsystems.md). Verified on Zotero 10.0.11 (Gecko 140.17.0).

# Zotero MetaFlow Current Status & Verification Matrix

Updated: 2026-12-19 · Version **19.0.1**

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
| **L3 Unit Tests** | `pnpm run test:unit` | **195** test files / **1129** Vitest cases, including publication timeline columnar pairing, 120 KB tail scan, 3-tier cycle fallbacks, multi-tier preprint fallback, DataCite/Europe PMC/OpenAlex multi-ID & retraction, 14+ offline diagnostics, $O(1)$ health column, PMID/ISBN/cross-year duplicate matching, and docked pre-apply review panel | Real Zotero GUI, live external API quotas |
| **Host Contract Smoke** | `pnpm run smoke:host` | **7/7** real `omni.ja` host contract checks (`itemTreeManager`, `itemPaneManager`, `preferencePanes`, `collectionTreeRow`, `duplicatesMergePane`, `editableText`, `progressWindow`) | Full end-to-end user workflows |
| **Journal pane E2E** | Isolated Zotero test runner | The editorial-notice regression verified that the review workflow saves both notices and the pane renders each DOI link. The broader pane suite reported four passes and six EasyScholar-related failures with its existing HTTP fixtures. | Full GUI E2E and live external service behavior |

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
   - Multi-stage workflows (`core-workflow.ts`) commit each stage independently; stopping mid-run retains completed stages rather than performing a cross-stage rollback.
4. **Built-in Reference Data Redistribution Boundary**:
   - Built-in datasets (`data/esi/esi-journals.json`, `data/nature-index/nature-index-journals.json`, `data/njau-core-2010.json`) are provided for local scholarly lookup under non-commercial research use; independent legal clearance for commercial redistribution has **not** been completed (see [THIRD_PARTY.md](../THIRD_PARTY.md)).

---

## 4. Known P3 Unimplemented Contracts & Backlog

- **`scope: "tag" | "attachment"`**: Declared in `src/services/lint/rule-base.ts` (`@todo unimplemented`) and explicitly skipped in `src/services/lint/runner/execution.ts`.
- **Docked pre-save field-by-field review panel**: Implemented as an opt-in workflow (`workflow.interactiveReview`, off by default for fast unattended batches; up to 15 items per manual review).
- **Planned rules**: Additional roadmap rules such as `correct-creators-full` remain future work.
