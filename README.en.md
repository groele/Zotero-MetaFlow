# Zotero MetaFlow

**Metadata governance, journal insights, and publication timeline analytics for Zotero 10–12.**

[简体中文](README.md) · [English](README.en.md)

[![Version](https://img.shields.io/badge/version-18.8.2-2f6fed?style=flat-square)](docs/CURRENT-STATUS.md)
[![Zotero](https://img.shields.io/badge/Zotero-10.0--12.*-0ea598?style=flat-square)](https://www.zotero.org/)
[![Tests](https://img.shields.io/badge/tests-1107%20unit%20%7C%2030%20guards-10b981?style=flat-square)](docs/CURRENT-STATUS.md)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-f59e0b?style=flat-square)](LICENSE)

> **What's New in v18.8.2**: Refreshed the publication timeline dashboard and publisher/journal sidebar with a bright, airy visual system; removed the embedded timeline card from the Journal Insights item pane; added configurable received-to-online/published day fallback (`153 d*` by default) in the item tree column, total-cycle stats, and audit view when a journal omits an accepted date.

[Installation](#installation) · [Dual Pipelines](#pipelines) · [Core Features](#features) · [Quick Start](#quick-start) · [Architecture & Safety](#architecture) · [Development](#development) · [FAQ](#faq) · [Flow Series](#series) · [Credits & License](#license)

---

## Overview

References imported from bibliographic databases, preprint servers, or browser clippers frequently suffer from inconsistent title casing, broken chemical formulas, reversed author names, missing ISO 4 abbreviations, unranked journals, chaotic attachment filenames, and duplicate entries.

Zotero MetaFlow combines **80 governance rules**, **30 architecture guards**, an **offline ISO 4 abbreviation engine**, a **publication timeline analytics dashboard**, **Journal Insights**, **native lossless bulk deduplication**, and **attachment hygiene** in one cohesive extension built for Zotero 10–12.

---

<a id="pipelines"></a>

## Dual-Core Pipelines: Strictly Decoupled Offline & Online Flows

Every feature is routed into one of two isolated pipelines with independent preference switches. MetaFlow never makes silent or unsolicited network requests.

| Pipeline                       | Entry Point             | Network Policy                                         | Scope                                                                                                                                                                                                                           |
| :----------------------------- | :---------------------- | :----------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Local Offline Governance**   | Check & Repair Metadata | **100% zero-network**, airplane-mode safe              | Title casing & chemical formulas, author name & pinyin normalization, abstract cleanup, DOI/ISSN/page standardization, offline ISO 4 journal abbreviations, Manuscript/SI attachment hygiene, native bulk deduplication         |
| **Online Academic Enrichment** | Update Metadata / Tools | **Centralized**, opt-in, redacted credential transport | Crossref / OpenAlex / Semantic Scholar enrichment, EasyScholar journal rankings, arXiv/bioRxiv preprint conversion, web snapshot reviver, TL;DR takeaways, editorial notice & replication checks, supplementary material lookup |

---

<a id="features"></a>

## Core Features

### 1. Metadata Normalization & Offline ISO 4 Abbreviations

- **80 governance rules** covering Sentence/Title Case conversion, chemical formula and gene symbol protection (CO₂, MoS₂, mRNA, pH), abstract de-hyphenation, configurable author name styles (full names vs. initials with overwrite protection), URL tracking-parameter stripping, ISSN/ISBN validation, and lossless bulk item-type conversion.
- **Offline ISO 4 engine** backed by curated JabRef datasets and the LTWA stemmer — works without network access.
- **Visual Diff & Undo**: Before/After report dialogs with per-field revert and batch undo.

### 2. Publication Timeline Analytics & Extraction

- **Priority-based date merging**: Combines manual overrides, PDF front matter, full-text index, Crossref assertions, and item dates into auditable milestones (received, revisions, accepted, online, published) with inline evidence drawers.
- **Interactive Dashboard**: Open from the Zotero toolbar or by clicking the journal cycle median in the sidebar. Browse by **publisher group** or **journal** (deduplicated by DOI), explore cycle histograms, box plots, stage breakdowns, submission forecasts, annual trends, multi-journal comparisons, and audit records.
- **Item Tree Cycle Column**: Displays exact received-to-accepted days (e.g., `42 d`), and falls back to received-to-online/published days (default `153 d*`, customizable in Settings as `153 d*`, `~153 d`, `153 d`, or hidden) when a publisher omits an accepted date — preserving numeric sorting and contributing to journal cycle analytics.

### 3. Journal Insights Sidebar

- Displays JCR quartiles, CAS partitions, Impact Factor, CCF ratings, ESI subjects, and Nature Index status in the right-hand item pane.
- Highlights the library's **journal review cycle median** on the first row with one-click navigation into the analytics dashboard.
- Detects Crossref retraction, expression-of-concern, and correction notices, with one-click refresh and card sharing.

### 4. Preprint Conversion, Snapshot Reviver & Scholarly Enrichment

- **Preprint-to-Published**: Detects arXiv, bioRxiv, and medRxiv preprints and upgrades them in-place or as linked items while preserving all PDFs, annotations, notes, and tags.
- **Web Snapshot Reviver**: Upgrades bare clipped webpages into structured journal articles using URL and HTML metadata fingerprints, plus optional `HTTP Last-Modified` date recovery.
- **TL;DR & Reproducibility**: Fetches Semantic Scholar TL;DR takeaways into child notes and custom columns, and checks FORRT FLoRA replication status.

### 5. Native Lossless Bulk Deduplication

- Integrates directly into Zotero's native **Duplicate Items** view for one-click library-wide merging.
- Configurable master-item selection heuristics with full preservation of attachments, annotations, notes, tags, collections, and native Undo support.

### 6. Attachment Hygiene & Supplementary Information (SI)

- Classifies Main Manuscripts vs. Supplementary Information offline, applies cross-platform safe naming templates, and updates item tree titles (auto-apply or preview mode; never trashes files or renames linked files).
- Supports DOI-linked Figshare and open supplementary material discovery.

---

<a id="quick-start"></a>

## Quick Start

1. **Inspect journal standing & cycle**: Select any journal article to view rankings and the library cycle median in the **Zotero MetaFlow Journal Insights** pane; click the median or toolbar button to open the timeline dashboard.
2. **Clean offline**: Right-click selected items and choose **Zotero MetaFlow → Check & Repair Metadata**.
3. **Enrich online**: Right-click and choose **Zotero MetaFlow → Update Metadata** to run enabled online providers.
4. **Extract timelines & audit attachments**: Use the quick-action chips in the **Zotero MetaFlow Actions** sidebar pane.
5. **Merge duplicates**: Open Zotero's **Duplicate Items** view and trigger the top-bar bulk merge action.

---

<a id="installation"></a>

## Installation & Auto-Update

1. Download the latest release **[zotero-metaflow.xpi](https://github.com/groele/Zotero-MetaFlow/releases/download/v18.8.2/zotero-metaflow.xpi)** from [GitHub Releases](https://github.com/groele/Zotero-MetaFlow/releases) (do not download Source code ZIP).
2. In Zotero, open **Tools → Plugins**.
3. Click the gear icon and choose **Install Add-on From File…**, then select the downloaded `.xpi`.
4. Automatic update checks are configured via [update.json](update.json).

---

<a id="architecture"></a>

## Architecture & Safety

- **Five-Layer Microkernel**: `Bootstrap → Microkernel → Shared Services & Host ACL → Isolated Domains / Workflows → Pure Bridges`, with zero cross-domain direct imports and all host patches fenced inside `src/services/host/`.
- **30 architecture guards**: Enforces the 360-line file ceiling, strict TypeScript (`tsc --noEmit`), zero retired Gecko APIs, en-US/zh-CN Fluent parity, preference grid alignment, deterministic XPI timestamps/paths, and zero-drift version alignment.
- **Credential & Storage Safety**: Credential-bearing requests route through a privileged redacted transport (`credential-request.ts`); custom cache directories block Zotero's `DataDirectory` and `storage/`; write policies guard read-only and trashed items.

---

<a id="development"></a>

## Compatibility & Development

| Item            | Details                                                                                                |
| :-------------- | :----------------------------------------------------------------------------------------------------- |
| **Zotero Host** | Declared **10.0 – 12.*** (developed on Zotero 10, forward-compatible with Zotero 11 / 12 & Gecko 153+) |
| **Platforms**   | Windows 10/11, macOS, Linux                                                                            |
| **Version**     | **v18.8.2** · See [Current Status & Verification Matrix](docs/CURRENT-STATUS.md)                       |
| **Toolchain**   | Node.js 22+ · pnpm 12.3.4                                                                              |

```bash
pnpm install              # Install dependencies
pnpm build                # Typecheck + production bundle + deterministic XPI + 30 architecture guards
pnpm test:unit            # Run 1107 Vitest unit tests
pnpm run guard            # Run 30 architecture guards
pnpm run smoke:host       # Verify real Zotero omni.ja host contracts
pnpm run smoke:launch     # Isolated headless Zotero startup smoke test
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

Some journals (such as several Wiley titles) publish Received and Online/Published dates without an Accepted date. A muted `*` value shows the received-to-online/published span and also participates in journal cycle analytics. You can customize the list style (`153 d*`, `~153 d`, `153 d`, or hidden) in **Settings → Zotero MetaFlow → Publication timeline**.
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

Inspired by open-source community projects including [northword/zotero-format-metadata](https://github.com/northword/zotero-format-metadata), [zoushucai/zotero-journalabbr](https://github.com/zoushucai/zotero-journalabbr), [redleafnew/zotero-updateifsE](https://github.com/redleafnew/zotero-updateifsE), [ChenglongMa/zoplicate](https://github.com/ChenglongMa/zoplicate), [AllanChain/zotero-arxiv-workflow](https://github.com/AllanChain/zotero-arxiv-workflow), [syt2/Zotero-TLDR](https://github.com/syt2/Zotero-TLDR), [Lyz-623/ZotAssets](https://github.com/Lyz-623/ZotAssets), [JabRef](https://github.com/JabRef/abbrv.jabref.org), and [abbreviso](https://github.com/marcocorvi/abbreviso).

See [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md) for upstream credits and [THIRD_PARTY.md](THIRD_PARTY.md) for dataset provenance and licensing boundaries.

Licensed under **[AGPL-3.0-or-later](LICENSE)**. Zotero is a trademark of the Corporation for Digital Scholarship; this project is independently developed and maintained.
