![Zotero MetaFlow · 整理文献，找回补充材料，读懂出版历程](docs/assets/cover-zh-CN.svg)

**简体中文** · [English](README.en.md) ｜ [下载正式版 XPI](https://github.com/groele/Zotero-MetaFlow/releases/latest/download/zotero-metaflow.xpi) · [安装与上手](#quick-start) · [原创功能](#original-modules) · [功能整合](#features)

# Zotero MetaFlow

Zotero MetaFlow 是一款面向科研文库的 Zotero 插件。选中一篇论文，就能在右侧修正题名和作者、补齐 DOI、查找补充材料。打开一个研究方向的分类，还能比较期刊的投稿周期，查看哪些作者持续发表，以及每个统计数字来自哪些论文。

**第一次使用** [安装插件](#quick-start)后，选一篇带 PDF 的期刊论文，点击「检查并修复」，再展开「上次批次」核对原值和新值。检查会保存符合规则的修改，建议先用少量条目试跑。

| 我想做什么         | 从哪里开始                                 |
| ------------------ | ------------------------------------------ |
| 整理新导入的论文   | [检查](#pipelines) · [核对与撤销](#review) |
| 找附表和原始数据   | [补充材料与数据集](#supplements)           |
| 比较期刊、追踪作者 | [投稿周期](#intervals) · [热图](#authors)  |
| 了解联网与排错     | [联网与常见问题](#faq)                     |

<a id="pipelines"></a>

## 一篇论文，先整理，再按需联网

<p align="center">
  <img src="docs/assets/actions-zh-CN.png" width="378" alt="Zotero 条目侧栏的元数据操作面板，显示上次检查、批次变更、单条撤销和三项快捷操作">
  <img src="docs/assets/journal-zh-CN.png" width="270" alt="期刊索引按 ISSN 识别 Physical Review Letters，展示 ESI 学科和 Nature Index 收录状态">
</p>

示例中，MetaFlow 已按 ISSN 识别出 _Physical Review Letters_ 的 ESI 学科和 Nature Index 收录状态。在线评级尚未保存，仍可查看这些本地匹配结果。

- **检查并修复 · 离线** 按启用的规则处理题名大小写、作者姓名、刊名缩写和链接，检查标识符格式。适合刚导入的一批文献。
- **更新元数据 · 联网** 用 DOI、预印本编号等线索向外部来源查询。可分别选择是否更新期刊指标、提取出版历程或下载补充材料。
- **查看变更** 展开「上次批次」核对提示与变更。只想恢复当前论文时，核对无误后再点击「仅撤销此条目」。[查看操作示例](#review)。

### 题名里的化学式和缩写怎么办？

以材料学论文为例，选择句首大写，开启科研术语保护，并把 `NanoSIMS` 加入个人词表。

| 处理阶段   | 题名                                                           |
| ---------- | -------------------------------------------------------------- |
| 导入时     | Optical Properties of 2h-mos₂ and res2 by nanosims             |
| 本地修复后 | Optical properties of **2H-MoS₂** and **ReS2** by **NanoSIMS** |

这里保留了原有下标，也恢复了晶相、元素符号与仪器名称的大小写。这个例子来自[科研术语测试](src/domains/metadata-normalization/rules/research-terms.test.ts)，可以照着试。

<a id="original-modules"></a>

## 原创功能与工作流

以下介绍 MetaFlow 在已有规则引擎上设计的交互与分析流程。底层开源项目、适配代码和数据来源见[功能整合](#features)。侧栏和设置页截自隔离的 Zotero，分析图由插件组件使用模拟数据绘制。

<a id="intervals"></a>

### 01 从论文原文追溯投稿周期

点击「出版历程」，从 PDF 或可用的结构化全文中提取投稿、修回、接收、发表等日期。在条目里核对日期证据，有误时可手动修正。从主工具栏打开「期刊投稿分析」，选择「投稿至接收」并开启「逐年分组」，即可比较不同年份的样本。

![分阶段周期分析，1993 至 2026 年，折叠了两段共 20 个无样本年份，展示各年中位数、四分位区间和样本量](docs/assets/trend-zh-CN.png)

**怎样读这张图？** 2025 年的 `52/52` 表示组内 52 篇论文都有可用的投稿和接收日期，蓝点表示中位数 **116 天**，浅蓝竖条表示中间 50% 的样本范围。2013 年虽然高达 210 天，`1/1*` 却提醒你只有一篇有效样本。

- **跨度很大时**，折叠空白年份，斜纹区仍标明缺口。点击数据点或表格计数可回看论文，也可导出各阶段 CSV。
- **比较期刊时**，先看有效篇数和覆盖率。日期倒置、DOI 不符或待核验的记录会从阶段统计中排除。首次修回和首次决定是不同事件，已发表样本也无法反映拒稿率。

<a id="authors"></a>

### 02 从一个研究方向找到持续发文的作者

切到「作者发文」，按当前分类或整个文库查看作者的年度分布。即使论文没有投稿、接收日期，只要有作者和发表年份，也能进入年度热图。

![多作者年度发文热力图，按作者展示 2017 至 2026 年发文量，顶部按论文去重](docs/assets/authors-zh-CN.png)

例如，点击 **Patel, Mira × 2025** 的 **8**，可查看对应的 8 篇论文。顶部的 **16** 是当年去重后的论文数，合著论文只计一次。点击作者姓名还能查看署名位置分布，通讯作者仅采用有明确标记的记录。

<a id="supplements"></a>

### 03 补充材料和关联数据集分开收集

在条目面板点击「补充材料」，即可单独查找 SI。MetaFlow 会检查已有链接、期刊附件直链和开放仓储。仍缺文件时，可允许解析出版商页面，也可以在已有结果的情况下继续查找。

<p align="center"><img src="docs/assets/supplements-zh-CN.png" width="596" alt="在线更新中的补充材料设置，包括 PDF 筛选、出版商网页回退、关联数据集、文件数与大小限制"></p>

| 你的需求                   | 建议设置                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------- |
| 只阅读补充说明             | 开启「仅导入 PDF」，也可导入支持解包的压缩包中的 PDF。                                         |
| 复现实验，保留表格与源数据 | 保留多种格式，按需开启关联数据集。数据集会单独标为 `related-dataset`。                         |
| 批量整理，限制下载量       | 默认每篇最多新增 5 个附件，每个最多 80 MiB。能计算内容指纹时按内容去重，已有文件不占新增名额。 |

<a id="review"></a>

### 04 核对批量修改，只撤销当前论文

多选条目，右键执行「检查并修复元数据」。完成后单击其中一篇，在右侧「元数据操作」展开「上次批次」。侧栏优先显示需要留意的提示和变更，最多展示四项。点「完整报告」可查看整批结果。

<p align="center"><img src="docs/assets/batch-zh-CN.png" width="365" alt="上次批次展开后显示题名修改的原值、新值和完整报告入口"></p>

图中的 **2 项变更** 都发生在题名上。第一步去掉末尾句点，第二步为 MoS₂ 的数字加上下标。报告中显示的 `<sub>2</sub>` 是下标标记。核对最终结果时看「已保存」的「新值」。

**「仅撤销此条目」会直接发起撤销。** 撤销只处理可恢复的已保存变更，之后手动修改的字段可能被跳过。取消运行只会中止后续操作，已经保存的结果会保留。

「附件体检」可离线排查断链、重复文件，并区分正文与补充材料。条目查重则用来核对同一篇论文的多条书目记录。批量操作后，可从报告查看提示和变更，优先处理需要人工判断的条目。

附件文件重命名无法随批次撤销。批量合并条目或整理文件前，建议先备份文库与附件。

<a id="features"></a>

## 功能整合与来源

**投稿前核查参考文献**时，可用 GB/T 7714、IEEE / ACM、Nature / Science、APA 7 或 Vancouver 等预设组合作者格式、刊名缩写和题名规则，再运行「提交前合规预检」查找缺失字段。最终的参考文献排版仍由 Zotero 的 CSL 样式控制。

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

<a id="installation"></a>
<a id="quick-start"></a>

## 安装与上手

<!-- release:begin -->

**[v19.9.6](https://github.com/groele/Zotero-MetaFlow/releases/tag/v19.9.6)** · [zotero-metaflow.xpi](https://github.com/groele/Zotero-MetaFlow/releases/download/v19.9.6/zotero-metaflow.xpi) · 3,553,116 字节

清单声明 · Zotero `10.0` – `12.*` · `metaflow@groele` · [更新源](https://raw.githubusercontent.com/groele/Zotero-MetaFlow/main/dist/update.json)

<details>
<summary>核对安装包</summary>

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

1. 下载上方的 XPI，展开「核对安装包」比对 SHA-256。校验值不一致时请停止安装。
2. 打开 Zotero 的「工具 → 插件」，点击齿轮菜单，选择「从文件安装插件」，选中下载的 XPI。
3. 在「设置 → Zotero MetaFlow → 总览」选择要启用的功能。先对少量条目执行「检查并修复」，确认结果后再多选条目批量运行。
4. 需要查缺补漏时执行「更新元数据」。要同时下载 SI，请在「在线更新」里打开对应选项。

### 常用设置在哪里

[查看九个页面的功能分组与设置示例](docs/subsystems.md)

<p align="center"><img src="docs/assets/settings-zh-CN.png" width="578" alt="MetaFlow 总览中的七个模块开关、用途说明与设置入口"></p>

- **总览**决定哪些模块可以运行。点击每行右侧的「设置」调整规则。要在导入时联网，另行打开「自动导入与后台处理」中的对应开关。
- **在线更新**将预印本处理和正式版 PDF 替换分开。前者决定如何处理书目条目，后者决定如何处理附件。
- **查重治理**集中管理重复检测与合并。需要查看最近的批次报告或撤销可恢复的更改时，打开「数据维护」。

**第三方代码检查**

[![Zotero Plugins grade](https://zoteroplugins.org/badge/zotero-metaflow.svg)](https://zoteroplugins.org/p/zotero-metaflow)

[v19.9.5](docs/releases/metaflow-v19.9.5.md) 的安装包通过了 Zotero Plugins 公开检查器的本地代码检查，结果为 **A**。上方徽章显示目录最近一次公开评级，点击可核对受评版本。

<a id="faq"></a>

## 联网与常见问题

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

<a id="series"></a>

**和其他 Flow 插件怎样分工？** MetaFlow 分析文库中已发表论文的出版历程。[PaperFlow](https://github.com/groele/Zotero-PaperFlow) 管理自己的投稿和审稿记录，[BridgeFlow](https://github.com/groele/Zotero-BridgeFlow) 提供阅读与写作工作台。它们均为独立插件。

<a id="architecture"></a>
<a id="development"></a>

## 开发与验证

源码版本 [![Version](https://img.shields.io/badge/version-19.9.6-2f6fed?style=flat-square)](docs/CURRENT-STATUS.md) [正式版发布记录](https://github.com/groele/Zotero-MetaFlow/releases)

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

<a id="license"></a>

## 许可与致谢

Zotero MetaFlow 是独立维护的社区插件，采用 [AGPL-3.0-or-later](LICENSE)。上游及第三方的代码和数据保留各自的权利与许可。

[上游变更](CHANGES_FROM_UPSTREAM.md) · [版权声明](NOTICE) · [第三方组件](THIRD_PARTY.md) · [完整致谢](ACKNOWLEDGEMENTS.md)
