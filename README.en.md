![Zotero MetaFlow · Clean records. Find supplements. Explore publication timelines.](docs/assets/cover-en-US.svg)

[简体中文](README.md) · **English** | [Download XPI](https://github.com/groele/Zotero-MetaFlow/releases/latest/download/zotero-metaflow.xpi) · [Quick start](#quick-start) · [MetaFlow workflows](#original-modules) · [Integrations](#features)

# Zotero MetaFlow

Zotero MetaFlow helps researchers maintain a library and explore the papers in it. Select a paper to fix its title, fill in a missing DOI or find supplementary files. Open a collection to compare publication timelines across journals, follow authors over time and inspect the papers behind each count.

**First run** [Install MetaFlow](#quick-start), select a journal article with a PDF, click **Check & Fix** and expand **Last batch** to compare field values. This action saves changes, so try it on a few records first.

| I want to…                                       | Start here                                                   |
| ------------------------------------------------ | ------------------------------------------------------------ |
| Clean up a new import                            | [Local checks](#pipelines) → [Review and undo](#review)      |
| Find extra methods, tables or source data        | [Supplements and datasets](#supplements)                     |
| Compare journals or follow a research group      | [Publication times](#intervals) · [Author heatmap](#authors) |
| Check network use or investigate missing results | [Network access and FAQ](#faq)                               |

<a id="pipelines"></a>

## Two ways to work on a record

<p align="center">
  <img src="docs/assets/actions-en-US.png" width="378" alt="Zotero item pane with the last check, batch changes, item-level undo and three shortcuts">
  <img src="docs/assets/journal-en-US.png" width="270" alt="Journal index matching Physical Review Letters by ISSN, with its ESI field and Nature Index status">
</p>

Here the journal pane identifies _Physical Review Letters_ by ISSN. The local ESI field and Nature Index match are visible even before any online ratings have been saved.

- **Check & Fix · Offline** Apply your rules for title case, author names, journal abbreviations and URLs. Check identifiers for formatting errors before processing a larger import.
- **Update · Online** Look up a paper by DOI or preprint identifier. Choose whether to include journal metrics, publication dates or supplementary files.
- **Review changes** Expand Last batch to inspect notices and edits. Check the values before choosing **Undo this item only**. [See the example](#review)

### What happens to formulas and acronyms?

For this materials science example, enable sentence case and research-term protection, then add `NanoSIMS` to your personal vocabulary.

| Stage              | Paper title                                                    |
| ------------------ | -------------------------------------------------------------- |
| Imported           | Optical Properties of 2h-mos₂ and res2 by nanosims             |
| After local repair | Optical properties of **2H-MoS₂** and **ReS2** by **NanoSIMS** |

MetaFlow preserves the original subscript and restores capitalization for the crystal phase, element symbols and instrument name. This example comes from the [research-term tests](src/domains/metadata-normalization/rules/research-terms.test.ts).

<a id="original-modules"></a>

## Workflows designed for MetaFlow

These workflows build on an existing metadata rules engine. [Integrations](#features) explains the roles of upstream projects and data providers. The item pane and settings were captured in an isolated Zotero profile. The charts use MetaFlow's own components with synthetic data.

<a id="intervals"></a>

### 01 Trace publication times back to individual papers

Choose **Timeline** to extract submission, revision, acceptance and publication dates from a PDF or available structured full text. Inspect the evidence on the item and correct dates manually when necessary. Open **Journal analytics** from the main toolbar, then choose **Submission to acceptance** and **Group by year**.

![Publication intervals from 1993 to 2026 with two gaps spanning 20 empty years, annual medians, quartiles and sample counts](docs/assets/trend-en-US.png)

**Reading the chart.** In 2025, `52/52` means all 52 papers had usable submission and acceptance dates. The blue dot shows a median of **116 days**. The pale bar spans the middle 50% of observations. The 2013 point looks striking at 210 days, but `1/1*` shows that it represents just one paper.

- **For a long time span**, collapse empty years. Hatched bands show the gaps. Select a point or table count to inspect the papers, or export all intervals as CSV.
- **When comparing journals**, check sample size and coverage first. Reversed dates, mismatched DOIs and records awaiting verification are excluded from interval statistics. A first revision does not establish the first decision date. Published papers alone cannot tell you a journal’s rejection rate.

<a id="authors"></a>

### 02 Find authors who publish consistently in a field

Open **Authors** to explore annual output in a collection or the entire library. A paper with authors and a publication year can appear in the heatmap even when submission and acceptance dates are missing.

![Author heatmap from 2017 to 2026 with deduplicated yearly totals above each column](docs/assets/authors-en-US.png)

Select **8** at the intersection of **Patel, Mira** and **2025** to inspect those eight papers. The **16** at the top counts each paper once, even when several authors share it. Select an author to explore byline positions. Corresponding authors require explicit evidence.

<a id="supplements"></a>

### 03 Collect supplementary files and datasets separately

Choose **Get SI** to look for supplementary information on demand. MetaFlow checks existing links, direct publisher files and open repositories. You can let it inspect the publisher page when these sources come up empty, or ask it to keep searching after a match.

<p align="center"><img src="docs/assets/supplements-en-US.png" width="596" alt="Online update settings for PDF filtering, publisher fallback, related datasets, file count and size limits"></p>

| Goal                       | Suggested settings                                                                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read supplementary methods | Enable PDF-only import. This also includes PDFs that can be extracted from supported archives.                                                           |
| Reproduce an experiment    | Allow spreadsheets and other formats. Opt in to linked datasets, which receive the separate `related-dataset` label.                                     |
| Limit a batch download     | Defaults are five new files per paper and 80 MiB per file. Existing files do not consume the quota. MetaFlow checks content fingerprints when available. |

<a id="review"></a>

### 04 Review a batch and undo changes to one paper

Select several items and run **Check and Fix Metadata** from the context menu. When it finishes, select one paper and expand **Last batch** in the right pane. The preview shows up to four notices and changes, prioritizing those that need attention. Choose **Full report** to review the entire batch.

<p align="center"><img src="docs/assets/batch-en-US.png" width="365" alt="Expanded Last batch showing title changes, before and after values and the Full report button"></p>

The **two changes** here affect one title. The first step removes the final period. The saved step formats the 2 in MoS₂ as a subscript, shown as `<sub>2</sub>` in the report. Read **After** on the saved change for the final value.

**Choosing “Undo this item only” immediately starts undoing changes.** Undo applies to eligible saved changes and may skip fields edited since the batch. Cancelling a running batch stops further work but leaves saved results in place.

**Hygiene** checks locally for broken links and duplicate files and distinguishes the main article from its supplements. Duplicate-item tools help review multiple bibliographic records for the same paper. After a batch, inspect the report for changes and items needing attention.

Batch undo cannot reverse attachment file renames. Back up the library and attachments before large merges or file operations.

<a id="features"></a>

## Integrations and provenance

**Before submitting a manuscript**, choose a metadata preset such as GB/T 7714, IEEE / ACM, Nature / Science, APA 7 or Vancouver. These combine rules for names, journal abbreviations and titles. Run a preflight check for missing fields. Zotero’s CSL style still controls the final bibliography layout.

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

<a id="installation"></a>
<a id="quick-start"></a>

## Installation and quick start

<!-- release:begin -->

**[v19.9.6](https://github.com/groele/Zotero-MetaFlow/releases/tag/v19.9.6)** · [zotero-metaflow.xpi](https://github.com/groele/Zotero-MetaFlow/releases/download/v19.9.6/zotero-metaflow.xpi) · 3,553,116 bytes

Declared range · Zotero `10.0` – `12.*` · `metaflow@groele` · [Update feed](https://raw.githubusercontent.com/groele/Zotero-MetaFlow/main/dist/update.json)

<details>
<summary>Verify the installer</summary>

[SHA-256](https://github.com/groele/Zotero-MetaFlow/blob/v19.9.6/dist/SHA256SUMS.txt) · [SHA-512](https://github.com/groele/Zotero-MetaFlow/blob/v19.9.6/dist/verification.json)

```text
SHA-256  9fe6a9d2ee5729de10a703d53e3d69d07ce75f43f856838733cfde07c9ce34b3
SHA-512  316a1190d4f561b254cf8e7e66533ef3ae93da7518b17dc62e9b891304ed00f6c9a32e11e3dac960b42ad12092a116fe481d58422845438990688e0e652df256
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

### Find a setting

<p align="center"><img src="docs/assets/settings-en-US.png" width="578" alt="MetaFlow overview with seven module switches and separate settings buttons"></p>

- **Overview** controls which modules can run. Choose **Settings** beside a module to adjust its rules. Enable online lookups on import separately under **Automatic import and background processing**.
- **Online update** separates preprint handling from published PDF replacement. Select the former to choose what happens to the item and the latter to manage the attachment.
- **Duplicates** contains duplicate detection and merging. Open **Data** for the latest report and available undo actions.

**Third-party code review**

[![Zotero Plugins grade](https://zoteroplugins.org/badge/zotero-metaflow.svg)](https://zoteroplugins.org/p/zotero-metaflow)

The [v19.9.5 installer](docs/releases/metaflow-v19.9.5.md) earned **A** in a local run of the Zotero Plugins code checker. The badge shows the latest public assessment. Open it to confirm which version was reviewed.

<a id="faq"></a>

## Network access and FAQ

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

<a id="series"></a>

**How does this fit with other Flow add-ons?** MetaFlow studies published papers in your library. [PaperFlow](https://github.com/groele/Zotero-PaperFlow) tracks your own submissions and reviews. [BridgeFlow](https://github.com/groele/Zotero-BridgeFlow) provides a reading and writing workspace. Each installs independently.

<a id="architecture"></a>
<a id="development"></a>

## Development and verification

Source version [![Version](https://img.shields.io/badge/version-19.9.6-2f6fed?style=flat-square)](docs/CURRENT-STATUS.md) · [Published releases](https://github.com/groele/Zotero-MetaFlow/releases)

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

<a id="license"></a>

## License and credits

Zotero MetaFlow is an independently maintained community add-on licensed under [AGPL-3.0-or-later](LICENSE). Upstream and third-party code and data retain their respective rights and licenses.

[Changes from upstream](CHANGES_FROM_UPSTREAM.md) · [Notice](NOTICE) · [Third-party components](THIRD_PARTY.md) · [Acknowledgements](ACKNOWLEDGEMENTS.md)
