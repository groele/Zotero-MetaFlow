# Zotero MetaFlow 18.1.1+ 维护说明

## 启动与数据隔离

插件身份仍为 metaflow@groele。偏好根为 extensions.zotero.metaflow，默认数据目录为 Zotero 配置目录下的 metaflow-data。升级不复制旧凭据、路径、自动规则选项、非重复标记、历史或索引。重装本版本会继续使用同一新目录。显式选择自定义目录前应确认目标内容。

关闭自动处理后新增导入不进入队列。默认允许本地修复，自动联网补全、自动在线期刊查询和浏览时在线查询均默认关闭。用户手动执行在线命令仍然可能访问服务。旧条目中的 Extra、笔记和附件属于文库，未做批量删除。

## 代码职责

| 目录 | 职责 |
| --- | --- |
| domains/metadata-normalization | 本地字段规则 |
| domains/metadata-enrichment | 远程标识符和网页规则，书目服务在 services/metadata |
| domains/journal-insights | 指标列、期刊面板和查询规则，底层索引在 services/journals |
| domains/duplicate-management | 查重、合并、重复统计、离线附件卫生体检及审阅对话框 |
| domains/publication-timeline | 投稿与出版历程离线 PDF 日期提取、CrossRef 补齐与审稿周期统计 |
| domains/item-governance | 附件角色与命名、类型、实体和库维护命令 |
| domains/editing-tools | 编辑命令和 CSL 工具 |
| domains/workspace-ui | 菜单、快捷键、设置窗口和条目交互 |
| domains/data-maintenance | 缓存清理、目录和路径重置、审计界面 |

规则由 src/rule-catalog.ts 统一装配。纯规则包无需独立窗口生命周期。运行时协调位于 workflows/planning、workflows/execution 和 workflows/automatic。端口注册在 kernel，宿主服务、网络传输、持久化、字段冲突保护和偏好适配分别在 services 下维护。

## 设置使用

七个模块独立启停，总览和数据维护负责跨模块设置。总览每行左侧的开关控制执行，右侧「设置」只切换页面。单击折叠标题不会更改开关。停用后仍可进入对应页，在提示栏恢复。

![七个模块的开关和设置入口](assets/settings-zh-CN.png)

| 页面 | 分组数 | 适用场景 |
| --- | --- | --- |
| 总览 | 5 | 选择模块、配置导入和菜单，按组调整离线与联网步骤 |
| 本地修复 | 11 | 检查条目类型和字段，调整标题、语言、卷期页码、标识符与附件命名 |
| 在线更新 | 9 | 设置字段采纳、预印本与快照、补充检索、在线标识符、摘要、诚信与基金、正式版 PDF、补充材料、服务凭据 |
| 期刊评价 | 3 | 刊名缩写、指标数据源与卡片分享。可按名称筛选指标，选择把列放在主菜单或更多列中 |
| 查重治理 | 2 | 选择重复检测、合并策略和排除记录，检查重复附件或断链 |
| 出版历程 | 1 | 处理日期和统计审稿周期，单独设置是否联网补齐日期 |
| 作者信息 | 4 | 姓名规范、ORCID 消歧、作者列与统计 |
| 工具交互 | 4 | 按需工具、标签、富文本和快捷键 |
| 数据维护 | 4 | 查看报告与可用撤销，调整通知、性能和缓存，核对版本 |

### 三个容易混淆的操作

- 只做离线检查时，在总览配置「检查并修复元数据」。启用在线更新模块后，导入时是否联网仍由自动导入选项控制。
- 想保留预印本并关联正式条目时，先开启书目核验，再到「预印本与网页快照」选择处理方式。想保留原 PDF 和批注时，另到正式版 PDF 设置选择并列挂载。
- 需要复核批量结果时，进入「数据维护」第一组。只有可恢复的批次提供撤销，清理缓存不能还原条目。

默认值更改需同时更新 addon/prefs.js 和 src/services/preferences/preference-defaults.ts。架构守卫逐键比较值。动态菜单位置按命令生成。使用 python scripts/audit-settings.py --output .scaffold/settings-inventory.json 重新生成静态清单。清单不代表所有动态控件已在宿主中操作过。

## 验收

运行 npm run build、npm run test:unit、npm run test:e2e 和 npm run smoke:host。构建生成 dist 内的 XPI 和更新源。实际安装验证须核对 E2E 的打包安装测试结果。候选包生成不代表 GitHub 已发布。
