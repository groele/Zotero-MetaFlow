# AGENTS.md

This file provides guidance to AI coding agents when working with code in this repository.

## Overview

"Zotero MetaFlow" (package name `zotero-metaflow`, add-on ID `metaflow@groele`) is a Zotero plugin that validates and formats item metadata. It is built on the [zotero-plugin-template](https://github.com/windingwind/zotero-plugin-template) and [zotero-plugin-scaffold](https://github.com/northword/zotero-plugin-scaffold) toolchain, and bundled with esbuild into an ESM script loaded by Zotero (a Firefox/Gecko `firefox140` runtime — not Node).

Target: Developed and perfected based on Zotero 10, forward-looking for future versions and upcoming platform features, with declared compatibility across Zotero 10.0-12.* (`strict_min_version: "10.0"`, `strict_max_version: "12.*"`). Build output targets Firefox 140 / Gecko 153 modern architecture. Package manager: **pnpm** (12.10.0, pinned in package.json). Node v22+ required for development.

## Repository source of truth

The maintained MetaFlow source is the repository root, on local `main` tracking `origin/main`. `.scaffold/` contains ignored build and test artifacts, not another maintained checkout. The historical workspace and nested publishing worktree were compared, their useful HTTP regression tests were retained, and the old workspace was archived outside the project. GitHub keeps only `main` after integration and cleanup; remove temporary development branches when their useful changes are integrated. See [`docs/repository-mainline.md`](docs/repository-mainline.md) and [`docs/workspace-consolidation-2026-10-19.md`](docs/workspace-consolidation-2026-10-19.md) for the source layout and comparison evidence.

Zotero 11 / Firefox 153 migration work is tracked in `docs/zotero11-compatibility.md`. The manifest and update metadata use `strict_max_version: 12.*` as requested. Zotero 11 and 12 compatibility is covered in development and build configurations; rerun isolated tests after host changes. Starting in v18.0.0, preferences use the `extensions.zotero.metaflow` namespace and caches use `metaflow-data` under the Zotero profile directory (previous `extensions.zotero.metaref` data is not imported; see `docs/subsystems.md`). Set `METAREF_TEST_PLATFORM=153` or `140` to assert the runtime platform during isolated E2E tests.

## Commands

```bash
pnpm install              # install deps (also installs husky via prepare)
cp .env.example .env      # then set ZOTERO_PLUGIN_ZOTERO_BIN_PATH / ZOTERO_PLUGIN_PROFILE_PATH

pnpm start                # zotero-plugin serve — build + launch Zotero with hot reload
pnpm build                # zotero-plugin build + tsc --noEmit; output in .scaffold/build/
pnpm lint:check           # eslint . && autocorrect --lint
pnpm lint:fix            # eslint . --fix && autocorrect --fix

pnpm test                 # unit (vitest) then e2e (zotero-plugin test)
pnpm test:unit            # Run vitest unit tests (files matching **/*.test.ts)
pnpm test:e2e             # Build production XPI, run live Zotero tests, then install and validate the XPI
pnpm run guard            # Run 30 architecture guard assertions
pnpm run smoke:host       # Verify real Zotero omni.ja host contracts without launching GUI
pnpm run smoke:launch     # Launch isolated headless Zotero (-headless -no-remote) to verify live startup & cleanup
pnpm coverage             # vitest run --coverage (covers src/domains/ and src/services/)

pnpm update-data          # refresh built-in journal-abbr / related data (git submodule + Python)
pnpm release              # zotero-plugin release (version bump + GitHub release in CI)
```

Run a single unit test: `pnpm exec vitest run src/domains/metadata-normalization/rules/no-extra-zeros.test.ts` (or `vitest -t "<test name>"`).

Before running `pnpm start`, copy `.env.example` to `.env` and set `ZOTERO_PLUGIN_ZOTERO_BIN_PATH` and `ZOTERO_PLUGIN_PROFILE_PATH`. On Windows escape path separators with `\\`.

Two test tiers exist because plugin code depends on the Zotero global runtime:

- **Unit tests** (`*.test.ts`, vitest) — for pure logic that does not touch the `Zotero` global (e.g. string/pinyin/numeral helpers).
- **E2E tests** (`test/tests/*.spec.ts`, mocha+chai driven by `zotero-plugin test`) — run inside a live Zotero.

`pnpm test:e2e` runs the journal-column/pane, native-menu and remaining workflow suites sequentially in fresh isolated profiles. `scripts/testing/native-suites.mjs` checks that every test file belongs to exactly one group; diagnostic hooks are shared and each spec retains its own compiled entry. `METAREF_TEST_ENTRIES` still selects a focused directory, and `METAREF_TEST_MONOLITHIC=1` restores a shared-profile run for cross-suite diagnosis. The test configuration disables automatic devtools and Windows window-occlusion tracking so an occluded window can still paint native popups. These are fixture settings, not production preferences.

## Architecture

### Five-Layer Microkernel Architecture (Aligned with Zotero BridgeFlow)

MetaFlow adopts the same unidirectional five-layer architecture as `Zotero-BridgeFlow`, guarded by 30 automated checks in `scripts/architecture-guard.mjs`:

1. **Bootstrap & Entry (`addon/bootstrap.js`, `src/index.ts`, `src/addon.ts`, `src/hooks.ts`, `src/api.ts`, `src/rule-catalog.ts`)**: `Addon` instantiates `PluginKernel`, `ServiceContainer`, domain modules, and `BridgeModule`s (`item-sync`, `automatic-ingest`). `src/hooks.ts` delegates Zotero lifecycle callbacks (`onStartup`, `onMainWindowLoad`, `onMainWindowUnload`, `onShutdown`, `onNotify`, `onRefreshJournal`) to the kernel and domain ports.
2. **Microkernel (`src/kernel/`)**: Zero external domain/service dependencies. Houses `PluginKernel` (with `revive()` and concurrent window load deduplication), `DisposableStack` / `AsyncDisposableStack`, `TypedEventBus` (`MetaFlowEventMap`), `DomainPortRegistry`, `CommandRegistry`, `NativeRuntime` (WeakMap-safe prototype patch chains), `UnifiedNotifierHub`, and `UnifiedPrefService` / `observeHostPrefs()`.
3. **Shared Services & Host Anti-Corruption Layer (`src/services/`, `src/utils/`)**: Houses `CacheCoordinatorService`, `ServiceContainer`, `notifier.ts`, `src/services/host/` (`host-capabilities.ts`, `collection-tree-adapter.ts`, `preference-pane-adapter.ts`), `src/services/lint/` (`rule-base.ts`, `rule-registry.ts`, `runner.ts` + `runner/*`, `reporter.ts`, `progress-ui.ts`, `completion-notice.ts`, `batch-feedback.ts`, `batch-undo.ts`), `src/services/metadata/`, `src/services/journals/`, `src/services/preferences/` (`preference-defaults.ts`, `subsystems.ts`, `prefs.ts`), and `src/services/duplicates/non-duplicates.ts`. All host prototype patches and internal property accesses are fenced inside `src/services/host/` and verified via `pnpm run smoke:host` and `pnpm run smoke:launch`.
4. **Isolated Domains (`src/domains/`) & Workflows (`src/workflows/`)**: Eight cohesive domain packages plus runtime workflow orchestration (`workflows/planning`, `workflows/execution`, `workflows/automatic`):
   - `src/domains/metadata-normalization/`: local offline field normalization rules.
   - `src/domains/metadata-enrichment/`: remote identifier and web enrichment rules.
   - `src/domains/journal-insights/`: `journal-pane/*`, `item-tree.ts`, and journal metric lookup rules.
   - `src/domains/duplicate-management/`: `review/*`, `duplicate-stats.ts`, `native-duplicate-pane.ts`, and `duplicate-settings.ts`.
   - `src/domains/item-governance/`: attachment role/renaming, item type, entity, and library maintenance commands.
   - `src/domains/editing-tools/`: editing commands and CSL tools.
   - `src/domains/workspace-ui/`: preferences pane controllers (`preference.ts`, `settings-*.ts`, `workflow-settings.ts`, `custom-data-settings.ts`, `journal-database-settings.ts`, `tool-center.ts`), `menu.ts`, `shortcuts.ts`, `rich-text.ts`, `title-editor.ts`, `item-info-row.ts`, `tldr-migration.ts`, and `actions-pane*.ts`.
   - `src/domains/data-maintenance/`: cache cleanup, directory and path reset, and audit UI.
     Cross-domain direct imports are strictly forbidden (`0` allowed); rules are assembled centrally in `src/rule-catalog.ts` (see `docs/subsystems.md`).
5. **Pure Bridges (`src/bridges/`)**: `ItemSyncBridge` and `AutomaticIngestBridge` depend exclusively on `src/kernel/` and `src/services/`, coordinating cross-domain reactions via `DomainPortRegistry` and `TypedEventBus` with `requires` domain lifecycle coupling.

### Lifecycle: Bootstrap → sandbox globals → hooks

1. `addon/bootstrap.js` is the XPCOM bootstrap. On startup it loads the bundled script `content/scripts/metaref.js` (from `src/index.ts` via esbuild) into a sandbox `ctx` that also acts as `_globalThis`.
2. `src/index.ts` bootstraps globals (`Zotero`, `ztoolkit`, `addon`) and instantiates the `Addon` class (`src/addon.ts`), which holds shared `data` and the singleton `LintRunner`.
3. `src/hooks.ts` implements Zotero lifecycle hooks (`onStartup`, `onMainWindowLoad`, `onNotify`, `onShortcuts`, `onLintInBatch`, etc.). `onNotify` auto-lints newly added items when pref `lint.onAdded` is set.
4. `src/addon.ts` holds shared `data` (config, env, ztoolkit, locale, prefs window, dialogs), lifecycle `hooks`, small public `api`, and the `LintRunner`.
5. UI registration lives across `src/domains/` and `src/services/`: `domains/workspace-ui/menu.ts` (context menus), `domains/journal-insights/item-tree.ts` (extra columns), `domains/workspace-ui/rich-text.ts` (title rich-text toolbar), `domains/workspace-ui/preference.ts`, `domains/workspace-ui/shortcuts.ts`, `services/notifier.ts`.
6. Reused browser/Zotero globals (`Zotero`, `ztoolkit`, `rootURI`, `__env__`, `_globalThis`) are ambient — see `typings/`.

Prefer changing behavior through rules/runner/hooks rather than bootstrap.

### Rule system (the core abstraction)

Everything the plugin does is expressed as a **Rule**. Standard/tool rules live across `src/domains/{metadata-normalization,metadata-enrichment,journal-insights,duplicate-management,item-governance,editing-tools}/rules/` (assembled by `src/rule-catalog.ts`) and are defined with `defineRule()` from `src/services/lint/rule-base.ts`. A rule declares:

- `id` — kebab-case, following `<category>-<target>-<attribute>` (see CONTRIBUTING.md for the naming taxonomy). `category` ∈ `no` | `require` | `correct` | `tool`.
- `scope` — `"item"` (operates on whole item) or `"field"` (operates on one field; requires `targetItemField`). `"tag"`/`"attachment"` are declared but unimplemented.
- `category`: `"rule"` (default) or `"tool"`. `category: "tool"` rules are user-invoked utilities (never auto-run); standard rules are toggleable via preferences and can run automatically.
- `targetItemTypes` / `ignoreItemTypes` — restrict which Zotero item types the rule applies to.
- `apply({ item, options, debug, report })` — the handler. Mutate the item with `item.setField(...)`; the runner calls `item.saveTx()` once after all rules run. Call `report({ level, message, action })` to surface a finding in the results dialog.
- `prepare({ items, debug })` — optional; runs once before the batch, returns `options` passed to every `apply` call. Returning `false` skips the rule entirely (used e.g. to abort when a dialog is cancelled).
- `cooldown` — min ms between executions; `defineRule` wraps `apply` in `withThrottle` to rate-limit external API calls.

### Rule registration

`src/rule-catalog.ts` holds the `register` array — **order in this array is execution order** — and registers it into `src/services/lint/rule-registry.ts` (`Rules`). The `Rules` class exposes `getAll()`, `getStandard()` (non-tool), `getEnabledStandard()` (filtered by `getPref('rule.${id}')`), `getTool()`, `getByID()`, `getByType()`. To add a rule: implement it in the matching domain `rules/` folder, import + add it to `register` at the correct position in `src/rule-catalog.ts`, then add prefs in `addon/prefs.js` + `src/services/preferences/preference-defaults.ts` and l10n in `addon/locale/**/rules.ftl` as needed.

Rule IDs are the source of truth for the `ID` type: `zotero-plugin.config.ts`'s `build:bundle` hook imports the registered rules and generates `typings/rules.d.ts` (an `ID` union of all rule ids) at build time. New rules won't be in the `ID` type until a build regenerates that file (`defineRule` accepts a `string` id to suppress the type error meanwhile).

### Runner

`src/services/lint/runner.ts` (`LintRunner`) owns the serial queue, bounded batch workers, owner cancellation and shutdown. Its layers live in `src/services/lint/runner/`:

- `state.ts` (`RunnerState`): batch state, cancellation signals, progress, result aggregation, history and cache cleanup.
- `execution.ts` (`RuleExecution`): applicability, preparation, per-item execution and rule-level mutation rollback.
- `persistence.ts` (`BatchPersistence`): transaction save, snapshot rebasing, individual retries and failed-save recovery.
- `types.ts`: shared result and statistics contracts. `BatchResult` remains re-exported by `runner.ts` for existing callers.

The inheritance chain is `RunnerState` → `RuleExecution` → `BatchPersistence` → `LintRunner`. Domain methods use protected state; public entry points remain on `LintRunner`. `runner/architecture.test.ts` enforces the 360-line ceiling for these modules, prevents method shadowing across layers, and checks that only the first source-template settings card is open. Existing runner behavior tests cover queueing, cancellation, rollback and save conflicts. Other historical oversized modules remain separate incremental work.

Credential-bearing requests must use `credential-request.ts` through `http-transport.ts`: the native HTTP logger does not reliably redact `secretKey`. Import the privileged XMLHttpRequest constructor using the same public Gecko mechanism as Zotero itself; do not patch the host logger or expose query strings in errors. Unit/service fixtures replace the transport, while `credential-transport.spec.ts` exercises the real transport. `api.testing` is unavailable in production. Keep loopback fixtures alive until the scaffold test process exits, because `Test.run()` returns after launch.

Entry points into a batch run go through `addon.hooks.onLintInBatch(ruleIDs, items)` in `hooks.ts`.

Write eligibility comes from `src/utils/item-write-policy.ts`: reject both `deleted` and `inTrash`, and require `item.isEditable()`. Check again after asynchronous work and inside the persistence boundary. A rule mutation journal owns only that rule's writes; recovery must preserve intervening user edits. Child-note saves and attachment file operations have their own boundaries and are not implicitly rolled back with the parent batch.

`AutomaticItems.cancelPending()` clears buffered imports; shutdown must also await `drain()` after cancelling active runner/core work and before flushing persistence. DOM observers are owned by `DocumentObservers` per document. Preference observers share the pane's AbortSignal, resynchronize from authoritative preference values and notify domain dependencies through `metaref-preferences-synced`. Use Promise microtasks in the plugin sandbox; do not assume the window's global `queueMicrotask` is available.

TLDR parsing is in `tldr-content.ts`, writes/backfill in `tldr.ts`, and legacy Extra migration in `tldr-migration.ts`. Remove old Extra text only after the note is durable and the source is still unchanged. Native translation/document adapters use `runTranslationOperation` for a 15-second waiting bound and cooperative cancellation; this does not guarantee physical cancellation of host I/O already issued.

### Dual-pipeline architecture: Local offline check & repair vs. Online metadata update

MetaFlow strictly decouples its core processing into two independent pipelines with zero cross-contamination:

1. **「检查并修复元数据」（Check & Repair Metadata / Local Pipeline）**:
   - **Zero-Network Guarantee**: 100% offline execution using local algorithms, regex, and built-in dictionary databases. Absolutely no HTTP/HTTPS, DNS lookups, or external API calls are allowed. Must execute instantly and reliably in offline environments or air-gapped networks.
   - **Included Capabilities**: Title case/sentence case normalization, punctuation and trailing period cleaning, chemical/molecular subscript formatting, author name & pinyin validation, publication/journal ISO 4 offline abbreviation deduction (via built-in `data/` assets), date parsing, extra field sorting, local duplicate detection, and attachment role decoupling with safe renaming (ZotAssets: Manuscript vs. SI).
   - **Implementation**: Managed via `addon.hooks.onLintInBatch("standard", items)` and `runCoreWorkflow("check")`. Any rule historically carrying remote network branches (e.g. `require-doi`, `correct-doi-long` defined in `REMOTE_STANDARD_RULES`) is strictly filtered out of local execution and replaced with pure local regex guards (`localDOICheck`).

2. **「更新元数据」（Update Metadata / Online Pipeline）**:
   - **Centralized Network Hub**: All external network requests, online API calls, and remote academic data enhancements must reside exclusively in this pipeline.
   - **Included Capabilities**: Official Crossref bibliographic synchronization, arXiv preprint publication status detection & formal journal migration, Semantic Scholar TL;DR (撷论) & citation count retrieval, EasyScholar 61-dimension journal ranking & impact factor fetching, web snapshot academic revival, and ShortDOI remote resolution.
   - **Implementation**: Governed via `tool-update-metadata` / `tool-update-easyscholar` and `runCoreWorkflow("update")`. Uses `MetadataService` (`services/base-service.ts`) with strict `AbortSignal` timeout limits, retry backoff, persistent local caching, and cooperative batch cancellation. Fails gracefully without corrupting or deleting existing local metadata.

3. **User Preference Controls**:
   - Both pipelines and all individual atomic rules/services must provide independent, explicit toggle switches in the preferences window (`addon/content/preferences.xhtml`).
   - The plugin must never perform silent or unsolicited network requests without explicit user activation.

### Journal pane and item value refresh

`src/domains/journal-insights/journal-pane/` separates lifecycle/refresh orchestration (`index.ts`), index and ranking cards (`cards.ts`), sharing (`share-button.ts`), and section-local public item resolution (`section-context.ts`), while shared preprint/snapshot predicates live in `src/services/metadata/preprint-status.ts`. An architecture test guards the 360-line ceiling for these modules. Async card completion checks both its render token and the current connected section's item.

Use `redrawItemValues()` from `src/utils/item-value-refresh.ts` for changed journal/index/TL;DR values: it invalidates the native row cache in every open main window and sends a public `redraw/item` notification. Do not call `ItemTreeManager.refreshColumns()` for value-only changes: Zotero 10 rebuilds columns and can restore a selection captured before a concurrent user selection. Real column additions/removals still use the native column registration API. Native tests that change many column definitions must finish their schema-refresh setup before simulating item selection, without assigning host private fields.

### Metadata update services

`src/services/metadata/tool-update-metadata/` implements metadata fetching from external APIs (`ArxivService`, `IdentifiersTranslateService`, `CrossrefService`, `ItemTranslateService`, `OpenAlexService`, `SemanticScholarService`, `URLTranslateService`). Each API is a `MetadataService` (`services/base-service.ts`, defined with `defineService`) with `shouldApply` / `updateIdentifiers` / `fetch` / `transform` methods. `getOrderedMetadataServices()` dynamically prioritizes `SemanticScholarService` when an API key is configured, and falls back to native Zotero Translators, Crossref, and OpenAlex for keyless bibliographic completion.

### Performance, caching, and resource governance standards

- **Shared Host Primitives**: Always use `createAbortController()` and `runWithDeadline()` from `src/utils/rule-execution.ts`, `parseXMLDocument()` from `src/utils/str.ts`, `parseResponseJSON()` from `src/utils/http.ts`, and `readIntPref()` from `src/utils/prefs.ts` instead of duplicating host lookups or parsers.
- **Batch Signature & Snapshot Reuse**: `LintRunner` precomputes `batchRuleSig` once per batch and passes `precomputedJSON` (`baseline = item.toJSON()`) to `computeItemLintSignature()`. `ItemMutationJournal` reuses consecutive post-write snapshots within the same synchronous tick. Any external item modification (`modify`/`delete`/`trash` in `onNotify`) or preference update (`onPrefsEvent`) must invalidate item fingerprints (`invalidateItemLintFingerprint`) or bump the revision (`bumpLintPrefsRevision`).
- **Virtual Table (`ItemTree`) $O(1)$ Scroll Path**: Column `dataProvider` callbacks in `src/domains/journal-insights/item-tree.ts` execute synchronously on every scroll frame. They must rely on `WeakMap<Zotero.Item, ...>` memoizers (`cachedJournalInsights`, merged `rankingCache` keyed by `getJournalRankingIndexRevision()`, and `extractTLDRFromItem` keyed by `extra` and child-note version/length fingerprints) and precompiled module-level lookup tables (`ESI_CATEGORY_LOOKUP`, `SPECIAL_WORDS_MAP`, `COMPOUND_SURNAMES`, `INTER_FORMULA_SPACE_RE`, `COLLATOR`). Never construct `Map`/`Set`/`RegExp`/`Intl.Collator` inside per-item `apply()` or `dataProvider()` calls.
- **Categorized Cache Taxonomy & Event Audit Trail**: All persistent caches live in `metaflowCacheDirectory()` (`api-cache.json`, `journal-rankings.json`, `operation-history.json`, and `cache-audit.json`) with `validateCustomCacheDirectory` blocking Zotero `DataDirectory.dir` and `storage/`, `cache-io.ts` distinguishing `missing` / `io-error` / `oversized` / `corrupt` with quarantine & `.bak` recovery, `cache-hygiene.ts` sweeping stale owned `.tmp` / expired `.corrupt-*` artifacts, and `cache-audit.ts` recording whitelist-sanitized governance events (`cache:audit-recorded`). See [`docs/cache-governance-and-audit-spec.md`](docs/cache-governance-and-audit-spec.md).

### Built-in data

Large reference datasets (journal abbreviations, conference abbreviations, university→place map, ISO language maps) live in `data/` and are bundled as assets (see `zotero-plugin.config.ts` `build.assets`). At runtime they are loaded lazily and cached via `src/utils/data-loader.ts` (`DataLoader.load(key, ...)`), resolving paths under `${rootURI}data/...`. Immutable built-in data and indexes survive batches; custom-file caches are cleared after each batch. Explicit database reload clears the full cache. Regenerate these files with `pnpm update-data`, not by hand.

## Conventions

### Preferences UI hierarchy and edge distance specification (三级层级与边缘距离规范)

All preference cards in `addon/content/preferences.xhtml` and `addon/content/preferences.css` follow the workspace-wide 3-level alignment standard based on `16px` card horizontal padding:

- **Level 1 (一级)**: Card headings (`.metaref-card-heading` / `summary`) and top overview text (`.metaref-collapsible-card > p`) start at **`16px`** from the card outer border.
- **Level 2 (二级)**: Main option checkbox/radio icons start at **`16px`** from the card outer border; option text starts at **`40px`** (`16px + 16px icon + 8px gap`), establishing the **40px vertical alignment guide line**.
- **Level 3 (三级)**: Sub-headings (e.g. `元数据来源优先级`), subordinate descriptions (`description`, `.metaref-pref-description`), and sub-checkbox/radio icons (`#metaref-metadata-source-priority-container`, `.indented-pref`, `#metaref-tldr-options`) MUST align their left edges at **`40px`** from the card outer border (`margin-inline-start: 24px`), **flush with Level 2 text**. Sub-control text labels start at **`64px`** (`40px + 16px + 8px`).
- **Nested Service Cards (嵌套服务配置子卡片)**: Inner horizontal padding is strictly **`padding: 12px 16px;`** (outer border at `16px`, inner text at `32px` from outer card border); arbitrary paddings such as `10px 14px` are prohibited.

- ESLint config is `@antfu/eslint-config` + `@zotero-plugin/eslint-config` (double quotes, semicolons — see `eslint.config.mjs`). `autocorrect` fixes CJK/Latin spacing in text. Both run on staged files via husky + lint-staged.
- Preference keys follow `rule.${id}.option-name`; read with `getPref` from `src/utils/prefs.ts`.
- Fluent (l10n) message IDs: rule name `rule-${id}`, option `rule-${id}-option-${name}`, menu items `rule-${id}-menu-item` / `rule-${id}-menu-field`. Files in `addon/locale/{en-US,zh-CN}/`.
- Commits: Conventional Commits (e.g. `feat:`, `fix:`, `chore(deps):`,
  `refactor:`, `ci:`). Scopes are used (e.g. `fix(notify):`).
- Some source comments and commit history are in Chinese; keep new user-facing strings in the l10n files rather than hardcoding.
- Try not to remove the existing comments; only add comments that you truly believe are necessary for clarification.
- Reduce the use of defensive code, and only use `try` blocks when absolutely necessary.
