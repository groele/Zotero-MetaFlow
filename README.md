# Zotero MetaFlow

**面向 Zotero 10–12 的学术文献元数据治理、期刊画像与投稿周期分析插件。**

[简体中文](README.md) · [English](README.en.md)

[![Version](https://img.shields.io/badge/version-18.9.0-2f6fed?style=flat-square)](docs/CURRENT-STATUS.md)
[![Zotero](https://img.shields.io/badge/Zotero-10.0--12.*-0ea598?style=flat-square)](https://www.zotero.org/)
[![Tests](https://img.shields.io/badge/tests-1111%20unit%20%7C%2030%20guards-10b981?style=flat-square)](docs/CURRENT-STATUS.md)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-f59e0b?style=flat-square)](LICENSE)

> **v18.9.0 最新变更**：修复 ACS Nano 等期刊 PDF 末页收稿/接收日期漏提取问题，支持按需扫描 PDF 真实尾部并与首页日期合并；结合 v18.8.2 的 90 天 / 64 MiB 缓存升级、网络首发天数纳入分析、自定义列表显示形式与统一窗口栏图标。

[下载安装](#installation) · [双核流水线](#pipelines) · [核心能力](#features) · [快速上手](#quick-start) · [架构与安全](#architecture) · [开发与验证](#development) · [常见问题](#faq) · [系列插件](#series) · [致谢与许可](#license)

---

## 为什么选择 Zotero MetaFlow

从数据库、预印本站点或浏览器剪藏导入的文献往往伴随大小写混乱、化学式上下标丢失、作者姓名倒置、缺少期刊分区与标准缩写、多 PDF 命名混乱以及重复条目等问题。

Zotero MetaFlow 将 **80 项治理规则**、**30 项架构守卫**、**离线 ISO 4 期刊缩写引擎**、**投稿周期分析看板**、**期刊学术画像**、**全库原生无损去重**与**附件体检治理**整合进统一工作流，帮助研究者持续维护干净、可信、可检索的个人文献库。

---

<a id="pipelines"></a>

## 双核流水线：离线治理与在线增强严格解耦

MetaFlow 将全部操作拆分为两条互不交叉的独立流水线，所有能力均在设置页提供独立开关，绝不静默发起未授权网络请求。

| 流水线           | 触发入口              | 网络策略                             | 核心职责                                                                                                                                                                   |
| :--------------- | :-------------------- | :----------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **本地离线治理** | 检查并修复元数据      | **100% 零网络**，断网/飞行模式可用   | 标题大小写与化学式保护、作者姓名与拼音规范、摘要清理、DOI/ISSN/页码标准化、ISO 4 离线期刊缩写、附件角色识别与重命名、原生无损去重                                          |
| **在线学术增强** | 更新元数据 / 快捷工具 | **集中收敛**，显式触发，凭据脱敏传输 | Crossref / OpenAlex / Semantic Scholar 多源元数据补全、EasyScholar 期刊分区与 IF、arXiv/bioRxiv 预印本转正、网页快照复活、TL;DR 提炼、编辑公告与可复现性核验、补充材料获取 |

---

<a id="features"></a>

## 核心能力

### 1. 元数据规范化与 ISO 4 离线缩写

- **80 项治理规则**：覆盖标题 Sentence Case / Title Case、化学式与基因符号保护（如 CO₂、MoS₂、mRNA、pH）、摘要断行修复、作者姓名形态（完整姓名 / 首字母缩写）与防覆盖保护、URL 追踪参数清理、ISSN/ISBN 校验及无损批量转换条目类型。
- **离线 ISO 4 引擎**：内置 JabRef 期刊缩写库与 LTWA 词根推导引擎，无网环境亦可规范期刊全称与缩写。
- **可视化审查与撤销**：报告窗口提供修改前后 Diff 对比、单字段撤销与批量回滚。

### 2. 投稿周期分析看板与出版历程提取

- **多源历程提取与合并**：按人工校正 > 正文首页 > 全文索引 > Crossref > 常规日期的优先级提取收稿、返修、接收、网络首发与正式出版日期，并支持在证据抽屉中溯源与人工校准。
- **分析看板**：从 Zotero 主工具栏或期刊侧栏「投稿周期中位数」直达。支持按**出版集团**或**期刊**分层浏览（按 DOI 去重统计）、周期分布直方图与箱线图、阶段拆解、投稿进度预测、年度趋势、多刊对比及样本核查导出。
- **主列表周期列**：精确显示收稿至接收天数（如 `42 d`）；对不公布接收日期的期刊（如部分 Wiley 期刊），自动回退展示收稿至网络首发/出版天数（默认 `153 d*`，可在设置中切换为 `~153 d`、`153 d` 或隐藏），支持统一数值排序并自动纳入数据分析服务。

### 3. 期刊学术画像（Journal Insights 侧栏）

- 在条目右侧栏展示 JCR 分区、中科院分区、影响因子、CCF 评级、ESI 学科与 Nature Index 收录标识。
- 首行展示本库该期刊的**投稿周期中位数**，点击直接跳转对应期刊分析看板。
- 自动识别并展示 Crossref 撤稿、关注声明与更正公告，支持一键刷新与指标卡片分享。

### 4. 预印本转正、网页快照复活与学术增强

- **预印本转正**：识别 arXiv / bioRxiv / medRxiv 预印本，支持「原位升级」或「新建关联」转正为正式发表文献，完整保留 PDF 批注、笔记与标签。
- **网页快照复活**：解析网页 URL 与 HTML 元数据，将残缺网页条目升级为规范学术论文；支持 `HTTP Last-Modified` 缺失日期补全。
- **TL;DR 与可复现性核验**：按需提取 Semantic Scholar 核心论点（写入子笔记与自定义列），以及基于 FORRT FLoRA 的重复研究/可复现性状态查询。

### 5. 全库原生无损去重

- 深度集成至 Zotero 原生「重复条目」视图，支持一键批量合并全库重复组。
- 可按最早添加、最新添加、最近修改或元数据最完整策略自动择优主条目，完整继承所有附件、笔记、标签与文集归属，支持原生撤销。

### 6. 附件体检与补充材料（SI）治理

- 自动识别主论文与补充材料（SI），按自定义模板安全重命名本地文件并规范条目树标题（支持自动应用或预览确认，不回收附件、不改名外链）。
- 支持按 DOI 查找与获取 Figshare 等开放补充材料。

---

<a id="quick-start"></a>

## 快速上手

1. **查看期刊画像与周期**：在文献库中选中任意期刊论文，右侧「Zotero MetaFlow 期刊索引」即时展示分区、IF 与投稿周期中位数；点击中位数或主工具栏图标即可打开投稿周期分析看板。
2. **离线一键清洗**：选中单篇或多篇文献，右键选择 **Zotero MetaFlow → 检查并修复元数据**（100% 离线）。
3. **联网补全增强**：右键选择 **Zotero MetaFlow → 更新元数据**，按设置页勾选的来源补齐元数据、指标、TL;DR 或转正预印本。
4. **提取出版历程与体检附件**：在右侧「Zotero MetaFlow 元数据操作」面板点击对应快捷按钮即可执行并展开结果抽屉。
5. **全库批量去重**：切换至左侧「重复条目」分类，点击顶部合并按钮一键无损整理。

---

<a id="installation"></a>

## 下载安装与自动更新

1. 前往 [GitHub Releases](https://github.com/groele/Zotero-MetaFlow/releases) 下载最新正式安装包 **[zotero-metaflow.xpi](https://github.com/groele/Zotero-MetaFlow/releases/download/v18.9.0/zotero-metaflow.xpi)**（请勿下载 Source code ZIP）。
2. 在 Zotero 中打开 **工具 → 插件（Tools → Plugins）**。
3. 点击右上角齿轮图标，选择 **Install Add-on From File…** 并选取下载的 `.xpi` 文件。
4. 插件内置更新源（[update.json](update.json)），后续发布新版本时 Zotero 将自动提示更新。

---

<a id="architecture"></a>

## 架构与安全保障

- **五层单向微内核架构**：`Bootstrap → Microkernel → Shared Services & Host ACL → Isolated Domains / Workflows → Pure Bridges`，跨领域零直接耦合，所有宿主补丁收敛于 `src/services/host/`。
- **30 项架构守卫**：自动化校验单文件 360 行上限、纯 TypeScript 源码、严格编译配置、废弃 Gecko API 零残留、中英文 Fluent 键严格对称、设置页 16px/40px 网格规范、确定性 XPI 打包与版本全链路零漂移。
- **凭据脱敏与安全围栏**：含 API Key 的请求经由特权匿名通道（`credential-request.ts`）绕过宿主明文日志；自定义缓存目录严格拦截 Zotero `DataDirectory` 与 `storage/`；写操作前后强制校验可编辑与非回收站状态。

---

<a id="development"></a>

## 运行环境与开发验证

| 项目         | 说明                                                                                              |
| :----------- | :------------------------------------------------------------------------------------------------ |
| **宿主兼容** | 声明兼容 **Zotero 10.0 – 12.***（基于 Zotero 10 开发完善，前瞻适配 Zotero 11 / 12 与 Gecko 153+） |
| **操作系统** | Windows 10/11、macOS、Linux                                                                       |
| **源码版本** | **v18.9.0** · 详见 [当前状态与验证矩阵](docs/CURRENT-STATUS.md)                                   |
| **开发依赖** | Node.js 22+ · pnpm 12.3.4                                                                         |

```bash
pnpm install              # 安装依赖
pnpm build                # 类型检查 + 生产打包 + 生成确定性 XPI 与哈希 + 30 项架构守卫
pnpm test:unit            # 运行 1107 项 Vitest 单元测试
pnpm run guard            # 运行 30 项架构守卫
pnpm run smoke:host       # 校验真实 Zotero omni.ja 宿主契约
pnpm run smoke:launch     # 无头隔离启动 Zotero 冒烟验证
```

---

<a id="faq"></a>

## 常见问题

<details>
<summary><b>为什么期刊侧栏没有显示 JCR / 中科院分区或影响因子？</b></summary>

请确认文献包含有效的期刊名或 DOI，并在 **设置 → Zotero MetaFlow → 期刊指标** 中配置 EasyScholar 密钥。ESI 与 Nature Index 依托内置离线库匹配，无需联网。
</details>

<details>
<summary><b>为什么部分文献在列表中显示 <code>153 d*</code> 而不是普通天数？</b></summary>

部分期刊（如 Wiley 旗下部分期刊）不公开「接收日期」，仅提供「收稿」与「网络首发/正式出版」日期。带 `*` 后缀的浅色天数表示收稿至网络首发/出版的周期天数，可参与周期中位数、分布与对比分析；你可以在 **设置 → Zotero MetaFlow → 投稿与出版历程** 中自定义列表显示形式（`153 d*`、`~153 d`、`153 d` 或不显示）。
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

本项目在规则引擎、期刊缩写、指标展示、去重合并、预印本转正、TL;DR 提取与附件治理等方面受到以下优秀开源项目启发：

- [northword/zotero-format-metadata](https://github.com/northword/zotero-format-metadata) · [zoushucai/zotero-journalabbr](https://github.com/zoushucai/zotero-journalabbr) · [redleafnew/zotero-updateifsE](https://github.com/redleafnew/zotero-updateifsE) · [ChenglongMa/zoplicate](https://github.com/ChenglongMa/zoplicate) · [AllanChain/zotero-arxiv-workflow](https://github.com/AllanChain/zotero-arxiv-workflow) · [syt2/Zotero-TLDR](https://github.com/syt2/Zotero-TLDR) · [Lyz-623/ZotAssets](https://github.com/Lyz-623/ZotAssets) · [JabRef](https://github.com/JabRef/abbrv.jabref.org) & [abbreviso](https://github.com/marcocorvi/abbreviso)

完整致谢与第三方数据许可边界请参阅 [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md) 与 [THIRD_PARTY.md](THIRD_PARTY.md)。

本项目遵循 **[AGPL-3.0-or-later](LICENSE)** 开源协议。Zotero 为 Corporation for Digital Scholarship 的注册商标，本项目为独立开发与维护的社区插件。
