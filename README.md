# Zotero MetaFlow

[![Version](https://img.shields.io/badge/version-20.0.1-2f6fed?style=flat-square)](docs/CURRENT-STATUS.md)
[![Zotero Plugins grade](https://zoteroplugins.org/badge/zotero-metaflow.svg)](https://zoteroplugins.org/p/zotero-metaflow)
[![CI](https://github.com/groele/Zotero-MetaFlow/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/groele/Zotero-MetaFlow/actions/workflows/ci.yml)
[![Declared Zotero range](https://img.shields.io/badge/Zotero%20manifest-10.0--12.*-CC2936?style=flat-square)](#quick-start)
[![License: AGPL-3.0-or-later](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue?style=flat-square)](LICENSE)
[![Downloads](https://zoteroplugins.org/badge/zotero-metaflow/downloads.svg)](https://zoteroplugins.org/p/zotero-metaflow)

![Zotero MetaFlow · 整理文献，找回补充材料，读懂出版历程](docs/assets/cover-zh-CN.svg)

**简体中文** · [English](README.en.md) ｜ [下载正式版 XPI](https://github.com/groele/Zotero-MetaFlow/releases/latest/download/zotero-metaflow.xpi) · [发布记录](https://github.com/groele/Zotero-MetaFlow/releases) · [问题反馈](https://github.com/groele/Zotero-MetaFlow/issues)

**面向科研文库的模块化 Zotero 管理与分析插件。** 集文献元数据校验、规范与补全、补充材料获取、期刊评价、重复条目治理、出版历程和作者分析于一体，帮助研究者在 Zotero 中完成从文献入库到科研分析的完整流程。

围绕 **导入 → 本地修复 → 按需联网 → 结果复核 → 科研分析 → 投稿前预检** 组织工作流。MetaFlow 属于 Zotero Flow 系列，可独立安装使用。

| 本地优先                         | 证据可追溯                                   | 模块可配置                             |
| -------------------------------- | -------------------------------------------- | -------------------------------------- |
| 离线检查与修复，不依赖外部请求。 | 查看字段变化、日期证据与统计对应的原始论文。 | 七个子系统独立启停，在线服务按需配置。 |

## 目录

[安装与上手](#quick-start) · [七大功能模块](#original-modules) · [设置与工作流](#settings) · [数据来源与开源整合](#features) · [隐私与常见问题](#faq) · [开发与验证](#development) · [插件生态](#series) · [许可与致谢](#license)

## 按科研场景快速导航

| 我想做什么                       | 从哪里开始                                     |
| -------------------------------- | ---------------------------------------------- |
| 整理新导入论文、规范化学式和术语 | [本地修复](#pipelines)                         |
| 补全论文信息或查找预印本正式版   | [在线更新](#enrichment)                        |
| 获取 SI、附图、附表和相关数据    | [补充材料](#supplements)                       |
| 了解期刊指标、选刊和投稿周期     | [期刊评价](#journals) · [出版历程](#intervals) |
| 核查重复论文、失效附件与批量修改 | [查重治理与撤销](#review)                      |
| 追踪研究方向中的活跃作者         | [作者分析](#authors)                           |
| 投稿前核对参考文献               | [编辑工具与合规预检](#tools)                   |

<a id="installation"></a>
<a id="quick-start"></a>

## 安装与上手

在「期刊历程分析」查看各阶段的实际样本和分布。切到「作者发文」可按身份依据筛选，从机构、署名或年份定位论文。打开作者卡片时只读本地数据，同名分组不改写条目。

**[20.0.1 更新说明](docs/releases/metaflow-v20.0.1.md)** 修复 Linux 等系统中新配置首次启动可能误锁题名、缺少字段保护和在线预览控件的问题。

在「期刊历程分析 → 作者发文」展开论文，可查看当前文库并按需检索 OpenAlex 收录作品。从条目侧栏进入「变更追踪与投稿预检」，或在完整右键菜单使用「提交前合规预检」。先离线核对，再按需联网试算。条目侧栏可保护题名、作者和日期，查看补充材料或恢复已核实的附件名。后台追踪和文章公告核验默认关闭。[查看设置与数据说明](docs/publication-tracking.md)

<!-- release:begin -->

**[v20.0.1](https://github.com/groele/Zotero-MetaFlow/releases/tag/v20.0.1)** · [zotero-metaflow.xpi](https://github.com/groele/Zotero-MetaFlow/releases/download/v20.0.1/zotero-metaflow.xpi) · 3,642,541 字节

清单声明 · Zotero `10.0` – `12.*` · `metaflow@groele` · [更新源](https://raw.githubusercontent.com/groele/Zotero-MetaFlow/main/dist/update.json)

<details>
<summary>核对安装包</summary>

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

1. 下载上方的 XPI，展开「核对安装包」比对 SHA-256。校验值不一致时请停止安装。
2. 打开 Zotero 的「工具 → 插件」，点击齿轮菜单，选择「从文件安装插件」，选中下载的 XPI。
3. 在「设置 → Zotero MetaFlow → 总览」选择要启用的功能。先对少量条目执行「检查并修复」，确认结果后再多选条目批量运行。
4. 需要查缺补漏时执行「更新元数据」。要同时下载 SI，请在「在线更新」里打开对应选项。

### 兼容性与独立第三方评价

- 清单声明支持 Zotero 10.0–12.*。声明范围不等于所有平台、所有版本已通过实机测试。具体宿主证据见[验证记录](docs/CURRENT-STATUS.md)；Zotero 12 尚待实机验证。
- 独立目录 Zotero Plugins Atlas 于 2026 年 12 月 25 日对 **v19.9.6 公开给出 A 级（Recommended）**。文首动态徽章链接到最新受评版本；[开发者检查清单](https://zoteroplugins.org/developers/zotero-metaflow)区分静态代码审查和其自身的 Zotero 11 实机测试。这不是 Zotero 官方认证。

<a id="original-modules"></a>

## 七大功能模块

| 功能模块                | 核心能力                                         |
| ----------------------- | ------------------------------------------------ |
| [本地修复](#pipelines)  | 题名、作者、标识符、日期、期刊缩写与字段校验     |
| [在线更新](#enrichment) | 书目补全、预印本、标识符、摘要、诚信与关联文件   |
| [期刊评价](#journals)   | 期刊识别、ESI、Nature Index 及按需联网获取的指标 |
| [查重治理](#review)     | 原生及插件查重、排除记录、附件体检与结果复核     |
| [出版历程](#intervals)  | 带证据的出版日期与期刊周期统计                   |
| [作者信息](#authors)    | 姓名规范、作者消歧、作者列及年度热图             |
| [工具交互](#tools)      | 富文本编辑、快捷键、标签、文库维护与投稿预检     |

下方条目侧栏和设置页截自隔离的 Zotero，分析图由插件组件使用模拟示例数据绘制。

<a id="pipelines"></a>

### 01 本地修复：规范学术元数据

<p align="center">
  <img src="docs/assets/actions-zh-CN.png" width="378" alt="Zotero 条目侧栏的元数据操作面板，显示上次检查、批次变更、单条撤销和三项快捷操作">
  <img src="docs/assets/journal-zh-CN.png" width="270" alt="期刊索引按 ISSN 识别 Physical Review Letters，展示 ESI 学科和 Nature Index 收录状态">
</p>

示例中，MetaFlow 已按 ISSN 识别出 _Physical Review Letters_ 的 ESI 学科和 Nature Index 收录状态。在线评级尚未保存，仍可查看这些本地匹配结果。

- **检查并修复 · 离线** 按启用的规则处理题名大小写、作者姓名、刊名缩写和链接，检查标识符格式。适合刚导入的一批文献。
- **更新元数据 · 联网** 用 DOI、预印本编号等线索向外部来源查询。可分别选择是否更新期刊指标、提取出版历程或下载补充材料。
- **查看变更** 展开「上次批次」核对提示与变更。只想恢复当前论文时，核对无误后再点击「仅撤销此条目」。[查看操作示例](#review)。

#### 题名里的化学式和缩写怎么办？

以材料学论文为例，选择句首大写，开启科研术语保护，并把 `NanoSIMS` 加入个人词表。

| 处理阶段   | 题名                                                           |
| ---------- | -------------------------------------------------------------- |
| 导入时     | Optical Properties of 2h-mos₂ and res2 by nanosims             |
| 本地修复后 | Optical properties of **2H-MoS₂** and **ReS2** by **NanoSIMS** |

这里保留了原有下标，也恢复了晶相、元素符号与仪器名称的大小写。这个例子来自[科研术语测试](src/domains/metadata-normalization/rules/research-terms.test.ts)，可以照着试。

- 规范题名和短题名大小写、标点、作者姓名和拼音，保护科研术语、缩写和已有富文本。
- 检查语言、条目类型、DOI、卷期页码及日期；对含义不明确的内容提示人工核查，不编造缺失记录。
- 使用内置数据和可配置规则规范期刊名称及 ISO 4 刊名缩写。
- 支持导入时自动检查或手动批处理，实际修改范围由启用规则和用户设置决定。

<a id="enrichment"></a>

### 02 在线更新：补全文献与扩展研究信息

在需要查缺补漏时执行「更新元数据」，与离线修复相互独立。

- 通过 Zotero 转换器、Crossref、arXiv 等配置来源查询可用书目信息与标识符。
- 核验预印本或学术网页是否已有正式发表版本。分别设置书目处理方式与正式版 PDF 策略，需要保留原 PDF 和批注时可选择并列挂载。
- 按需获取可用的 TL;DR 摘要、开放获取与基金信息、学术诚信提示等。检索结果用于辅助判断，不代表文献记录一定完整或没有错误。
- 独立设置数据源优先级、字段采纳、服务凭据和自动查询。各数据服务的覆盖范围与访问权限有所不同。

<a id="supplements"></a>

#### 补充材料与关联数据集

在条目面板点击「补充材料」，即可单独查找 SI。MetaFlow 会检查已有链接、期刊附件直链和开放仓储。仍缺文件时，可允许解析出版商页面，也可以在已有结果的情况下继续查找。

<p align="center"><img src="docs/assets/supplements-zh-CN.png" width="596" alt="在线更新中的补充材料设置，包括 PDF 筛选、出版商网页回退、关联数据集、文件数与大小限制"></p>

| 你的需求                   | 建议设置                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------- |
| 只阅读补充说明             | 开启「仅导入 PDF」，也可导入支持解包的压缩包中的 PDF。                                         |
| 复现实验，保留表格与源数据 | 保留多种格式，按需开启关联数据集。数据集会单独标为 `related-dataset`。                         |
| 批量整理，限制下载量       | 默认每篇最多新增 5 个附件，每个最多 80 MiB。能计算内容指纹时按内容去重，已有文件不占新增名额。 |

<a id="journals"></a>

### 03 期刊评价：在文库中查看期刊与指标

通过 ISSN/eISSN、全名或缩写匹配期刊，在条目侧栏和可选列表字段展示期刊级别的信息。

- 本地识别 ESI 学科及 Nature Index 期刊名单，不必为了查看已匹配信息而联网。期刊收录不等于具体文章已经被收录。
- 可使用[自定义期刊库](docs/custom-journal-databases.md)替换相应内置名单。
- 配置个人 EasyScholar 密钥后，按需选取中科院分区、JCR、影响因子、会议评级等支持字段；结果取决于账号权限和数据年份。可仅保存至本地索引，按需写入 Extra。
- 通过「期刊评价」设置控制指标名称、显示列及卡片。浏览已保存数据不会自行发起在线查询。

选刊时建议将期刊指标与[出版历程](#intervals)结合分析，但不能以期刊指标代替对单篇论文的学术判断。

<a id="review"></a>

### 04 查重治理：重复条目、附件体检与批次撤销

多选条目，右键执行「检查并修复元数据」。完成后单击其中一篇，在右侧「元数据操作」展开「上次批次」。侧栏优先显示需要留意的提示和变更，最多展示四项。点「完整报告」可查看整批结果。

<p align="center"><img src="docs/assets/batch-zh-CN.png" width="365" alt="上次批次展开后显示题名修改的原值、新值和完整报告入口"></p>

图中的 **2 项变更** 都发生在题名上。第一步去掉末尾句点，第二步为 MoS₂ 的数字加上下标。报告中显示的 `<sub>2</sub>` 是下标标记。核对最终结果时看「已保存」的「新值」。

**「仅撤销此条目」会直接发起撤销。** 撤销只处理可恢复的已保存变更，之后手动修改的字段可能被跳过。取消运行只会中止后续操作，已经保存的结果会保留。

「附件体检」可离线排查断链、重复文件，并区分正文与补充材料。条目查重则用来核对同一篇论文的多条书目记录。批量操作后，可从报告查看提示和变更，优先处理需要人工判断的条目。

附件文件重命名无法随批次撤销。批量合并条目或整理文件前，建议先备份文库与附件。

原生「重复条目」界面也提供[批量合并功能](docs/native-duplicate-batch.md)。确认前核对目标文库、重复组数量与主条目策略。已有非重复判定及不符合条件的条目用于保护不应合并的分组。原生合并由 Zotero 处理，取消批处理不会撤回已经完成的合并。

<a id="intervals"></a>

### 05 出版历程：追溯投稿周期与期刊统计

点击「出版历程」，从 PDF 或可用的结构化全文中提取投稿、修回、接收、发表等日期。在条目里核对日期证据，有误时可手动修正。从主工具栏打开「期刊投稿分析」，选择「投稿至接收」并开启「逐年分组」，即可比较不同年份的样本。

![分阶段周期分析，1993 至 2026 年，折叠了两段共 20 个无样本年份，展示各年中位数、四分位区间和样本量](docs/assets/trend-zh-CN.png)

**怎样读这张图？** 2025 年的 `52/52` 表示组内 52 篇论文都有可用的投稿和接收日期，蓝点表示中位数 **116 天**，浅蓝竖条表示中间 50% 的样本范围。2013 年虽然高达 210 天，`1/1*` 却提醒你只有一篇有效样本。

- **跨度很大时**，折叠空白年份，斜纹区仍标明缺口。点击数据点或表格计数可回看论文，也可导出各阶段 CSV。
- **比较期刊时**，先看有效篇数和覆盖率。日期倒置、DOI 不符或待核验的记录会从阶段统计中排除。首次修回和首次决定是不同事件，已发表样本也无法反映拒稿率。

<a id="authors"></a>

### 06 作者信息：追踪学者与研究方向

切到「作者发文」，按当前分类或整个文库查看作者的年度分布。即使论文没有投稿、接收日期，只要有作者和发表年份，也能进入年度热图。

![多作者年度发文热力图，按作者展示 2017 至 2026 年发文量，顶部按论文去重](docs/assets/authors-zh-CN.png)

例如，点击 **Patel, Mira × 2025** 的 **8**，可查看对应的 8 篇论文。顶部的 **16** 是当年去重后的论文数，合著论文只计一次。点击作者姓名还能查看署名位置分布，通讯作者仅采用有明确标记的记录。

<a id="tools"></a>

### 07 工具交互：富文本、文库维护与投稿前预检

- 通过题名编辑器和可配置快捷键处理化学式、上下标、粗体、斜体与 nocase 标记。
- 按需使用语言、姓名、标签、实体规范化工具，执行条目类型转换与指定 Extra 字段的维护。
- 查看可重复性及投稿合规检查结果，对含义不明确的字段进行人工复核。

**投稿前核查参考文献**时，可用 GB/T 7714、IEEE / ACM、Nature / Science、APA 7 或 Vancouver 等预设组合作者格式、刊名缩写和题名规则，再运行「提交前合规预检」查找缺失字段。最终的参考文献排版仍由 Zotero 的 CSL 样式控制。

<a id="settings"></a>

## 设置与日常工作流

<p align="center"><img src="docs/assets/settings-zh-CN.png" width="578" alt="MetaFlow 总览中的七个模块开关、用途说明与设置入口"></p>

- **总览**决定哪些模块可以运行。点击每行右侧的「设置」调整规则。要在导入时联网，另行打开「自动导入与后台处理」中的对应开关。
- **在线更新**将预印本处理和正式版 PDF 替换分开。前者决定如何处理书目条目，后者决定如何处理附件。
- **查重治理**集中管理重复检测与合并。需要查看最近的批次报告或撤销可恢复的更改时，打开「数据维护」。

| 设置页面 | 主要内容                                                            |
| -------- | ------------------------------------------------------------------- |
| 总览     | 模块开关、设置直达、导入和菜单控制                                  |
| 本地修复 | 字段规则、题名、标识符、语言、刊名缩写及附件命名                    |
| 在线更新 | 来源优先级、预印本、学术诚信、开放获取、基金、正式版 PDF、SI 及凭据 |
| 期刊评价 | 期刊库、指标字段、卡片分享、列表列                                  |
| 查重治理 | 重复检测、主条目策略、排除记录及附件体检                            |
| 出版历程 | 日期提取、可选 Crossref 补齐与出版周期统计                          |
| 作者信息 | 姓名规范、ORCID 消歧、作者列及统计                                  |
| 工具交互 | 按需工具、标签、富文本及快捷键                                      |
| 数据维护 | 批次报告与撤销、诊断、通知、性能与缓存路径                          |

详见[子系统与设置说明](docs/subsystems.md)。19.9.6 将模块开关、用途与设置入口整合到总览每行，缓存目录重置期间禁止重复操作以避免冲突。

<a id="features"></a>

## 功能整合与来源

MetaFlow 可以独立安装。下面列出每项能力用到了什么，以及何时需要额外配置。

| 使用场景           | 整合来源                                                                                | 在 MetaFlow 中的用途                                                                |
| ------------------ | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 导入与查重         | Zotero 条目、附件、重复条目与元数据转换器                                               | 在原文库中校对字段、核查重复记录，保留条目与附件的关联。                            |
| 补全论文           | Crossref、arXiv                                                                         | 按标识符查找书目信息，核对预印本与正式发表版本。                                    |
| 阅读前筛选         | OpenAlex、Semantic Scholar                                                              | 查询有明确标记的通讯作者，按需获取可用的 TL;DR 短摘要。                             |
| 识别期刊           | 本地 ESI 学科、Nature Index 名单、[自定义期刊库](docs/custom-journal-databases.md)      | 按 ISSN 等线索匹配期刊，查看命中来源。自定义名单会替换对应内置名单。                |
| 查看分区和影响因子 | EasyScholar                                                                             | 配置个人 API 密钥后选择指标。中科院分区、JCR 和影响因子等取决于账号权限及数据年份。 |
| 查找 SI            | Springer Nature、Elsevier、PLOS 等期刊来源，PMC、Europe PMC、Figshare、Zenodo、Dryad 等 | 结合出版商链接与开放仓储找附件。能否下载取决于论文是否公开文件以及当前访问权限。    |

### 哪些能力来自开源社区？

- **基础规则引擎**继承自 northword 和贡献者维护的 [Linter for Zotero](https://github.com/northword/zotero-format-metadata)。MetaFlow 在此基础上组织了本地修复、在线更新、结果复核和统计分析。
- **出版商页面解析**改编了 [zotero-supplementary-downloader](https://github.com/Israfil-Hossen/zotero-supplementary-downloader) 的部分 MIT 许可规则，并扩展了[期刊附件与开放仓储匹配](src/services/metadata/supplementary-patterns.ts)。
- **作者信息**中的姓名规范化和 OpenAlex 通讯标记处理改编自 [zotero-author-profiles](https://github.com/siyuanj/zotero-author-profiles)。作者列和外部检索参考了 [zotero-better-authors](https://github.com/github-young/zotero-better-authors) 与 [zotero-author-browser](https://github.com/StevenGLee/zotero-author-browser) 的设计，由 MetaFlow 用 TypeScript 实现。

<a id="faq"></a>

## 隐私、联网与常见问题

**只想在本地整理文献，该选哪个操作？**

使用「检查并修复」。默认导入时运行本地检查，自动联网补全和自动在线期刊查询均默认关闭。手动执行「更新元数据」或「补充材料」时，插件可能向所选服务发送 DOI、题名或期刊标识。更新时同步下载 SI、同步提取出版历程这两项默认关闭。

**单独点击「出版历程」会联网吗？**

可能会。默认允许在本地日期不完整且条目有 DOI 时向 Crossref 查询公开日期。只需本地提取时，前往「设置 → Zotero MetaFlow → 出版历程」关闭 Crossref 日期查询。「检查并修复」附带的历程提取始终离线。

<details>
<summary><strong>侧栏按钮或「上次批次」不见了</strong></summary>

先选中一篇可编辑的论文主条目，再到「总览」确认已显示右侧快捷操作面板、底部快捷按钮行和上次批次报告。还要确认对应功能已开启。补充材料归「在线更新」，出版历程归「出版历程」，附件体检归「查重治理」。要查看报告，请选中上次批次实际处理过的条目。

</details>

<details>
<summary><strong>能看到作者热图，为什么投稿周期没有数据？</strong></summary>

作者热图依赖署名和发表年份。计算投稿至接收的天数还需要投稿日和接收日。先对有正文 PDF 的条目运行「出版历程」，核对日期与 DOI，再检查年份筛选和「分阶段周期分析」开关。缺失日期不会按零天计入。

</details>

<details>
<summary><strong>已找到补充材料，为什么没有新增附件？</strong></summary>

先检查条目下是否已有同一文件，再看「在线更新」中的仅 PDF、单文件大小和每篇新增数量限制。需要表格时关闭仅 PDF。只找到部分文件时，可启用「已有结果时也检查出版商网页」。登录页或无权限访问的文件仍需通过出版商确认。

</details>

**哪些版本经过实测？** [Windows 测试记录](docs/CURRENT-STATUS.md)覆盖 Zotero 10.0.11 和 11.0。[v19.9.3 发布说明](docs/releases/metaflow-v19.9.3.md)记录了在 Zotero 11.0 上重复选择条目、折叠再展开期刊面板及切换期刊的验证。Zotero 12 尚待实机验证。

**数据存放在哪里？** MetaFlow 使用独立偏好命名空间与配置目录缓存。见[缓存治理与审计](docs/cache-governance-and-audit-spec.md)。迁移或重置前应确认自定义缓存路径；清理缓存不会还原已保存的文库修改。

<a id="series"></a>

## Zotero Flow 插件生态

**和其他 Flow 插件怎样分工？** MetaFlow 分析文库中已发表论文的出版历程。[PaperFlow](https://github.com/groele/Zotero-PaperFlow) 管理自己的投稿和审稿记录，[BridgeFlow](https://github.com/groele/Zotero-BridgeFlow) 提供阅读与写作工作台。它们均为独立插件。

<a id="architecture"></a>
<a id="development"></a>

## 开发与验证

[正式版发布记录](https://github.com/groele/Zotero-MetaFlow/releases) · [验证矩阵](docs/CURRENT-STATUS.md)

7 个可独立启停的子系统，80 项治理规则，30 项架构守卫。使用项目指定版本的 pnpm，按以下顺序构建和验证。

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run build
pnpm run test:unit
pnpm run test:e2e
python scripts/verify-release.py
```

准备好发布包后，运行 `python scripts/verify-release.py --write-readmes` 同步安装信息和版本徽章。CI 只核对已保存的内容。第三方评级及实测记录需按各自证据单独更新。

宿主测试需要本机安装 Zotero。[模块说明](docs/subsystems.md) · [出版历程存储](docs/publication-timeline-storage.md) · [贡献指南](docs/CONTRIBUTING.md)

五层 TypeScript 架构将宿主入口、微内核、共享服务、隔离领域与工作流、跨领域桥接分离。详见[模块职责](docs/subsystems.md)和[贡献指南](docs/CONTRIBUTING.md)。开发需要 Node.js 22+ 以及 package.json 中锁定的 pnpm 版本。

<a id="license"></a>

## 许可与致谢

Zotero MetaFlow 是独立维护的社区插件，采用 [AGPL-3.0-or-later](LICENSE)。上游及第三方的代码和数据保留各自的权利与许可。

[上游变更](CHANGES_FROM_UPSTREAM.md) · [版权声明](NOTICE) · [第三方组件](THIRD_PARTY.md) · [完整致谢](ACKNOWLEDGEMENTS.md)
