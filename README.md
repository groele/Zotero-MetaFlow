# <img src="addon/content/icons/metaref-128.png" alt="Zotero MetaFlow" width="36"> Zotero MetaFlow

> 正式版 20.1.5 分别处理公共请求和认证请求的限流，避免账户限流延长整个服务的暂停时间。

在 Zotero 里核对和修复参考文献，从一条署名找到作者的其他论文，或用本库论文的收稿与接收日期比较期刊。

**[下载稳定版 XPI](https://github.com/groele/Zotero-MetaFlow/releases/latest/download/zotero-metaflow.xpi)** · [安装与校验](#installation) · [中文速查](README.zh-CN.md) · [English](README.en.md) · [反馈问题](https://github.com/groele/Zotero-MetaFlow/issues)

<a id="original-modules"></a>

[投稿预检](#tools) · [批量整理](#pipelines) · [复核与撤销](#review) · [正式版](#enrichment) · [补充材料](#supplements) · [作者论文](#authors) · [期刊历程](#intervals) · [常见问题](#faq)

<a id="quick-start"></a>

## 先选操作

| 目的         | 只看报告，不改条目             | 允许保存改动                           |
| ------------ | ------------------------------ | -------------------------------------- |
| 使用本地信息 | [离线预检](#tools)查缺项和冲突 | [检查并修复](#pipelines)按规则整理格式 |
| 核对在线来源 | [联网试算](#tools)预览追踪结果 | [更新元数据](#enrichment)补全书目信息  |

> **第一次使用，建议先做离线预检。** 新条目默认会在导入时自动整理。如果希望全程手动操作，请在导入前到 **设置 → Zotero MetaFlow → 总览** 关闭「启用新增条目自动处理」。

<a id="installation"></a>

## 安装与校验

1. 下载本页的 `zotero-metaflow.xpi`，保留 `.xpi` 扩展名。
2. 在 Zotero 打开 **工具 → 插件**，点击齿轮，选择 **从文件安装插件**，打开下载的文件。
3. 选中一篇可编辑的论文主条目，在右侧展开 **Zotero MetaFlow 元数据操作**。

<!-- release:begin -->

**[v20.1.5](https://github.com/groele/Zotero-MetaFlow/releases/tag/v20.1.5)** · [zotero-metaflow.xpi](https://github.com/groele/Zotero-MetaFlow/releases/download/v20.1.5/zotero-metaflow.xpi) · 3,649,846 字节

清单声明 · Zotero `10.0` – `12.*` · `metaflow@groele` · [更新源](https://raw.githubusercontent.com/groele/Zotero-MetaFlow/main/dist/update.json)

<details>
<summary>核对安装包</summary>

[SHA-256](https://github.com/groele/Zotero-MetaFlow/blob/v20.1.5/dist/SHA256SUMS.txt) · [SHA-512](https://github.com/groele/Zotero-MetaFlow/blob/v20.1.5/dist/verification.json)

```text
SHA-256  62407f125e66d7471f132c04f7083d200799eac5cba66eb183ca3a4f27976f0b
SHA-512  79ad874cb75ce39239669f32a5a5ab1bb365855f4e88d71f0c23b0bae8ba4de461731cf2099745228aaabc590431ef3cf8d6e791760789da293e497e15e96613
```

PowerShell · `Get-FileHash ./zotero-metaflow.xpi -Algorithm SHA256`

macOS · `shasum -a 256 zotero-metaflow.xpi`

Linux · `sha256sum zotero-metaflow.xpi`

</details>

<!-- release:end -->

[发布说明](docs/releases/metaflow-v20.1.5.md) · [历史版本](https://github.com/groele/Zotero-MetaFlow/releases) · [验证记录](docs/CURRENT-STATUS.md) · [开发指南](#development)

<a id="tools"></a>

## 投稿预检与字段保护

先在「总览」关闭默认开启的[精简右键菜单](#faq)。选中至少两条不同的文献主条目，右键选择 **Zotero MetaFlow → 投稿前合规缺失预检**。附件、笔记和回收站条目不计入篇数。也可以右键点击左侧分类执行预检，即使分类里只有一篇文献。

在报告中选择目标格式，点击 **离线预检**。切换预设只重算当前报告，参考文献的最终排版由 Zotero 的 CSL 样式决定。

![IEEE / ACM 预检示例，5 篇模拟论文检出 3 个问题，按处理方式分为三组](docs/assets/preflight-zh-CN.png)

**示例中的 3 个问题，哪些可以直接补？**

- **优先核对** · DOI 和链接指向不同论文。点题名回到原条目，先对照论文首页或出版商页面确认身份。
- **可修复** · 其他信息（Extra）里有 DOI。核对无误后再补入 DOI 字段。
- **等待新信息** · 论文已在线首发，还没有卷页或文章号。保留已有信息，等正式出版后再查。

右键点击**单个可编辑的文献主条目**，在 Zotero MetaFlow 菜单中分别保护题名、作者或日期，再次选择可解除保护。锁只约束 MetaFlow，Zotero 和其他插件仍可编辑这些字段。期刊论文和预印本还可在此开启或取消单篇追踪，所属分类的追踪设置不受影响。

对期刊论文和预印本，可用 **联网试算** 查看追踪结果。这一步可能更新服务缓存，不写入条目或追踪记录。确认后，**核验并补空** 可为符合条件的期刊论文补齐卷、期或页码。关闭书目信息更新后，按钮变为 **联网核验**。

[查看预印本、文章公告、追踪范围和恢复规则](docs/publication-tracking.md)

<a id="pipelines"></a>

## 批量整理题名与作者

先选一篇论文，点击侧栏 **检查并修复**。它会在本地应用已启用的规则，保存题名、作者、刊名缩写等字段的改动。试过一篇后，再多选条目，右键执行 **检查并修复元数据**。

<p align="center"><img src="docs/assets/actions-zh-CN.png" width="360" alt="右侧元数据操作面板，包含离线检查、联网更新、上次批次及附件快捷操作"></p>

**保留材料名称和仪器缩写**

选择句首大写，启用科研术语保护，并将 `NanoSIMS` 加入个人词表。[这条测试](src/domains/metadata-normalization/rules/research-terms.test.ts)展示了处理前后的差别。

| 阶段       | 题名                                                           |
| ---------- | -------------------------------------------------------------- |
| 导入时     | Optical Properties of 2h-mos₂ and res2 by nanosims             |
| 本地修复后 | Optical properties of **2H-MoS₂** and **ReS2** by **NanoSIMS** |

<a id="review"></a>

### 复核一批改动，单独恢复一篇

选中刚处理的一篇论文，在右侧展开 **上次批次**。先看「已保存」的字段和新旧值。点 **完整报告** 可以查看整批结果。

<details>
<summary>看图理解为什么一个题名会有两项变更</summary>

<p align="center"><img src="docs/assets/batch-zh-CN.png" width="340" alt="题名修改记录，先去掉末尾句点，再为 MoS₂ 添加下标"></p>

第一步去掉末尾句点，第二步将 MoS₂ 中的数字标成下标。报告里的 `<sub>2</sub>` 是保存的富文本标记。两步修改的是同一条目的同一个字段。

</details>

- **仅撤销此条目** 是侧栏的独立按钮。点击后立即尝试恢复本次会话最近一个可撤销批次中该条目的改动。后续批次可能替换撤销记录，手动改过的字段可能被跳过。
- **停止批次** 只终止后续处理，已保存的结果会保留。
- **附件体检** 检查断链和重复文件。展开侧栏里的体检结果，点击 **恢复附件名** 可恢复通过校验的文件名。书目记录重复时，请核对[重复条目与批量合并](docs/native-duplicate-batch.md)。合并和附件重命名超出普通批次撤销范围，操作前请备份文库及附件。

<a id="enrichment"></a>

### 补全书目和查找正式版

点击 **更新元数据**，通过 DOI 或 arXiv 编号等线索向在线来源核对书目信息。默认优先补空。**已有值也可能改变**，例如修复作者、移除题名中的网页杂字、还原网页快照或整理更新后的格式。重要字段可先[锁定](#tools)。

题名检索和扫描 PDF 两个后备选项默认关闭。缺少 DOI 时，先核对原文再决定是否扩大检索范围。

处理预印本时，在 **在线更新** 中分别选择书目处理方式与正式版 PDF 策略。要保留原 PDF 和批注，可将正式版 PDF 并列挂载。默认不会在更新书目时同步下载正式版 PDF、补充材料或提取出版历程。

阅读前可以按需获取 Semantic Scholar 的短摘要。还可以单独开启作者在线消歧、撤稿与勘误核查、开放获取状态及基金信息补全，这些联动选项默认关闭。

<a id="supplements"></a>

### 查找补充材料和原始数据

只想找附件时，直接点侧栏 **补充材料**。插件会检查已有链接、出版商来源及开放仓储。展开结果，点击 **补充材料清单** 查看已发现的文件及处理原因。下载仍受文件公开范围和访问权限限制。

<details>
<summary>只收 PDF、保留数据表，或排查为什么没有新增附件</summary>

<p align="center"><img src="docs/assets/supplements-zh-CN.png" width="580" alt="补充材料选项，可限制文件格式、下载数量和大小，或纳入关联数据集"></p>

- 阅读补充说明时可开启「仅导入 PDF」。需要 Excel 表格或原始数据时，请关闭该选项，并按需启用关联数据集。
- 默认每篇最多新增 5 个附件，每个最多 80 MiB。找到链接却没有新增文件时，先检查已有附件、格式与大小限制，再核对出版商网页权限。
- 已有部分文件时，可开启「已有结果时也检查出版商网页」。关联数据集会标为 `related-dataset`。

</details>

<a id="authors"></a>

## 从一条署名找到作者的论文

**从一篇论文出发**，在右侧打开 **Zotero MetaFlow 元数据操作 → 作者署名 → 本库论文**。部分条目显示「主要署名」。

**比较多位作者**，从主工具栏打开 **期刊历程分析 → 作者发文**，按姓名、机构、期刊、ORCID 或 OpenAlex 作者标识筛选。

**先看署名依据，再看篇数。** 「标识可核对」表示可以沿标识回查来源。「仅姓名」可能包含同名研究者。「待核对」表示姓名、标识或论文关联存在疑点。点击署名、机构或年份可回看论文。分组不会改写 Zotero 的作者字段。

1. 点击 **展开论文**，先查看当前筛选范围的记录。切到 **整个当前文库** 后，范围外标识一致的论文会加入结果，仅同名的候选单列。点击题名可定位原条目。
2. 使用 **查询 OpenAlex** 需要可核对的 ORCID 或 OpenAlex 作者标识。点击后才向 OpenAlex 发送作者标识和查询参数，结果不会自动入库。
3. 首批最多获取 **100 项**，每页显示 **20 项**。翻看已加载的页面无需密钥。要继续获取，请在「作者信息」中填写已验证的 OpenAlex API 密钥，再选 **加载下一批** 或 **加载剩余全部**。可以停止和继续，搜索只覆盖已加载的作品。连续两批都没有新作品时，自动加载会暂停。已加载的作品仍可浏览，可点 **重试** 从保留的位置继续。

4. 可粘贴完整 DOI 链接精确定位论文，在线列表也支持 OpenAlex 作品链接。输入 ReS2 可找到 ReS₂，输入 Garcia 可找到 García。加载剩余作品时，符合筛选条件的新结果会逐批出现。缺少年份的作品可在「年份未知」中查看。

![作者档案中的论文列表，可选择本地范围或按需查询 OpenAlex，图中为模拟数据](docs/assets/author-works-zh-CN.png)

图中是模拟数据。Chen Zhang 的 **4/4** 表示当前筛选下匹配到 4 篇本地论文。要查文库外的作品，再点「查询 OpenAlex」。在线结果可能包含预印本，覆盖范围取决于收录情况和作者归属。

<details>
<summary>为什么各位作者的篇数相加，会超过年度总数？</summary>

![模拟年度发文热图，2025 年 Patel, Mira 名下有 8 篇，顶部去重总数为 16 篇](docs/assets/authors-zh-CN.png)

合著论文会出现在每位署名作者的行里，顶部按论文去重。示例中点击 Patel, Mira 行与 2025 年交叉处的 **8**，可打开这 8 篇论文。当年去重后共有 **16** 篇。切到 **合作同发** 可查看共同署名关系。

</details>

<a id="intervals"></a>

## 比较期刊，先看有效样本

在单篇论文的侧栏点击 **出版历程**，检查收稿、修回、接收、网络首发和正式出版的日期与出处。缺少接收日期时，插件不会用上线日期代替。发现冲突可对照原文手动修正。

打开 **期刊历程分析 → 周期总览 → 分阶段周期分析**。默认按年份显示「收稿至接收」。点击数据点或计数即可查看对应论文，也可以导出各阶段 CSV。

![按年份显示收稿至接收天数的中位数、四分位区间及有效样本数量，图中为模拟数据](docs/assets/journal-intervals-zh-CN.png)

**如何读这张图？**

2025 年的 **28/32** 表示 32 篇去重论文中，有 28 篇同时具备有效的收稿和接收日期。这 28 篇的中位数为 **93.5 天**，浅蓝竖条覆盖中间 50% 的样本。2026 年是 **27/31**，中位数 **87 天**。两组论文构成可能不同，仅凭这组模拟数据无法判断期刊是否加快了审稿。

比较时请保持相同的期刊、文献类型和统计阶段，再点开数据点检查样本。各阶段可能使用不同论文，不能把分段中位数直接相加。

**为什么作者有发文，周期却是空的？** 作者年度统计只需要署名与发表年份。计算「收稿至接收」还需要同一篇论文的两个有效日期。缺失日期不会按零天计入。该时长包含可能的作者修稿时间，已发表样本也无法推算拒稿率。

<a id="journals"></a>

### 查看期刊指标

插件按 ISSN、刊名或缩写匹配本地 ESI 学科和 Nature Index 名单，也支持[自定义期刊库](docs/custom-journal-databases.md)。这些信息描述期刊，单篇文章是否收录仍需另行核对。

配置个人 EasyScholar 密钥后，可按需查询中科院分区、JCR、影响因子等指标。可用字段取决于账户权限和数据年份。默认情况下，浏览已保存的指标不会触发新查询。配置密钥并开启「浏览条目时联网补全期刊评价」后，切换条目时可能联网查询缺失的指标。

<a id="settings"></a>

## 设置与自动处理

在 **设置 → Zotero MetaFlow → 总览** 中，「启用新增条目自动处理」控制整个导入流程。若只想停用本地整理，关闭「自动检查并修复元数据」即可。群组文库默认不参与自动处理。

在 **工具交互** 中可配置富文本编辑和快捷键，用于调整上下标、斜体或保留大小写。批量整理标签前，先核对同义词和大小写规则。

<a id="features"></a>

## 联网与数据备份

| 操作                 | 默认行为与可能发送的信息                                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 导入新条目           | 自动本地整理开启。自动联网补全、自动查询期刊指标和自动提取出版历程关闭                                                            |
| 单独点击「出版历程」 | 本地日期不全且有 DOI 时，默认可向 Crossref 查询日期。只用本地数据时，在「出版历程」设置中关闭该选项                               |
| 在线更新与补充材料   | 按启用的来源发送 DOI、预印本编号、期刊标识或题名。可用来源包括 Zotero 转换器、Crossref、arXiv、Semantic Scholar、出版商及开放仓储 |
| 作者档案             | 打开时只读取本地条目和匹配的缓存。OpenAlex 作品查询需手动触发，API 密钥存放于本机 Zotero 偏好中                                   |
| 后台追踪与文章公告   | 默认关闭。启用后可能按 DOI 查询 Crossref 或 OpenAlex。没有查到公告仍需结合原始来源判断                                            |

**检索姓名** 会把姓名带到所选的外部网站，默认为 Google Scholar。[查询 OpenAlex](#authors) 则按作者标识获取收录作品。

**备份能恢复什么？** 工作数据默认位于 Zotero 配置目录的 `metaflow-data` 中。**存储维护** 里的插件快照只包括操作历史、出版历程和追踪数据（含字段锁）。恢复追踪数据后，后台追踪会关闭。追踪记录与锁不随 Zotero 条目同步。

插件快照不包含 Zotero 文库、PDF 或服务密钥。恢复操作历史、清理缓存都不能撤回已保存的字段改动。请单独备份文库和附件。[缓存与迁移说明](docs/cache-governance-and-audit-spec.md)

<a id="faq"></a>

## 常见问题

| 遇到的情况                      | 先检查这里                                                                                               |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 右键只有两个命令                | 在「总览」取消「右键仅显示“检查并修复元数据”和“更新元数据”」。侧栏缺少按钮时，检查对应功能和快捷操作开关 |
| 看不到预检或字段保护            | 使用完整右键菜单。多选文献或右键分类做预检，右键单个可编辑的文献主条目保护字段。[预检步骤](#tools)       |
| 同名论文很多，无法查询 OpenAlex | 展开候选论文，核实 ORCID 或 OpenAlex 作者标识。只有姓名时可先用「本库论文」。[判断署名](#authors)        |
| 找到补充材料链接，附件数没增加  | 检查已有附件、文件类型、大小和访问权限。需要表格时关闭「仅导入 PDF」。[下载设置](#supplements)           |
| 作者有发文，期刊周期为空        | 查看同一篇论文是否具备两个有效日期。缺失日期不会算成零天。[查看有效样本](#intervals)                     |
| 停止了批次，刚才的修改还在      | 停止只影响后续条目。先检查侧栏是否仍有[单条撤销](#review)可用                                            |

<a id="series"></a>

### 相关插件

MetaFlow 可独立安装。要管理自己的投稿轮次，可使用 [Zotero PaperFlow](https://github.com/groele/Zotero-PaperFlow)。阅读和写作工具见 [Zotero BridgeFlow](https://github.com/groele/Zotero-BridgeFlow)。

<a id="development"></a>

## 开发与验证

源码版本 [![源码版本](https://img.shields.io/badge/version-20.1.5-2f6fed?style=flat-square)](docs/CURRENT-STATUS.md) [![CI](https://github.com/groele/Zotero-MetaFlow/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/groele/Zotero-MetaFlow/actions/workflows/ci.yml)

<a id="architecture"></a>

### 架构与测试

7 个可独立启停的子系统，80 项治理规则，30 项架构守卫。开发需要 Node.js 22+ 和 [package.json](package.json) 指定的 pnpm，宿主测试还需安装 Zotero。

<details>
<summary>构建、测试和文档校验命令</summary>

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

`python scripts/verify-release.py --write-readmes` 可同步源码版本徽章与已发布安装包的校验区块。开发版本与正式下载版本可不同。

[模块说明](docs/subsystems.md) · [出版历程存储](docs/publication-timeline-storage.md) · [贡献指南](docs/CONTRIBUTING.md)

</details>

当前版本的实测平台和验证范围见[验证记录](docs/CURRENT-STATUS.md)。

[![Zotero Plugins grade](https://zoteroplugins.org/badge/zotero-metaflow.svg)](https://zoteroplugins.org/p/zotero-metaflow)
[![Downloads](https://zoteroplugins.org/badge/zotero-metaflow/downloads.svg)](https://zoteroplugins.org/p/zotero-metaflow)

<a id="license"></a>

## 来源与许可

Zotero MetaFlow 是独立维护的社区插件，基于 northword 和贡献者的 [Linter for Zotero](https://github.com/northword/zotero-format-metadata)，采用 [AGPL-3.0-or-later](LICENSE)。

出版商解析改编自 [zotero-supplementary-downloader](https://github.com/Israfil-Hossen/zotero-supplementary-downloader) 的部分 MIT 许可规则。姓名规范和通讯作者标记改编自 [zotero-author-profiles](https://github.com/siyuanj/zotero-author-profiles)。作者列与外部检索参考了 [zotero-better-authors](https://github.com/github-young/zotero-better-authors) 和 [zotero-author-browser](https://github.com/StevenGLee/zotero-author-browser) 的设计。

[上游变更](CHANGES_FROM_UPSTREAM.md) · [版权声明](NOTICE) · [第三方组件](THIRD_PARTY.md) · [完整致谢](ACKNOWLEDGEMENTS.md)
