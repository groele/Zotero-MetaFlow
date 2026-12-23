# Zotero MetaFlow

**Metadata governance, journal insights, and publication timeline analytics platform for Zotero 10–12.**

[简体中文](README.md) · [English](README.en.md)

[![Version](https://img.shields.io/badge/version-19.9.0-2f6fed?style=flat-square)](docs/CURRENT-STATUS.md)
[![Zotero](https://img.shields.io/badge/Zotero-10.0--12.*-0ea598?style=flat-square)](https://www.zotero.org/)
[![Tests](https://img.shields.io/badge/tests-1284%20unit%20%7C%2030%20guards-10b981?style=flat-square)](docs/CURRENT-STATUS.md)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-f59e0b?style=flat-square)](LICENSE)

> **v19.0.0 Major Release**: Establishes MetaFlow's five signature original modules—Publication Timeline Analytics, Journal Insights & Integrity Checks, Meta Health & Actions Workbench, Attachment/SI Hygiene, and a Five-Layer Zero-Network Microkernel—complete with columnar PDF history pairing, 120 KB pre-References tail scanning, one-click 2x PNG overview copy, three-tier cycle column fallbacks, and a 90-day / 64 MiB tiered cache.

[Original Core Modules](#original-modules) · [Dual Pipelines](#pipelines) · [Full Feature Matrix](#features) · [Quick Start](#quick-start) · [Installation](#installation) · [Compatibility](#architecture) · [Development](#development) · [FAQ](#faq) · [Flow Series](#series) · [Credits & License](#license)

---

Expand Item history in the actions pane for the latest recorded operation, last save and fields involved. The local operation log retains no titles, field values or error messages. History respects retention settings and covers up to 50 items per batch, prioritizing changes and messages. No record does not imply the paper was never processed. Disable cross-batch summaries independently in settings.

Optional quiet processing skips progress for tasks under 850 ms and dismisses clean results. Warnings, errors, cancellations and sensitive changes still surface.

In Zotero 11, the batch report can select flagged items in separate library tabs, one per library. The original tab keeps its search and selection. Disable this shortcut in batch feedback settings. Sentence case now defaults to Ctrl+Alt+T (Cmd+Option+T on macOS), leaving the native new library tab shortcut free. Existing custom bindings remain unchanged.

Scientific title terms · Optionally restore materials notation and personal terms during sentence casing. The CSV file remains the final override.

The metadata actions pane includes an expandable last-batch summary for the current item, with a link to the full batch report.

## Why Zotero MetaFlow

Beyond fixing messy imported titles, broken chemical formulas, reversed author names, and duplicate records, researchers often need to evaluate journal review turnaround, spot retracted papers, organize manuscript/SI attachments, and audit library health directly inside Zotero.

Built on a modern Zotero 10–12 architecture, Zotero MetaFlow unites **6 independently toggleable subsystems**, **80 governance rules**, and **30 architecture guards** inside one microkernel—turning a local Zotero library into a quantifiable, auditable, decision-ready research workspace.

---

<a id="original-modules"></a>

## Original Core Modules

These five modules are original capabilities designed and evolved specifically within Zotero MetaFlow:

### 1. Publication Timeline Analytics & Extraction Engine

Built end-to-end to answer _"how fast does this journal actually review and publish?"_ using your own Zotero library:

- **Multi-Source Priority Merging**:
  - Merges **Received, Revisions, Accepted, Online First, and Published** milestones in strict priority order: `Manual Override > PDF Front Pages > PDF Back-Matter Tail > Fulltext Index > Crossref Assertions > Item Dates`.
  - **120 KB Tail Scan & Bibliography Isolation**: Reads the trailing 120 KB of PDFs on demand and isolates back-matter before `References` so `Author Information` / `Notes` dates are captured cleanly without bibliography truncation or false positives from cited titles.
  - **Columnar History Table Pairing**: Automatically pairs 2-column history blocks extracted column-by-column by PDF.js (common in ACS journals) so `Published` never steals the `Received` date; supports IEEE, RSC, APS, Nature, Elsevier, Wiley phrasings plus hyphenated and dotted date formats.
  - **Auditable Evidence & Force Re-Extract**: Preserves source labels and snippets for inline inspection, manual correction/undo, and cache-bypassing manual or batch re-extraction.
- **Interactive Publication Timeline Dashboard (Dedicated Tab)**:
  - Open from the main toolbar or by clicking the journal cycle median in the sidebar.
  - Browse by **Publisher Group** or **Journal** (DOI-deduplicated), explore **cycle histograms & box plots, stage breakdowns, submission calendar forecasts, monthly/weekday patterns, annual trends, multi-journal comparisons, and an interactive audit drawer**.
  - **One-click 2x PNG overview copy to clipboard**, Markdown summary copy, HTML report export, and UTF-8 BOM audit CSV export.
- **Sortable Item Tree Cycle Column**:
  - Displays exact received-to-accepted days (e.g., `42 d`), and automatically falls back to received-to-online/published or online-to-published spans when a journal omits acceptance dates (default muted `153 d*`, customizable in Settings as `153 d*`, `~153 d`, `153 d`, or hidden). Received-to-online/published spans also feed into journal medians and analytics.

### 2. Journal Insights & Scholarly Integrity Sidebar

A compact, high-signal right-hand item pane for evaluating publication venues without leaving Zotero:

- **Library Cycle Median Shortcut**: Highlights your library's median review turnaround for the current journal on the first row with one-click navigation into that journal's dashboard view.
- **Offline + Online Indexing**: Bundles offline **ESI discipline** and **Nature Index** lookup tables (instant zero-network matching) alongside EasyScholar JCR quartiles, CAS partitions, Impact Factor, and CCF ratings.
- **Editorial Notices & Reproducibility**: Surfaces Crossref **retractions, expressions of concern, and corrections**, plus optional FORRT FLoRA replication status checks.
- **One-Click Shareable Metric Cards**: Copies a crisp PNG metric card directly to the clipboard or opens a preview dialog for saving or plain-text copying.

### 3. Meta Health Column & Actions Workbench

Brings daily metadata hygiene directly into your reading workflow:

- **$O(1)$ Meta Health Column**: Color-codes retracted, error, warning, suggestion, and healthy items directly in Zotero's main item list.
- **Actions Sidebar Pane**: Combines offline **Check & Repair** and online **Update Metadata** triggers with an expandable **defect drawer** (per-issue fixes) and **single-item Undo**.
- **Quick-Action Chips**: One-click chips for **Supplementary Information**, **Publication Timeline**, and **Attachment Hygiene** with inline structured report drawers.

### 4. Attachment Hygiene & Supplementary Information (SI)

Solves multi-PDF clutter common in chemistry, materials science, and life sciences:

- **Offline Role Classification & Safe Renaming**: Separates **Main Manuscripts** from **Supplementary Information (SI)**, renames local stored files with cross-platform safe templates, and normalizes item tree titles (auto-apply or preview mode; never trashes attachments or renames linked files).
- **Open SI Discovery**: Resolves DOI-linked supplementary packages (e.g., Figshare) while isolating unrelated datasets and validating archive safety.

### 5. Five-Layer Microkernel & Tiered Cache Governance

Engineered for long-term Zotero 10–12 maintainability, safety, and auditability:

- **Five-Layer Unidirectional Microkernel**: `Bootstrap → Microkernel → Shared Services & Host ACL → Isolated Domains / Workflows → Pure Bridges`, with zero cross-domain direct imports and all host patches fenced under `src/services/host/`.
- **30 Automated Architecture Guards**: Enforces the 360-line file ceiling, strict TypeScript (`tsc --noEmit`), zero retired Gecko APIs, en-US/zh-CN Fluent parity, preference grid alignment, zero-network standard rules, and deterministic XPI hashes.
- **90-Day / 64 MiB Tiered Cache & Redacted Credentials**: Defaults to 90-day TTL (configurable up to 3,650 days), 64 MiB / 10,000-entry API cache, and 500 persisted history runs; credential-bearing requests use a privileged redacted transport (`credential-request.ts`), and custom cache paths block Zotero's `DataDirectory` and `storage/`.

---

<a id="pipelines"></a>

## Dual-Core Pipelines: Strictly Decoupled Offline & Online Flows

Every capability routes into one of two isolated pipelines with independent preference switches. MetaFlow never makes silent or unsolicited network requests.

| Pipeline                       | Entry Point             | Network Policy                                         | Scope                                                                                                                                                                                                                                     |
| :----------------------------- | :---------------------- | :----------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Local Offline Governance**   | Check & Repair Metadata | **100% zero-network**, airplane-mode safe              | Title casing & chemical formulas, author name & pinyin normalization, abstract cleanup, DOI/ISSN/page standardization, offline ISO 4 abbreviations, offline ESI/Nature Index, Manuscript/SI attachment hygiene, native bulk deduplication |
| **Online Academic Enrichment** | Update Metadata / Tools | **Centralized**, opt-in, redacted credential transport | Crossref / OpenAlex / Semantic Scholar / DataCite / Europe PMC enrichment, EasyScholar rankings, preprint conversion, web snapshot reviver, TL;DR takeaways, editorial notice & replication checks, SI lookup                             |

---

<a id="features"></a>

## Core Foundation Capabilities

Alongside the five original modules above, MetaFlow provides a comprehensive foundation suite:

- **80 governance rules**: Sentence/Title Case conversion, chemical formula and gene symbol protection (CO₂, MoS₂, mRNA, pH), abstract de-hyphenation, configurable author name styles with overwrite protection, URL tracking-parameter stripping, ISSN/ISBN validation, submission style presets (GB/T 7714, IEEE/ACM, Nature/Science, APA 7, Vancouver), and lossless bulk item-type conversion.
- **Offline ISO 4 Abbreviation Engine**: Backed by curated JabRef datasets and an LTWA stemmer for offline journal title and abbreviation normalization.
- **Preprint Conversion & Web Snapshot Reviver**: Upgrades arXiv/bioRxiv/medRxiv preprints in-place or as linked items while preserving PDFs, annotations, notes, and tags; revives clipped webpages into structured journal articles.
- **Semantic Scholar TL;DR**: On-demand single-sentence takeaways written to child notes and custom columns.
- **Native Lossless Bulk Deduplication**: Integrates into Zotero's **Duplicate Items** view with configurable master-item strategies, preserving all attachments, annotations, notes, tags, collections, and native Undo.
- **Visual Diff & Rollback**: Before/after review dialogs with per-field revert and batch undo.

---

<a id="quick-start"></a>

## Quick Start

1. **Inspect journal standing & cycle**: Select any journal article to view rankings and the library cycle median in the **Zotero MetaFlow Journal Insights** pane; click the median or toolbar icon to open the timeline dashboard.
2. **Clean offline**: Right-click selected items and choose **Zotero MetaFlow → Check & Repair Metadata**.
3. **Enrich online**: Right-click and choose **Zotero MetaFlow → Update Metadata** to run enabled online providers.
4. **Extract timelines & audit attachments**: Use the quick-action chips in the **Zotero MetaFlow Actions** sidebar pane.
5. **Merge duplicates**: Open Zotero's **Duplicate Items** view and trigger the top-bar bulk merge action.

---

<a id="installation"></a>

## Installation & Auto-Update

1. Download **zotero-metaflow.xpi** from the [latest GitHub release](https://github.com/groele/Zotero-MetaFlow/releases/latest). The [local candidate](dist/zotero-metaflow.xpi) has a separate [verification record](docs/CURRENT-STATUS.md).
2. In Zotero, open **Tools → Plugins**.
3. Click the gear icon and choose **Install Add-on From File…**, then select the downloaded `.xpi`.
4. Automatic update checks are configured via [update.json](update.json).

---

<a id="architecture"></a>

## Compatibility & Runtime

| Item            | Details                                                                                                |
| :-------------- | :----------------------------------------------------------------------------------------------------- |
| **Zotero Host** | Declared **10.0 – 12.*** (developed on Zotero 10, forward-compatible with Zotero 11 / 12 & Gecko 153+) |
| **Platforms**   | Windows 10/11, macOS, Linux                                                                            |
| **Version**     | **v19.9.0** · See [Current Status & Verification Matrix](docs/CURRENT-STATUS.md)                       |
| **Toolchain**   | Node.js 22+ · pnpm 12.3.4 · TypeScript 6 · esbuild (`minify: false` for auditability)                  |

---

<a id="development"></a>

## Build & Verification

```bash
pnpm install              # Install dependencies
pnpm build                # Typecheck + production bundle + deterministic XPI + 30 architecture guards
pnpm test:unit            # Run 1284 Vitest unit tests
pnpm run guard            # Run 30 architecture guards
pnpm run smoke:host       # Verify real Zotero omni.ja host contracts
pnpm run audit:dist       # Audit XPI contents and dependency boundaries
```

---

<a id="faq"></a>

## FAQ

<details>
<summary><b>Why are JCR / CAS / IF metrics not shown in the sidebar?</b></summary>

Ensure the item has a publication title or DOI, and configure your EasyScholar key under **Settings → Zotero MetaFlow → Journal Rankings**. ESI and Nature Index resolve offline from bundled datasets.
</details>

<details>
<summary><b>Why do some items show <code>153 d*</code> in the cycle column?</b></summary>

Some journals omit Accepted dates and publish only Received + Online/Published (or Online + Published) dates. A muted `*` value displays the fallback span with an explanatory tooltip, and received-to-online/published spans participate in journal analytics. Customize the style (`153 d*`, `~153 d`, `153 d`, or hidden) and muted color under **Settings → Zotero MetaFlow → Publication timeline**.
</details>

<details>
<summary><b>Why do previously missed ACS Nano PDFs now extract dates on Re-extract?</b></summary>

v19.0.0 adds a 120 KB PDF back-matter scan with pre-References isolation and columnar history block pairing, and manual or batch Re-extract actions bypass stale cache entries and refresh the item list column immediately.
</details>

<details>
<summary><b>Does bulk deduplication delete PDFs or notes?</b></summary>

No. It delegates to Zotero's native transactional merge engine, transferring all attachments, annotations, notes, tags, and collections to the master item with Undo support.
</details>

---

<a id="series"></a>

## Zotero Flow Series

Zotero MetaFlow works standalone or alongside other plugins in the Zotero Flow Series:

| Plugin                                                               | Focus                                                                                |
| :------------------------------------------------------------------- | :----------------------------------------------------------------------------------- |
| [**Zotero MetaFlow**](https://github.com/groele/Zotero-MetaFlow)     | Metadata governance, journal insights, publication timeline analytics, deduplication |
| [**Zotero RefFlow**](https://github.com/groele/Zotero-RefFlow)       | Reference extraction, DOI resolution, and batch import                               |
| [**Zotero MindFlow**](https://github.com/groele/Zotero-MindFlow)     | Bidirectional notes and interactive knowledge graphs                                 |
| [**Zotero TaskFlow**](https://github.com/groele/Zotero-TaskFlow)     | Reading Kanban board, priority matrix, and Pomodoro timer                            |
| [**Zotero ViewFlow**](https://github.com/groele/Zotero-ViewFlow)     | Live sidebar CSL citation preview and one-click copy                                 |
| [**Zotero CiteFlow**](https://github.com/groele/Zotero-CiteFlow)     | Word citation tracking, drag-to-cite, and citation tag governance                    |
| [**Zotero PaperFlow**](https://github.com/groele/Zotero-PaperFlow)   | Manuscript submission tracking and peer-review management                            |
| [**Zotero BridgeFlow**](https://github.com/groele/Zotero-BridgeFlow) | Unified multi-tab research reading and writing workbench                             |

---

<a id="license"></a>

## Credits & License

Originally evolved from [northword/zotero-format-metadata](https://github.com/northword/zotero-format-metadata) and inspired by open-source community projects including [zoushucai/zotero-journalabbr](https://github.com/zoushucai/zotero-journalabbr), [redleafnew/zotero-updateifsE](https://github.com/redleafnew/zotero-updateifsE), [ChenglongMa/zoplicate](https://github.com/ChenglongMa/zoplicate), [AllanChain/zotero-arxiv-workflow](https://github.com/AllanChain/zotero-arxiv-workflow), [syt2/Zotero-TLDR](https://github.com/syt2/Zotero-TLDR), [Lyz-623/ZotAssets](https://github.com/Lyz-623/ZotAssets), [JabRef](https://github.com/JabRef/abbrv.jabref.org), and [abbreviso](https://github.com/marcocorvi/abbreviso).

See [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md), [NOTICE](NOTICE), and [THIRD_PARTY.md](THIRD_PARTY.md) for upstream copyright notices, dataset provenance, and licensing boundaries.

Licensed under **[AGPL-3.0-or-later](LICENSE)**. Zotero is a trademark of the Corporation for Digital Scholarship; this project is independently developed and maintained.
