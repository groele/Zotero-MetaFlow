# Zotero MetaFlow

[![Version](https://img.shields.io/badge/version-20.0.1-2f6fed?style=flat-square)](docs/CURRENT-STATUS.md)
[![Zotero Plugins grade](https://zoteroplugins.org/badge/zotero-metaflow.svg)](https://zoteroplugins.org/p/zotero-metaflow)
[![CI](https://github.com/groele/Zotero-MetaFlow/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/groele/Zotero-MetaFlow/actions/workflows/ci.yml)
[![Declared Zotero range](https://img.shields.io/badge/Zotero%20manifest-10.0--12.*-CC2936?style=flat-square)](#quick-start)
[![License: AGPL-3.0-or-later](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue?style=flat-square)](LICENSE)
[![Downloads](https://zoteroplugins.org/badge/zotero-metaflow/downloads.svg)](https://zoteroplugins.org/p/zotero-metaflow)

![Zotero MetaFlow · Clean records. Find supplements. Explore publication timelines.](docs/assets/cover-en-US.svg)

[简体中文](README.md) · **English** | [Download XPI](https://github.com/groele/Zotero-MetaFlow/releases/latest/download/zotero-metaflow.xpi) · [Release notes](https://github.com/groele/Zotero-MetaFlow/releases) · [Report an issue](https://github.com/groele/Zotero-MetaFlow/issues)

**A configurable research-library toolkit for Zotero.** Validate and normalize metadata, enrich records from scholarly services, retrieve supporting files, review duplicates and explore publication timelines and author activity without leaving your library.

MetaFlow connects the full literature workflow: **import → local repair → selective online enrichment → review → research analysis → submission checks.** It runs independently as part of the Zotero Flow series.

| Local-first                                          | Evidence-oriented                                               | Modular                                                              |
| ---------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------- |
| Check and repair metadata without external requests. | Inspect changes, date evidence and the papers behind analytics. | Enable seven subsystems independently and opt in to online services. |

## Contents

[Installation](#quick-start) · [Seven modules](#original-modules) · [Settings](#settings) · [Integrations](#features) · [Privacy and FAQ](#faq) · [Development and verification](#development) · [Flow ecosystem](#series) · [License](#license)

## Choose a workflow

| I want to…                                                    | Start here                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------ |
| Correct newly imported records and chemical formulas          | [Local repair](#pipelines)                                         |
| Complete bibliographic fields or locate the published version | [Online enrichment](#enrichment)                                   |
| Find SI, figures, tables and research datasets                | [Supplementary materials](#supplements)                            |
| Compare journals, metrics and time to acceptance              | [Journal insights](#journals) · [Publication timeline](#intervals) |
| Review duplicates, broken links and batch changes             | [Duplicate review and undo](#review)                               |
| Find active researchers in a field                            | [Author analytics](#authors)                                       |
| Prepare a manuscript's references                             | [Editing and preflight tools](#tools)                              |

<a id="installation"></a>
<a id="quick-start"></a>

## Installation and quick start

Journal analytics now links each interval to its eligible papers. In Authors, filter by identification evidence or inspect a byline, affiliation or year. Opening the author card reads local data only. Grouping leaves Zotero creator fields unchanged.

**[Release notes for 20.0.1](docs/releases/metaflow-v20.0.1.md)** Fixes a first-run issue on Unix that could block title edits and hide field locks and online previews.

Expand a profile in author statistics to browse local papers and request OpenAlex works on demand. Open the submission check from the item pane or the expanded Zotero MetaFlow context menu to review references offline. Preview online changes separately. The item pane offers field locks, a supplementary file inventory and verified filename recovery. Scheduled requests and article notice checks are off by default. [Settings and data handling](docs/publication-tracking.md)

<!-- release:begin -->

**[v20.0.1](https://github.com/groele/Zotero-MetaFlow/releases/tag/v20.0.1)** · [zotero-metaflow.xpi](https://github.com/groele/Zotero-MetaFlow/releases/download/v20.0.1/zotero-metaflow.xpi) · 3,642,541 bytes

Declared range · Zotero `10.0` – `12.*` · `metaflow@groele` · [Update feed](https://raw.githubusercontent.com/groele/Zotero-MetaFlow/main/dist/update.json)

<details>
<summary>Verify the installer</summary>

[SHA-256](https://github.com/groele/Zotero-MetaFlow/blob/v20.0.1/dist/SHA256SUMS.txt) · [SHA-512](https://github.com/groele/Zotero-MetaFlow/blob/v20.0.1/dist/verification.json)

```text
SHA-256  0d64d33f5ce72e4478da5816354f4cf775013534ff1b138d50c4a5994f9c3767
SHA-512  bc7e92adc96ae60bb92b95df7fdf604d1cd3f5c78e9927261571f1bd28593adbb0dbda4084bf8caada761e51cf572c8297053d513140eb23d52d0d3faa4b68ae
```

PowerShell · `Get-FileHash ./zotero-metaflow.xpi -Algorithm SHA256`

macOS · `shasum -a 256 zotero-metaflow.xpi`

Linux · `sha256sum zotero-metaflow.xpi`

</details>

<!-- release:end -->

1. Download the XPI above. Compare its SHA-256 with the value under **Verify the installer**. Stop if the values differ.
2. In Zotero, open **Tools → Plugins**, click the gear and choose **Install Plugin From File**. Select the XPI.
3. Choose your modules in **Settings → Zotero MetaFlow → Overview**. Run **Check & Fix** on a few papers and review the results before selecting a larger batch.
4. Choose **Update** to look up missing data. To fetch supplements during updates, enable that option under **Online update**.

### Compatibility and independent assessment

- Manifest declares Zotero 10.0–12.*. This is the declared range, not evidence that all platforms and releases have passed live tests. See the [version-specific verification record](docs/CURRENT-STATUS.md); Zotero 12 remains unverified in a real host.
- The independent Zotero Plugins Atlas assessed **v19.9.6 as A (Recommended)** on 25 December 2026. The dynamic badge at the top links to the latest version-specific assessment. The [developer checklist](https://zoteroplugins.org/developers/zotero-metaflow) distinguishes static code review from its own live Zotero 11 testing. This is not official Zotero certification.

<a id="original-modules"></a>

## Seven feature modules

| Module                             | Purpose                                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------- |
| [Local repair](#pipelines)         | Titles, author names, identifiers, dates, journal abbreviations and field checks    |
| [Online update](#enrichment)       | Metadata enrichment, preprints, identifiers, summaries, integrity and related files |
| [Journal insights](#journals)      | Journal identity, ESI, Nature Index and opt-in ranking data                         |
| [Duplicates](#review)              | Native and plugin review workflows, non-duplicate decisions and attachment hygiene  |
| [Publication timeline](#intervals) | Evidence-linked publication dates and journal interval analytics                    |
| [Authors](#authors)                | Name normalization, author disambiguation, author columns and annual heatmaps       |
| [Tools](#tools)                    | Rich-text editing, shortcuts, tags, library maintenance and submission checks       |

The item pane and settings shown below were captured in an isolated Zotero profile. Analytics charts use the plugin's own components with synthetic example data.

<a id="pipelines"></a>

### 01 Local metadata repair

<p align="center">
  <img src="docs/assets/actions-en-US.png" width="378" alt="Zotero item pane with the last check, batch changes, item-level undo and three shortcuts">
  <img src="docs/assets/journal-en-US.png" width="270" alt="Journal index matching Physical Review Letters by ISSN, with its ESI field and Nature Index status">
</p>

Here the journal pane identifies _Physical Review Letters_ by ISSN. The local ESI field and Nature Index match are visible even before any online ratings have been saved.

- **Check & Fix · Offline** Apply your rules for title case, author names, journal abbreviations and URLs. Check identifiers for formatting errors before processing a larger import.
- **Update · Online** Look up a paper by DOI or preprint identifier. Choose whether to include journal metrics, publication dates or supplementary files.
- **Review changes** Expand Last batch to inspect notices and edits. Check the values before choosing **Undo this item only**. [See the example](#review)

#### What happens to formulas and acronyms?

For this materials science example, enable sentence case and research-term protection, then add `NanoSIMS` to your personal vocabulary.

| Stage              | Paper title                                                    |
| ------------------ | -------------------------------------------------------------- |
| Imported           | Optical Properties of 2h-mos₂ and res2 by nanosims             |
| After local repair | Optical properties of **2H-MoS₂** and **ReS2** by **NanoSIMS** |

MetaFlow preserves the original subscript and restores capitalization for the crystal phase, element symbols and instrument name. This example comes from the [research-term tests](src/domains/metadata-normalization/rules/research-terms.test.ts).

- Normalize title and short-title case, punctuation, author names and pinyin; protect scientific names, acronyms and existing rich text.
- Check language, item type, DOI, volume, issue, pages and date formats; flag ambiguous values for review rather than inventing missing records.
- Resolve journal titles and ISO 4 abbreviations using bundled reference data and configurable rules.
- Use local repair during import or manually, with the enabled rules and preferences determining which fields are changed.

<a id="enrichment"></a>

### 02 Online metadata enrichment

Choose **Update** for missing or outdated fields. Querying external sources is separate from local repair.

- Resolve available bibliographic records and identifiers through Zotero translators, Crossref, arXiv and other configured scholarly services.
- Check whether a preprint or scholarly webpage has a published version. Select the metadata policy separately from the published-PDF policy; keep the original PDF and annotations alongside the published version when appropriate.
- Retrieve available TL;DR summaries, open-access and funding information, integrity notices and other supported data when enabled. These are lookup and review aids, not a guarantee that a record is complete or error-free.
- Configure source priorities, field adoption, service credentials and optional automated lookups; do not assume every provider has data for every item.

<a id="supplements"></a>

#### Supplementary files and research datasets

Choose **Get SI** to look for supplementary information on demand. MetaFlow checks existing links, direct publisher files and open repositories. You can let it inspect the publisher page when these sources come up empty, or ask it to keep searching after a match.

<p align="center"><img src="docs/assets/supplements-en-US.png" width="596" alt="Online update settings for PDF filtering, publisher fallback, related datasets, file count and size limits"></p>

| Goal                       | Suggested settings                                                                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read supplementary methods | Enable PDF-only import. This also includes PDFs that can be extracted from supported archives.                                                           |
| Reproduce an experiment    | Allow spreadsheets and other formats. Opt in to linked datasets, which receive the separate `related-dataset` label.                                     |
| Limit a batch download     | Defaults are five new files per paper and 80 MiB per file. Existing files do not consume the quota. MetaFlow checks content fingerprints when available. |

<a id="journals"></a>

### 03 Journal insights and metrics

Identify journals by ISSN/eISSN, title or abbreviation. The journal panel and optional list columns bring journal-level information into Zotero.

- Match local ESI subject categories and Nature Index journal lists; view a match without requesting online rankings. Journal membership does not prove a specific article is indexed.
- Use [custom journal databases](docs/custom-journal-databases.md) to replace an appropriate bundled list.
- With a personal EasyScholar key, choose which supported CAS, JCR, impact-factor, conference or other metrics to query. Availability depends on account permissions and the data year. Data can remain in the local index; writing to Extra is optional.
- Select visible fields and column locations in **Journal insights** settings. Browsing saved values does not itself require online queries.

Use the journal metrics alongside the [publication timeline](#intervals), rather than treating them as a substitute for evaluating an individual paper.

<a id="review"></a>

### 04 Duplicate review, attachment hygiene and batch undo

Select several items and run **Check and Fix Metadata** from the context menu. When it finishes, select one paper and expand **Last batch** in the right pane. The preview shows up to four notices and changes, prioritizing those that need attention. Choose **Full report** to review the entire batch.

<p align="center"><img src="docs/assets/batch-en-US.png" width="365" alt="Expanded Last batch showing title changes, before and after values and the Full report button"></p>

The **two changes** here affect one title. The first step removes the final period. The saved step formats the 2 in MoS₂ as a subscript, shown as `<sub>2</sub>` in the report. Read **After** on the saved change for the final value.

**Choosing “Undo this item only” immediately starts undoing changes.** Undo applies to eligible saved changes and may skip fields edited since the batch. Cancelling a running batch stops further work but leaves saved results in place.

**Hygiene** checks locally for broken links and duplicate files and distinguishes the main article from its supplements. Duplicate-item tools help review multiple bibliographic records for the same paper. After a batch, inspect the report for changes and items needing attention.

Batch undo cannot reverse attachment file renames. Back up the library and attachments before large merges or file operations.

The native Duplicate Items pane also supports [batch merging](docs/native-duplicate-batch.md). Review the target library, group count and master-record strategy before confirming. Recorded non-duplicate decisions and ineligible items protect groups from inappropriate merging. Zotero handles the native merges, and a cancelled batch retains completed groups.

<a id="intervals"></a>

### 05 Publication timeline and journal analytics

Choose **Timeline** to extract submission, revision, acceptance and publication dates from a PDF or available structured full text. Inspect the evidence on the item and correct dates manually when necessary. Open **Journal analytics** from the main toolbar, then choose **Submission to acceptance** and **Group by year**.

![Publication intervals from 1993 to 2026 with two gaps spanning 20 empty years, annual medians, quartiles and sample counts](docs/assets/trend-en-US.png)

**Reading the chart.** In 2025, `52/52` means all 52 papers had usable submission and acceptance dates. The blue dot shows a median of **116 days**. The pale bar spans the middle 50% of observations. The 2013 point looks striking at 210 days, but `1/1*` shows that it represents just one paper.

- **For a long time span**, collapse empty years. Hatched bands show the gaps. Select a point or table count to inspect the papers, or export all intervals as CSV.
- **When comparing journals**, check sample size and coverage first. Reversed dates, mismatched DOIs and records awaiting verification are excluded from interval statistics. A first revision does not establish the first decision date. Published papers alone cannot tell you a journal’s rejection rate.

<a id="authors"></a>

### 06 Author profiles and research landscape

Open **Authors** to explore annual output in a collection or the entire library. A paper with authors and a publication year can appear in the heatmap even when submission and acceptance dates are missing.

![Author heatmap from 2017 to 2026 with deduplicated yearly totals above each column](docs/assets/authors-en-US.png)

Select **8** at the intersection of **Patel, Mira** and **2025** to inspect those eight papers. The **16** at the top counts each paper once, even when several authors share it. Select an author to explore byline positions. Corresponding authors require explicit evidence.

<a id="tools"></a>

### 07 Editing, maintenance and submission preflight

- Format chemical formulae, superscripts, subscripts, bold, italic and nocase text through the title editor and configurable keyboard shortcuts.
- Use language, name, tag and entity normalization tools, item-type conversion and targeted Extra-field maintenance when appropriate.
- Review reproducibility and submission-compliance findings; resolve ambiguous values manually.

**Before submitting a manuscript**, choose a metadata preset such as GB/T 7714, IEEE / ACM, Nature / Science, APA 7 or Vancouver. These combine rules for names, journal abbreviations and titles. Run a preflight check for missing fields. Zotero’s CSL style still controls the final bibliography layout.

<a id="settings"></a>

## Settings and daily workflow

<p align="center"><img src="docs/assets/settings-en-US.png" width="578" alt="MetaFlow overview with seven module switches and separate settings buttons"></p>

- **Overview** controls which modules can run. Choose **Settings** beside a module to adjust its rules. Enable online lookups on import separately under **Automatic import and background processing**.
- **Online update** separates preprint handling from published PDF replacement. Select the former to choose what happens to the item and the latter to manage the attachment.
- **Duplicates** contains duplicate detection and merging. Open **Data** for the latest report and available undo actions.

| Settings page    | Main controls                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| Overview         | Module switches, shortcuts to settings, import and menu controls                                     |
| Local repair     | Field rules, titles, identifiers, language, abbreviations and attachment naming                      |
| Online update    | Source priorities, metadata and preprints, integrity, open access, funding, PDFs, SI and credentials |
| Journal insights | Journal databases, ranking fields, panel sharing and columns                                         |
| Duplicates       | Detection, master selection, exclusions and attachment checks                                        |
| Timeline         | Date extraction, optional Crossref completion and publication analytics                              |
| Authors          | Name normalization, ORCID disambiguation, columns and statistics                                     |
| Tools            | On-demand actions, tags, title editing and shortcuts                                                 |
| Data             | Batch reports and undo, diagnostics, notifications, performance and cache location                   |

See [subsystems](docs/subsystems.md) for the full settings map. Version 19.9.6 pairs each overview switch with a direct settings entry; cache controls stay busy during a reset to prevent overlapping operations.

<a id="features"></a>

## Integrations and provenance

MetaFlow works as a standalone add-on. The following integrations serve different purposes and have different access requirements.

| Task                                | Source                                                                                        | How MetaFlow uses it                                                                                                               |
| ----------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Import and review                   | Zotero items, attachments, duplicate items and metadata translators                           | Inspect fields and potential duplicates in the original library while keeping attachments connected to records.                    |
| Fill in fields                      | Crossref, arXiv                                                                               | Look up identifiers and check whether a preprint has a published version.                                                          |
| Reading triage                      | OpenAlex, Semantic Scholar                                                                    | Look up explicit corresponding-author flags and retrieve a TL;DR when available.                                                   |
| Match journals                      | Local ESI fields, Nature Index lists and [custom databases](docs/custom-journal-databases.md) | Match journals by ISSN and other clues. A custom list replaces the corresponding bundled list.                                     |
| Journal rankings and impact factors | EasyScholar                                                                                   | Supply your own API key and select metrics. CAS rankings, JCR data and impact factors depend on your access and the data year.     |
| Find SI                             | Springer Nature, Elsevier, PLOS, PMC, Europe PMC, Figshare, Zenodo, Dryad and others          | Discover files through publisher links and repositories. Availability depends on what the authors released and your access rights. |

### Open-source foundations

- **Metadata rules** derive from [Linter for Zotero](https://github.com/northword/zotero-format-metadata) by northword and contributors. MetaFlow builds local repair, online enrichment, review and analysis workflows on that foundation.
- **Publisher page parsing** adapts MIT-licensed patterns from [zotero-supplementary-downloader](https://github.com/Israfil-Hossen/zotero-supplementary-downloader) and extends [publisher and repository matching](src/services/metadata/supplementary-patterns.ts).
- **Author tools** adapt name normalization and OpenAlex correspondence handling from [zotero-author-profiles](https://github.com/siyuanj/zotero-author-profiles). [zotero-better-authors](https://github.com/github-young/zotero-better-authors) and [zotero-author-browser](https://github.com/StevenGLee/zotero-author-browser) informed the design of author columns and lookup links, implemented in TypeScript by MetaFlow.

<a id="faq"></a>

## Privacy, network requests and FAQ

**How do I keep cleanup local?**

Choose **Check & Fix**. New items receive a local check by default. Automatic online enrichment and journal lookups are off by default. **Update** and **Get SI** may send DOIs, titles or journal identifiers to selected services. Fetching supplements and extracting timelines during updates are both off by default.

**Can the standalone Timeline action go online?**

Yes. By default, if local dates are incomplete and the item has a DOI, MetaFlow can query Crossref for public dates. For local extraction only, disable Crossref lookups in **Settings → Zotero MetaFlow → Timeline**. Extraction within **Check & Fix** always runs offline.

<details>
<summary><strong>Where are my sidebar buttons or the Last batch report?</strong></summary>

Select an editable parent item. Under **Overview**, check that the actions pane, quick-action row and latest batch report are visible. Check the relevant module too. Get SI uses **Online update**, Timeline uses **Timeline**, and Hygiene uses **Duplicates**. To see the report, select an item processed in the most recent batch.

</details>

<details>
<summary><strong>Why does the author heatmap have data while publication intervals are empty?</strong></summary>

The heatmap uses authors and publication years. A submission-to-acceptance interval needs both dates. Run **Timeline** on a paper with a full-text PDF, verify the dates and DOI, then check the year filter and publication interval setting. Missing dates never count as zero days.

</details>

<details>
<summary><strong>Why did a supplement match without adding a new file?</strong></summary>

Check for an existing copy and review PDF-only filtering, file size and the per-paper quota under **Online update**. Turn off PDF-only mode to include spreadsheets. To look beyond initial matches, enable publisher checks even when files were found. Check access on the publisher site if a link leads to a sign-in page.

</details>

**Which versions have been tested?** The [Windows test history](docs/CURRENT-STATUS.md) covers Zotero 10.0.11 and 11.0. The [v19.9.3 release notes](docs/releases/metaflow-v19.9.3.md) record tests on Zotero 11.0 for reselecting an item, collapsing and reopening Journal Insights, and switching journals. Zotero 12 still awaits real-host testing.

**Where is data stored?** MetaFlow uses its own preferences namespace and profile cache directory. See [cache governance and audit](docs/cache-governance-and-audit-spec.md). Check any custom cache location before migration or reset. Resetting a cache does not undo library changes.

<a id="series"></a>

## Zotero Flow ecosystem

**How does this fit with other Flow add-ons?** MetaFlow studies published papers in your library. [PaperFlow](https://github.com/groele/Zotero-PaperFlow) tracks your own submissions and reviews. [BridgeFlow](https://github.com/groele/Zotero-BridgeFlow) provides a reading and writing workspace. Each installs independently.

<a id="architecture"></a>
<a id="development"></a>

## Development and verification

[Published releases](https://github.com/groele/Zotero-MetaFlow/releases) · [Verification matrix](docs/CURRENT-STATUS.md)

The project has 7 independently configurable subsystems, 80 governance rules and 30 architecture guards. Use the pnpm version specified in the project.

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run build
pnpm run test:unit
pnpm run test:e2e
python scripts/verify-release.py
```

After preparing a release, run `python scripts/verify-release.py --write-readmes` to refresh the installer details and version badges. CI checks the committed files without rewriting them. Review the grade and host evidence separately.

Host tests require a local Zotero installation. [Subsystems](docs/subsystems.md) · [Timeline storage](docs/publication-timeline-storage.md) · [Contributing](docs/CONTRIBUTING.md)

The five-layer TypeScript architecture separates host entry points, microkernel, shared services, isolated domains/workflows and cross-domain bridges. See [repository structure](docs/subsystems.md) and [contribution guide](docs/CONTRIBUTING.md). Development requires Node.js 22+ and the pinned pnpm version in package.json.

<a id="license"></a>

## License and credits

Zotero MetaFlow is an independently maintained community add-on licensed under [AGPL-3.0-or-later](LICENSE). Upstream and third-party code and data retain their respective rights and licenses.

[Changes from upstream](CHANGES_FROM_UPSTREAM.md) · [Notice](NOTICE) · [Third-party components](THIRD_PARTY.md) · [Acknowledgements](ACKNOWLEDGEMENTS.md)
