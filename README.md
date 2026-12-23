# Zotero MetaFlow

**面向 Zotero 10–12 的学术文献元数据治理、期刊学术画像与投稿周期分析平台。**

[简体中文](README.md) · [English](README.en.md)

[![Version](https://img.shields.io/badge/version-19.9.0-2f6fed?style=flat-square)](docs/CURRENT-STATUS.md)
[![Zotero](https://img.shields.io/badge/Zotero-10.0--12.*-0ea598?style=flat-square)](https://www.zotero.org/)
[![Tests](https://img.shields.io/badge/tests-1284%20unit%20%7C%2030%20guards-10b981?style=flat-square)](docs/CURRENT-STATUS.md)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-f59e0b?style=flat-square)](LICENSE)

> **v19.0.0 里程碑大版本**：全面确立「投稿周期分析看板 + 期刊学术画像 + 侧栏操作工作台 + 附件/SI 治理 + 五层零网络微内核」五大核心原创模块；内置双栏 PDF 历史块配对与 120 KB 文末隔离扫描引擎、一键复制 2x 高清概览图、三级投稿周期列兜底与 90 天 / 64 MiB 高容量缓存体系。

[核心原创模块](#original-modules) · [双核流水线](#pipelines) · [完整功能矩阵](#features) · [快速上手](#quick-start) · [下载安装](#installation) · [架构与安全](#architecture) · [开发与验证](#development) · [常见问题](#faq) · [系列插件](#series) · [致谢与许可](#license)

---

在元数据操作侧栏展开“本篇处理记录”，查看最近处理时间、最近保存时间及涉及字段。该摘要复用本地操作历史，不保存题名、字段值或报错正文。保留期限和批次数沿用历史设置，每批最多记录 50 篇，优先保留有变更或提示的条目。没有记录不代表从未处理。可在设置中关闭跨批次摘要，当前批次报告仍可单独使用。

Zotero 11 的批次报告可在新文库标签页选中异常条目，每库一页，保留原页检索和选区。可在批次反馈设置中关闭此入口。题目句首大写默认改用 Ctrl+Alt+T（macOS 为 Cmd+Option+T），留出原生新建文库标签快捷键。已有自定义键位保留。

在反馈与性能设置中开启「批处理安静模式」，短于 850 毫秒的正常任务不弹出进度，长任务保留停止按钮。发生错误、警告、编辑公告、不可逆改名或取消时仍显示结果。

科研题名词表 · 可选恢复材料化学式和表征缩写的大小写。个人词表可在设置中直接填写，已有 CSV 仍最后应用。

元数据操作侧栏 · 当前条目有批次记录时，可展开查看上次提示和字段前后值，或打开完整报告。可在设置中独立关闭。

## 为什么选择 Zotero MetaFlow

学术研究者在日常文献管理中，不仅面临导入条目大小写混乱、化学式损坏、作者姓名不规范、重复条目堆积等基础清洗难题，更缺少**直接在本地 Zotero 文献库内完成期刊投稿周期量化分析、学术诚信风险预警、补充材料治理与规范化体检**的一体化工具。

Zotero MetaFlow 基于原生 Zotero 10–12 现代架构重塑，将 **6 大可独立开关的子系统**、**80 项治理规则**与 **30 项架构守卫**收敛于统一微内核，让文献库从「被动存储」升级为「可量化、可溯源、可辅助投稿决策的个人学术知识底座」。

---

<a id="original-modules"></a>

## 核心原创模块

以下五大模块为 Zotero MetaFlow 围绕真实科研场景从零设计并持续演进的核心原创能力：

### 1. 投稿周期分析看板与出版历程提取引擎（Publication Timeline）

围绕「选刊投稿前最关心审稿有多快」的真实痛点，MetaFlow 构建了从 PDF 底层日期挖掘到交互式统计决策的完整闭环：

- **全栈多源日期挖掘与智能合并**：
  - 按 **人工校正 > PDF 首页 > PDF 文末尾部扫描 > 全文索引 > Crossref 断言 > 常规日期** 的严格优先级融合「收稿（Received）、多轮返修（Revised）、接收（Accepted）、网络首发（Online）、正式出版（Published）」五大里程碑。
  - **120 KB 文末扫描与引文隔离**：按需读取 PDF 真实尾部，优先在 `References` 标题之前定位 `Author Information` / `Notes` 中的历史日期，避免百篇参考文献截断或引文标题误触发冲突。
  - **双栏历史表自动配对**：自动识别 ACS 等出版社 PDF 经 PDF.js 提取后标签与日期分列排布的双栏块，防止 `Published` 误吞收稿日期；原生支持 IEEE、RSC、APS、Nature、Elsevier、Wiley 等多出版社句式与连字符/点分隔日期。
  - **可溯源与人工校准**：每条记录均保留来源与原文片段，支持在侧栏或审计页直接人工校正、撤销，以及强制重新提取。
- **交互式投稿周期分析看板（独立窗口标签页）**：
  - 从 Zotero 主工具栏或期刊侧栏「投稿周期中位数」一键进入，采用明亮清爽的数据可视化界面。
  - 支持**按出版集团 / 按期刊**双模式分层浏览（按 DOI 自动去重统计），集成**周期分布直方图与箱线图、审稿/见刊阶段拆解、自定义投稿日期的进度预测、投稿月份与星期分布、年度趋势折线图、多刊区间对比、样本核查与批量强制重提**。
  - 支持**一键复制 2x 高清概览 PNG 到剪贴板**、Markdown 摘要复制、HTML 报告导出与带 UTF-8 BOM 的审计 CSV 导出。
- **主列表可排序「投稿周期（天）」列**：
  - 优先展示精确的收稿至接收天数（如 `42 d`）；对不公布接收日期的期刊自动回退展示收稿至网络首发/出版天数，或网络首发至正式出版天数（默认 `153 d*` 浅色显示，可在设置中自由切换为 `153 d*`、`~153 d`、`153 d` 或隐藏），全量保持数值排序，且收稿至网络首发/出版数据自动纳入周期中位数与统计看板。

### 2. 期刊学术画像与学术诚信核验（Journal Insights）

在条目右侧栏构建轻量、高信息密度的期刊决策卡片，无需切出 Zotero 即可评估文献发表载体质量：

- **投稿周期直达入口**：首行展示本库该期刊的**投稿周期中位数**，点击即刻跳转至对应期刊的分析看板。
- **离线 + 在线双轨评价指标**：内置 **ESI 学科**与 **Nature Index** 离线期刊数据库（零网络毫秒级匹配），结合 EasyScholar 展示 JCR 分区、中科院分区、影响因子（IF）与 CCF 推荐等级。
- **学术诚信与可复现性预警**：自动识别并高亮展示 Crossref **撤稿（Retraction）、关注声明（Expression of Concern）与更正公告**，并按需接入 FORRT FLoRA 查询重复研究与可复现性状态。
- **一键分享期刊指标卡片**：支持静默复制高清 PNG 指标卡片到剪贴板，或弹出预览框保存/复制纯文本。

### 3. 元数据健康度列与侧栏操作工作台（Meta Health & Actions Pane）

将高频治理动作前置到日常阅读流中，做到「选中即见健康状态，一点即完成修复」：

- **$O(1)$ 主列表元数据健康度列**：在文献列表中直接以语义色标区分撤稿、错误、警告、建议与健康条目，快速筛查问题文献。
- **右侧元数据操作面板**：聚合「检查并修复（离线）」「更新元数据（联网）」双主入口，附带可展开的**缺陷诊断抽屉**（逐条展示缺失字段与单点击修）和**单条目一键撤销**。
- **三枚快捷执行芯片**：内置「补充材料」「出版历程」「附件体检」快捷芯片，执行后就地展开结构化结果抽屉，无需切换视图。

### 4. 附件体检与补充材料（SI）治理（Attachment Hygiene & SI）

针对化学、材料、生医等学科常见的多 PDF 混杂痛点，提供安全可控的附件工作流：

- **离线角色识别与安全重命名**：自动区分**主论文 PDF** 与**补充材料（SI）**，按自定义模板安全重命名本地存储文件并规范条目树标题（支持自动应用或预览确认；严格遵循不回收附件、不改名外链的安全红线）。
- **开放补充材料自动获取**：按 DOI 自动检索并下载 Figshare 等开放平台的补充材料并关联至当前条目，自动隔离无关数据集与风险压缩包。

### 5. 五层微内核架构与高容量分层缓存治理（Microkernel & Cache Governance）

面向 Zotero 10–12 长期演进打造的工程底座，确保功能丰富却稳定克制：

- **五层单向微内核**：`Bootstrap → Microkernel → Shared Services & Host ACL → Isolated Domains / Workflows → Pure Bridges`，领域间仅通过 Port 与 EventBus 通信，全部宿主适配收敛于 `src/services/host/`。
- **30 项自动化架构守卫**：编译期强制校验单文件 360 行上限、严格 TypeScript 配置、废弃 Gecko API 零残留、中英文 Fluent 键严格对称、设置页 16px/40px 网格规范、标准规则零网络围栏与确定性 XPI 哈希。
- **90 天 / 64 MiB 分层缓存与凭据脱敏**：默认 90 天缓存周期（可按天自定义至 3650 天）、64 MiB / 10000 条高容量缓存与 500 条持久化操作历史；含 API Key 的请求经由特权匿名通道绕过宿主明文日志，自定义缓存目录严格禁止指向 Zotero `DataDirectory` 与 `storage/`。

---

<a id="pipelines"></a>

## 双核流水线：离线治理与在线增强严格解耦

MetaFlow 将全部能力划分为两条互不交叉的流水线，所有子系统与规则均可在设置页独立开关，绝不静默发起未授权网络请求。

| 流水线           | 触发入口              | 网络策略                             | 核心职责                                                                                                                                                                  |
| :--------------- | :-------------------- | :----------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **本地离线治理** | 检查并修复元数据      | **100% 零网络**，断网/飞行模式可用   | 标题大小写与化学式保护、作者姓名与拼音规范、摘要清理、DOI/ISSN/页码标准化、ISO 4 离线期刊缩写、ESI/Nature Index 离线匹配、附件角色识别与重命名、原生无损去重              |
| **在线学术增强** | 更新元数据 / 快捷工具 | **集中收敛**，显式触发，凭据脱敏传输 | Crossref / OpenAlex / Semantic Scholar / DataCite / Europe PMC 多源补全、EasyScholar 期刊分区与 IF、预印本转正、网页快照复活、TL;DR 提炼、编辑公告与可复现性核验、SI 获取 |

---

<a id="features"></a>

## 完整基础治理能力

除上述五大核心原创模块外，MetaFlow 同时提供完备的文献库基础治理套件：

- **80 项元数据规范化规则**：覆盖标题 Sentence Case / Title Case、化学式与基因符号保护（如 CO₂、MoS₂、mRNA、pH）、摘要断行修复、作者姓名形态与防覆盖保护、URL 追踪参数清理、ISSN/ISBN 校验、投稿合规预设方案（GB/T 7714、IEEE/ACM、Nature/Science、APA 7、Vancouver）与无损批量转换条目类型。
- **离线 ISO 4 期刊缩写引擎**：内置 JabRef 期刊缩写库与 LTWA 词根推导引擎，无网环境即可规范期刊全称与标准缩写。
- **预印本转正与网页快照复活**：自动识别 arXiv / bioRxiv / medRxiv 预印本并支持「原位升级」或「新建关联」转正为正式发表文献，完整保留 PDF 批注、笔记与标签；可将残缺网页剪藏升级为规范学术条目。
- **Semantic Scholar TL;DR**：按需提炼单句核心论点并写入子笔记与自定义列。
- **全库原生无损去重**：集成至 Zotero 原生「重复条目」视图，支持按最早添加、最新添加、最近修改或元数据最完整策略一键批量合并全库重复组，完整继承附件、笔记、标签与文集归属并支持原生撤销。
- **可视化 Diff 审查与批量回滚**：支持修改前后逐字段对比、单字段撤销与整批回滚。

---

<a id="quick-start"></a>

## 快速上手

1. **查看期刊画像与投稿周期**：选中任意期刊论文，右侧「Zotero MetaFlow 期刊索引」即时展示分区、IF 与投稿周期中位数；点击中位数或主工具栏图标即可打开投稿周期分析看板。
2. **离线一键清洗**：选中单篇或多篇文献，右键选择 **Zotero MetaFlow → 检查并修复元数据**（100% 离线）。
3. **联网补全增强**：右键选择 **Zotero MetaFlow → 更新元数据**，按设置页勾选的来源补齐元数据、指标、TL;DR 或转正预印本。
4. **提取出版历程与体检附件**：在右侧「Zotero MetaFlow 元数据操作」面板点击对应快捷芯片即可执行并展开结果抽屉。
5. **全库批量去重**：切换至左侧「重复条目」分类，点击顶部合并按钮一键无损整理。

---

<a id="installation"></a>

## 下载安装与自动更新

1. 在 [GitHub Releases](https://github.com/groele/Zotero-MetaFlow/releases/latest) 下载最新正式版的 **zotero-metaflow.xpi**。本地候选包位于 [dist/zotero-metaflow.xpi](dist/zotero-metaflow.xpi)，版本与验证范围见[当前状态](docs/CURRENT-STATUS.md)。
2. 在 Zotero 中打开 **工具 → 插件（Tools → Plugins）**。
3. 点击右上角齿轮图标，选择 **Install Add-on From File…** 并选取下载的 `.xpi` 文件。
4. 插件内置更新源（[update.json](update.json)），后续发布新版本时 Zotero 将自动提示更新。

---

<a id="architecture"></a>

## 运行环境与安全边界

| 项目         | 说明                                                                                              |
| :----------- | :------------------------------------------------------------------------------------------------ |
| **宿主兼容** | 声明兼容 **Zotero 10.0 – 12.***（基于 Zotero 10 开发完善，前瞻适配 Zotero 11 / 12 与 Gecko 153+） |
| **操作系统** | Windows 10/11、macOS、Linux                                                                       |
| **当前版本** | **v19.9.0** · 详见 [当前状态与验证矩阵](docs/CURRENT-STATUS.md)                                   |
| **开发工具** | Node.js 22+ · pnpm 12.3.4 · TypeScript 6 · esbuild（生产包 `minify: false` 保持可审计）           |

---

<a id="development"></a>

## 本地构建与验证

```bash
pnpm install              # 安装依赖
pnpm build                # 类型检查 + 生产打包 + 生成确定性 XPI 与哈希 + 30 项架构守卫
pnpm test:unit            # 运行 1284 项 Vitest 单元测试
pnpm run guard            # 运行 30 项架构守卫
pnpm run smoke:host       # 校验真实 Zotero omni.ja 宿主契约
pnpm run audit:dist       # 审计 XPI 产物与依赖边界
```

---

<a id="faq"></a>

## 常见问题

<details>
<summary><b>为什么期刊侧栏没有显示 JCR / 中科院分区或影响因子？</b></summary>

请确认文献包含有效的期刊名或 DOI，并在 **设置 → Zotero MetaFlow → 期刊指标** 中配置 EasyScholar 密钥。ESI 与 Nature Index 依托内置离线库匹配，无需联网。
</details>

<details>
<summary><b>为什么部分文献在投稿周期列显示 <code>153 d*</code> 而不是普通天数？</b></summary>

部分期刊不公开「接收日期」，仅提供「收稿」与「网络首发/正式出版」日期（或仅提供「网络首发」与「正式出版」日期）。带 `*` 后缀的浅色天数表示兜底周期天数，鼠标悬停可查看具体口径说明；你可以在 **设置 → Zotero MetaFlow → 投稿与出版历程** 中自定义显示形式（`153 d*`、`~153 d`、`153 d` 或不显示）以及是否浅色展示。
</details>

<details>
<summary><b>为什么更新插件后，此前漏提取日期的 ACS Nano 等 PDF 点击「重新提取」即可识别？</b></summary>

v19.0.0 内置 120 KB 文末扫描、参考文献隔离与双栏历史块自动配对引擎，且手动点击侧栏「重新提取」或审计页「批量重新提取」会直接穿透旧缓存重新解析并同步刷新主列表列。
</details>

<details>
<summary><b>全库一键去重会丢失 PDF 附件或笔记吗？</b></summary>

不会。批量去重直接调用 Zotero 原生事务合并引擎，所有附件、批注、笔记、标签与文集归属都会无损合并到主条目，并支持撤销。
</details>

---

<a id="series"></a>

## Zotero Flow 系列插件

Zotero MetaFlow 可独立使用，也可与 Zotero Flow 系列其他插件协同覆盖完整科研流程：

| 插件                                                                 | 核心职责                                         |
| :------------------------------------------------------------------- | :----------------------------------------------- |
| [**Zotero MetaFlow**](https://github.com/groele/Zotero-MetaFlow)     | 元数据治理、期刊学术画像、投稿周期分析与全库去重 |
| [**Zotero RefFlow**](https://github.com/groele/Zotero-RefFlow)       | 文献参考文献提取、元数据解析与批量入库           |
| [**Zotero MindFlow**](https://github.com/groele/Zotero-MindFlow)     | 双向链接笔记与交互式知识图谱                     |
| [**Zotero TaskFlow**](https://github.com/groele/Zotero-TaskFlow)     | 敏捷阅读看板、四象限排期与科研番茄钟             |
| [**Zotero ViewFlow**](https://github.com/groele/Zotero-ViewFlow)     | 侧栏实时 CSL 引文预览与一键复制                  |
| [**Zotero CiteFlow**](https://github.com/groele/Zotero-CiteFlow)     | Word 引用频次追踪、拖拽即插引文与标签治理        |
| [**Zotero PaperFlow**](https://github.com/groele/Zotero-PaperFlow)   | 个人投稿时间线记录与同行评审管理                 |
| [**Zotero BridgeFlow**](https://github.com/groele/Zotero-BridgeFlow) | 一体化科研读写与多标签工作台                     |

---

<a id="license"></a>

## 致谢与许可

本项目最初基于 [northword/zotero-format-metadata](https://github.com/northword/zotero-format-metadata) 演进而来，在基础规则、期刊缩写、指标展示、去重合并、预印本转正、TL;DR 提取与附件治理等方面也受到以下优秀开源社区项目的启发：

- [northword/zotero-format-metadata](https://github.com/northword/zotero-format-metadata) · [zoushucai/zotero-journalabbr](https://github.com/zoushucai/zotero-journalabbr) · [redleafnew/zotero-updateifsE](https://github.com/redleafnew/zotero-updateifsE) · [ChenglongMa/zoplicate](https://github.com/ChenglongMa/zoplicate) · [AllanChain/zotero-arxiv-workflow](https://github.com/AllanChain/zotero-arxiv-workflow) · [syt2/Zotero-TLDR](https://github.com/syt2/Zotero-TLDR) · [Lyz-623/ZotAssets](https://github.com/Lyz-623/ZotAssets) · [JabRef](https://github.com/JabRef/abbrv.jabref.org) & [abbreviso](https://github.com/marcocorvi/abbreviso)

完整上游版权声明与第三方数据许可边界请参阅 [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md)、[NOTICE](NOTICE) 与 [THIRD_PARTY.md](THIRD_PARTY.md)。

本项目遵循 **[AGPL-3.0-or-later](LICENSE)** 开源协议。Zotero 为 Corporation for Digital Scholarship 的注册商标，本项目为独立开发与维护的社区插件。
