# <img src="addon/content/icons/metaref-128.png" alt="Zotero MetaFlow" width="36"> Zotero MetaFlow

> Release 20.1.3 coalesces duplicate lookups. Clearing the cache now stops pending waits and prevents stale results from returning.

Check and repair references in Zotero, follow a byline to more papers by the same author, and compare journals using receipt and acceptance dates from your library.

**[Download stable XPI](https://github.com/groele/Zotero-MetaFlow/releases/latest/download/zotero-metaflow.xpi)** · [Install and verify](#installation) · [简体中文](README.md) · [Releases](https://github.com/groele/Zotero-MetaFlow/releases) · [Report an issue](https://github.com/groele/Zotero-MetaFlow/issues)

<a id="original-modules"></a>

[Submission checks](#tools) · [Batch edits](#pipelines) · [Undo](#review) · [Published versions](#enrichment) · [Supplements](#supplements) · [Authors](#authors) · [Journals](#intervals) · [FAQ](#faq)

<a id="quick-start"></a>

## Choose an action

| Source | Review without editing items                              | Save changes                                         |
| ------ | --------------------------------------------------------- | ---------------------------------------------------- |
| Local  | [Check offline](#tools) for missing or conflicting fields | [Check & Fix](#pipelines) applies formatting rules   |
| Online | [Preview online](#tools) to see tracking results          | [Update](#enrichment) fills in bibliographic details |

> **Start with Check offline.** MetaFlow formats new items locally on import by default. For full manual control, turn off **Process newly added items** in **Settings → Zotero MetaFlow → Overview** before importing.

<a id="installation"></a>

## Install and verify

1. Download `zotero-metaflow.xpi` from the link above. Keep the `.xpi` extension.
2. In Zotero, open **Tools → Plugins**, click the gear and choose **Install Plugin From File**. Select the downloaded file.
3. Select an editable parent item and expand **Zotero MetaFlow Metadata Actions** in the right pane.

<!-- release:begin -->

**[v20.1.3](https://github.com/groele/Zotero-MetaFlow/releases/tag/v20.1.3)** · [zotero-metaflow.xpi](https://github.com/groele/Zotero-MetaFlow/releases/download/v20.1.3/zotero-metaflow.xpi) · 3,649,414 bytes

Declared range · Zotero `10.0` – `12.*` · `metaflow@groele` · [Update feed](https://raw.githubusercontent.com/groele/Zotero-MetaFlow/main/dist/update.json)

<details>
<summary>Verify the installer</summary>

[SHA-256](https://github.com/groele/Zotero-MetaFlow/blob/v20.1.3/dist/SHA256SUMS.txt) · [SHA-512](https://github.com/groele/Zotero-MetaFlow/blob/v20.1.3/dist/verification.json)

```text
SHA-256  7353de040e59495f2db68ae4e287ce8e8ac528dc2f6e6032b2e306989044d528
SHA-512  95ff2cc0e1de16081d6f526a4fe25f3711d163bd4cd1fa88877236a775aa99c0c5398a39303f2461ee3b406973a8a737e34f3f9ae95ecb2735328bb5f1632194
```

PowerShell · `Get-FileHash ./zotero-metaflow.xpi -Algorithm SHA256`

macOS · `shasum -a 256 zotero-metaflow.xpi`

Linux · `sha256sum zotero-metaflow.xpi`

</details>

<!-- release:end -->

[Release notes](docs/releases/metaflow-v20.1.3.md) · [Verification history](docs/CURRENT-STATUS.md) · [Development](#development)

<a id="tools"></a>

## Check references before submission

In **Overview**, turn off the [two-command context menu](#faq), which is enabled by default. Select at least two distinct references, right-click and choose **Zotero MetaFlow → Audit Submission Compliance Gaps**. Attachments, notes and items in the trash do not count. You can also right-click a collection to run the check, even if it contains just one reference.

In the report, pick a preset and click **Check offline**. Switching presets recalculates this report only. Zotero’s CSL style determines the final bibliography.

![An IEEE / ACM check finds three issues in five simulated papers and groups them by next action](docs/assets/preflight-en-US.png)

**Which of these three issues can you fix now?**

- **Review first** · The DOI and URL point to different papers. Select the title and compare the record with the paper or publisher page.
- **Fixable** · The Extra field contains a DOI. Verify it before moving it to the DOI field.
- **Awaiting information** · The paper is online ahead of print. Check again when the publisher assigns volume and page numbers or an article number.

Right-click **one editable reference** and use the Zotero MetaFlow menu to lock or unlock the title, creators or date individually. Locks apply to MetaFlow. Zotero and other plugins can still edit these fields. For journal articles and preprints, you can watch or unwatch the item here without changing any collection watches.

For journal articles and preprints, choose **Preview online** to see tracking results. It may update service caches but leaves items and tracking records unchanged. **Check and fill gaps** can then add a missing volume, issue or page range to eligible journal articles. With bibliographic updates disabled, the button reads **Check online**.

[Preprints, article notices, collection tracking and recovery](docs/publication-tracking.md)

<a id="pipelines"></a>

## Format titles and names in batches

Try **Check & Fix** on one paper in the item pane. It applies the enabled rules locally and saves changes to titles, names, journal abbreviations and other fields. After reviewing the result, select several records, right-click and choose **Check and Fix Metadata**.

<p align="center"><img src="docs/assets/actions-en-US.png" width="360" alt="Metadata Actions pane with Check & Fix, Update, Last batch and attachment shortcuts"></p>

**Example from materials science.** Choose sentence case, enable research term protection and add `NanoSIMS` to your personal word list. This example comes from the [research term tests](src/domains/metadata-normalization/rules/research-terms.test.ts).

| Stage              | Title                                                          |
| ------------------ | -------------------------------------------------------------- |
| On import          | Optical Properties of 2h-mos₂ and res2 by nanosims             |
| After local repair | Optical properties of **2H-MoS₂** and **ReS2** by **NanoSIMS** |

<a id="review"></a>

### Review a batch and restore one item

Select a paper you just processed and expand **Last batch** in the item pane. Compare the old and new values for saved changes. **Full report** shows results for the entire batch.

<details>
<summary>Why can one title have two changes?</summary>

<p align="center"><img src="docs/assets/batch-en-US.png" width="340" alt="Two edits to one title, removing a final period and formatting the subscript in MoS₂"></p>

The first step removes the final period. The second formats the digit in MoS₂ as a subscript. The report shows the saved rich text as `<sub>2</sub>`. Both edits affect the same field on the same paper.

</details>

- **Undo this item only** is a separate button in the item pane. It immediately tries to restore this item from the most recent reversible batch in the current session. A later batch may replace the undo record. MetaFlow may skip fields you edited manually.
- **Stopping a batch** stops subsequent work. Changes already saved remain in place.
- The **Hygiene** shortcut helps identify broken links and duplicate files. Expand the results in the item pane and choose **Restore filenames** to recover verified names. For duplicate references, review the [batch merge guide](docs/native-duplicate-batch.md). Back up your library and files before merging items or renaming attachments. Ordinary batch undo does not reverse these operations.

<a id="enrichment"></a>

### Fill gaps and find the published version

Click **Update** to look up bibliographic details using a DOI or arXiv ID. MetaFlow prioritizes empty fields by default. **Existing values can change** during author repair, title cleanup, web snapshot recovery or formatting after an update. [Lock important fields](#tools) first.

Title search and PDF scanning are optional fallbacks, both off by default. If a DOI is missing, check the paper before enabling broader searches.

For preprints, choose how to handle the bibliographic record separately from how to handle the published PDF. You can keep both PDFs side by side to retain annotations on the original. Updating metadata does not fetch the published PDF, download supplements or extract timeline dates by default.

You can also retrieve a short summary from Semantic Scholar. Optional checks for author identity, retractions and corrections, open access status and funding are off by default during updates.

<a id="supplements"></a>

### Find supplementary files and data

Click **Get SI** in the item pane to look for files independently. MetaFlow checks existing links, publisher sources and open repositories. Expand the results and choose **Supplementary files** to see what MetaFlow found and how it handled each file. Access depends on what the publisher or repository makes available to you.

<details>
<summary>Choose PDFs, keep data tables or troubleshoot missing downloads</summary>

<p align="center"><img src="docs/assets/supplements-en-US.png" width="580" alt="Supplement settings for file types, download limits and related datasets"></p>

- Enable PDF-only imports for supplementary text. Disable that filter for spreadsheets or raw data, and include related datasets when needed.
- The default limit is five new files per paper and 80 MiB per file. If a link produces no new attachment, check existing files, file type, size and access permissions.
- You can ask MetaFlow to check the publisher page even after finding some files. Related datasets carry the label `related-dataset`.

</details>

<a id="authors"></a>

## Follow a byline to an author's papers

**From one paper**, open **Zotero MetaFlow Metadata Actions → Authors → Local papers** in the item pane. Some item types show **Primary contributors**.

**To compare authors**, open **Journal analytics → Authors** from the main toolbar. Search by name, affiliation, journal, ORCID or OpenAlex author ID.

**Check the byline evidence before using the counts.** A group marked **With ID** has an identifier you can check against its source. **Name only** can group different people. **Needs review** flags ambiguous names, identifiers or paper assignments. Select a byline, affiliation or year to inspect the papers. Grouping leaves Zotero creator fields unchanged.

1. **Show works** starts with the current selection. Choose **Entire library** to include papers outside the filter that have matching author identifiers. Name-only candidates appear separately. Select a title to locate the original item.
2. **Query OpenAlex** requires an unambiguous ORCID or OpenAlex author ID. Clicking it sends the author identifier and query parameters to OpenAlex. Results stay out of your library unless you import them yourself.
3. The first batch contains up to **100 works**, with **20 per page**. Browse loaded pages without a key. To fetch more, enter a verified OpenAlex API key in the author settings, then choose **Load next batch** or **Load all remaining**. You can stop and resume. Search covers loaded works only. Automatic loading pauses if two consecutive batches add no new works. You can still browse the list or choose **Retry** to continue from the saved position.

4. Paste a DOI link to find the exact paper, or paste an OpenAlex work link in the online list. Searching for ReS2 also finds ReS₂, and Garcia finds García. New matches appear as each batch arrives. Choose **Unknown year** to see undated works.

![Example author profile showing the local paper list, scope controls and optional OpenAlex lookup. Simulated data.](docs/assets/author-works-en-US.png)

In the simulated example, **4/4** means that four local papers match Chen Zhang in the current selection. Choose **Query OpenAlex** to look beyond your library. Results can include preprints and depend on what OpenAlex indexes and assigns to this author.

<details>
<summary>Why do author counts add up to more than the annual total?</summary>

![Sample heatmap showing eight papers for Mira Patel in 2025 out of 16 distinct papers](docs/assets/authors-en-US.png)

A coauthored paper appears in each author's row. The top row counts each paper once. In the example, select **8** in the Patel, Mira row under 2025 to inspect those eight papers. The year has **16** distinct papers. Open **Co-authorship** to examine shared bylines.

</details>

<a id="intervals"></a>

## Compare journals using the underlying papers

Click **Timeline** in the item pane to check the dates and sources for receipt, revisions, acceptance, online publication and print publication. If the acceptance date is missing, online publication cannot stand in for it. Compare conflicting dates with the paper and correct them manually if needed.

Go to **Journal analytics → Overview → Publication intervals**. The default view groups **Receipt to acceptance** by year. Select a point or count to inspect the papers, or export all intervals as CSV.

![Sample annual medians, interquartile ranges and valid paper counts for receipt to acceptance](docs/assets/journal-intervals-en-US.png)

**Reading the chart** (simulated data)

For 2025, **28/32** means 28 of 32 distinct papers have usable receipt and acceptance dates. Their median is **93.5 days**. The pale blue bar spans the middle 50% of observations. In 2026, **27/31** papers qualify and the median is **87 days**. Differences in the papers included could explain the change. This simulated example cannot establish faster peer review.

When comparing years, keep the journal, article type and interval consistent. Inspect the papers behind each point. Different intervals may use different papers, so their medians need not add up to the overall median.

**Why is the author chart populated when the interval chart is empty?** An author and publication year are enough for the annual author chart. Receipt to acceptance needs two valid dates from the same paper. Missing dates never count as zero days. This interval can include time spent on revisions. Published papers alone cannot establish a rejection rate.

<a id="journals"></a>

### Check journal metrics

MetaFlow matches ISSNs, journal names and abbreviations against local ESI and Nature Index lists. You can also supply [custom journal lists](docs/custom-journal-databases.md). A journal match describes the journal. Check individual articles separately.

A personal EasyScholar key enables supported metrics such as CAS rankings, JCR quartiles and impact factors. Coverage depends on your account and the data year. By default, viewing saved metrics makes no new request. If you configure a key and enable **Query missing journal metrics when browsing items**, selecting another item may trigger a lookup for missing metrics.

<a id="settings"></a>

## Settings and automatic processing

In **Settings → Zotero MetaFlow → Overview**, **Process newly added items** controls the entire import workflow. To stop local formatting alone, turn off **Check and repair metadata locally**. Group libraries are excluded from automatic processing by default.

Use editing tools and shortcuts to adjust subscripts, superscripts, italics or protected capitalization. Before editing tags in bulk, review synonym and capitalization rules.

<a id="features"></a>

## Network requests and backups

| Action                                   | Defaults and data that may leave your device                                                                                                                                           |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Importing items                          | Local formatting is on. Automatic online enrichment, journal lookups and timeline extraction are off                                                                                   |
| Clicking Timeline                        | If local dates are incomplete and the paper has a DOI, MetaFlow can query Crossref by default. Disable online date enrichment in Timeline settings to keep extraction local            |
| Updating records or fetching supplements | Enabled providers may receive a DOI, preprint ID, journal identifier or title. Sources include Zotero translators, Crossref, arXiv, Semantic Scholar, publishers and open repositories |
| Opening an author profile                | Reads local records and matching cached bylines. Fetching works from OpenAlex requires a click. The API key is stored in local Zotero preferences                                      |
| Background tracking and article notices  | Both are off by default. When enabled, checks may query Crossref or OpenAlex by DOI. An empty result cannot rule out a correction or retraction                                        |

**Search by name** sends the name to your chosen external site, Google Scholar by default. [Query OpenAlex](#authors) uses an author identifier to retrieve indexed works.

**What can a backup restore?** Working data defaults to `metaflow-data` under your Zotero profile. Plugin snapshots under **Data** cover only operation history, publication timelines and tracking data, including field locks. Restoring tracking data disables background tracking. Tracking records and locks stay outside Zotero item sync.

Back up your library and attachments separately. Plugin snapshots exclude your Zotero library, PDFs and service keys. Restoring history or clearing a cache cannot undo saved edits. [Cache management and migration](docs/cache-governance-and-audit-spec.md)

<a id="faq"></a>

## Troubleshooting

| Symptom                                                  | What to check                                                                                                                               |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Only two context menu commands                           | Disable the two-command context menu setting in **Overview**. For a missing item pane button, check feature and shortcut settings           |
| No submission check or field locks                       | In the full menu, check multiple references or a collection. Lock fields on one editable reference. [Steps](#tools)                         |
| Several authors share a name and OpenAlex is unavailable | Inspect their papers and verify an ORCID or OpenAlex author ID. With a name alone, start with **Local papers**. [Byline evidence](#authors) |
| A supplement link produced no attachment                 | Check existing files, type, size and access. Disable PDF-only imports for spreadsheets. [Download settings](#supplements)                   |
| Authors have papers but the interval chart is empty      | Check both dates on the same paper. Missing dates never count as zero days. [Valid samples](#intervals)                                     |
| Changes remain after stopping a batch                    | Stopping affects subsequent work only. Check whether [single-item undo](#review) is still available in the item pane                        |

<a id="series"></a>

### Related plugins

MetaFlow runs independently. [Zotero PaperFlow](https://github.com/groele/Zotero-PaperFlow) manages your own submissions and reviews. [Zotero BridgeFlow](https://github.com/groele/Zotero-BridgeFlow) supports reading and writing.

<a id="development"></a>

## Development and verification

Source version [![Source version](https://img.shields.io/badge/version-20.1.3-2f6fed?style=flat-square)](docs/CURRENT-STATUS.md) [![CI](https://github.com/groele/Zotero-MetaFlow/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/groele/Zotero-MetaFlow/actions/workflows/ci.yml)

<a id="architecture"></a>

### Architecture and tests

The project has 7 independently configurable subsystems, 80 governance rules and 30 architecture guards. Use Node.js 22+ and the pnpm version pinned in [package.json](package.json). Host tests require Zotero.

<details>
<summary>Build, test and verify the documentation</summary>

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run build
pnpm run lint:check
pnpm run test:unit
pnpm run test:e2e
pnpm run test:cache-paths
python scripts/verify-release.py
python scripts/test-readme-release.py
```

Run `python scripts/verify-release.py --write-readmes` to sync the source badges and verified installer blocks. The source version can be ahead of the public installer.

[Subsystems](docs/subsystems.md) · [Timeline storage](docs/publication-timeline-storage.md) · [Contributing](docs/CONTRIBUTING.md)

</details>

For the tested platforms and scope of the current release, see the [verification record](docs/CURRENT-STATUS.md).

[![Zotero Plugins grade](https://zoteroplugins.org/badge/zotero-metaflow.svg)](https://zoteroplugins.org/p/zotero-metaflow)
[![Downloads](https://zoteroplugins.org/badge/zotero-metaflow/downloads.svg)](https://zoteroplugins.org/p/zotero-metaflow)

<a id="license"></a>

## Credits and license

Zotero MetaFlow is an independently maintained community plugin based on [Linter for Zotero](https://github.com/northword/zotero-format-metadata) by northword and contributors. It is licensed under [AGPL-3.0-or-later](LICENSE).

Publisher parsing adapts selected MIT-licensed rules from [zotero-supplementary-downloader](https://github.com/Israfil-Hossen/zotero-supplementary-downloader). Name normalization and corresponding author flags adapt work from [zotero-author-profiles](https://github.com/siyuanj/zotero-author-profiles). The author column and external lookup draw on designs from [zotero-better-authors](https://github.com/github-young/zotero-better-authors) and [zotero-author-browser](https://github.com/StevenGLee/zotero-author-browser).

[Upstream changes](CHANGES_FROM_UPSTREAM.md) · [Notices](NOTICE) · [Third-party components](THIRD_PARTY.md) · [Acknowledgements](ACKNOWLEDGEMENTS.md)
