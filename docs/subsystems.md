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

工作流控制导入及本地批处理。本地修复分 12 组维护具体字段规则。在线更新包含书目策略、版本、摘要、扩展检索和服务配置。期刊评价可按指标名或键筛选，左侧决定启用，右侧勾选时放在列主菜单，未勾选时放在更多列。查重治理维护合并策略和排除记录。工具交互管理按需工具、快捷键与编辑。数据维护管理目录、历史、缓存与诊断。

默认值更改需同时更新 addon/prefs.js 和 src/services/preferences/preference-defaults.ts。架构守卫逐键比较值。动态菜单位置按命令生成。使用 python scripts/audit-settings.py --output .scaffold/settings-inventory.json 重新生成静态清单。清单不代表所有动态控件已在宿主中操作过。

## 验收

运行 npm run build、npm run test:unit、npm run test:e2e 和 npm run smoke:host。构建生成 dist 内的 XPI 和更新源。实际安装验证须核对 E2E 的打包安装测试结果。候选包生成不代表 GitHub 已发布。
