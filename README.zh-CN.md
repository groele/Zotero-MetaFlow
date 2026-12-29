# Zotero MetaFlow 中文速查

**[下载稳定版 XPI](https://github.com/groele/Zotero-MetaFlow/releases/latest/download/zotero-metaflow.xpi)** · [完整图文指南](README.md) · [English](README.en.md) · [安装包校验](README.md#installation)

在 Zotero 打开 **工具 → 插件 → 齿轮 → 从文件安装插件**，选择下载的 `.xpi`。选中一篇论文主条目，在右侧展开 **Zotero MetaFlow 元数据操作**。

> 新条目默认自动在本地整理。希望所有改动都由自己触发时，请在导入前到 **设置 → Zotero MetaFlow → 总览** 关闭「启用新增条目自动处理」。

<a id="choose"></a>

## 先看报告，还是保存修改？

| 目的                     | 在哪里操作                                                                                                |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| 只查问题                 | 右键多篇文献或分类，选 [投稿前合规缺失预检](README.md#tools)，离线预检不改条目                            |
| 先看联网结果             | 在预检报告中点 [联网试算](README.md#tools)核对期刊论文和预印本，不改条目或追踪记录                        |
| 整理题名、作者、刊名缩写 | [检查并修复](README.md#pipelines)在本地按规则保存修改                                                     |
| 补齐卷期页等书目信息     | [更新元数据](README.md#enrichment)联网核对，优先补空。已有内容也可能改变，可先[锁定字段](README.md#tools) |

在「总览」关闭默认开启的[精简右键菜单](README.md#faq)。预检需选中至少两条不同的文献主条目，回收站条目不计入。右键分类时，即使分类里只有一篇也可预检。右键单个可编辑的文献主条目可保护或解锁题名、作者和日期，也可单独追踪期刊论文或预印本。取消单篇追踪不影响分类追踪。

<a id="lookup"></a>

## 从一篇论文继续查找

- **[查作者的其他论文](README.md#authors)** 打开「作者署名 → 本库论文」。在「期刊历程分析 → 作者发文」中可展开论文，切换到「整个当前文库」。同名候选单列。
- **[查 OpenAlex 收录作品](README.md#authors)** 核实 ORCID 或 OpenAlex 作者标识，点击「查询 OpenAlex」。首批最多 100 项，每页 20 项。继续获取下一批需要已验证的 API 密钥。结果不会自动入库。
- **[比较期刊周期](README.md#intervals)** 侧栏点「出版历程」，再打开「期刊历程分析 → 周期总览」。查看有效样本数，点数据点核对论文。分区和影响因子见[期刊指标](README.md#journals)。
- **[查补充材料和数据](README.md#supplements)** 点击「补充材料」，在展开的结果里查看「补充材料清单」。需要附表和原始数据时，关闭「仅导入 PDF」，按需启用关联数据集。

<a id="recover"></a>

## 批量操作后如何恢复一篇？

1. 选中刚处理的论文，在侧栏展开 **上次批次** 核对新旧值。「完整报告」用于查看整批结果。
2. 在侧栏点击独立的 **仅撤销此条目**，立即尝试恢复。它只针对本次会话最近一个可撤销批次，后来手动改过的字段可能跳过。
3. 停止批次会保留已保存的更改。合并条目、附件重命名不在普通撤销范围内，操作前请单独备份文库和附件。要还原有记录且通过校验的文件名，在侧栏展开「附件体检」结果，点「恢复附件名」。

[撤销示例](README.md#review) · [联网与备份](README.md#features) · [常见问题](README.md#faq) · [报告问题](https://github.com/groele/Zotero-MetaFlow/issues)

源码版本 [![源码版本](https://img.shields.io/badge/version-20.0.9-2f6fed?style=flat-square)](docs/CURRENT-STATUS.md)
