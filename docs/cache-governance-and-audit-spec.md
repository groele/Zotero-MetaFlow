# Zotero MetaFlow 缓存治理、安全规范与事件留痕架构

版本基线：`17.4.9` · 对齐参考：`Zotero-BridgeFlow` 耐久存储与卫生治理体系

---

## 1. 五类缓存与本地状态分类矩阵

MetaFlow 严格按照数据生命周期、持久化策略、隐私边界与可恢复性，将全部缓存与本地运行状态划分为以下五类：

| 类别 | 存储位置 / 载体 | Schema / TTL 与容量上限 | 淘汰与失效策略 | 安全与隐私红线 |
| --- | --- | --- | --- | --- |
| **1. 在线接口响应缓存** | `<cacheDir>/api-cache.json` | `version: 3`；EasyScholar/Crossref 默认 72h（1–720h 可配）；Semantic Scholar 默认 24h（1–720h 可配）；空结果 5 分钟；1,024 条 / 8 MiB（1–64 MiB 可配），单条 `<= 512 KiB` | LRU 淘汰；仅缓存 HTTP 200 且结构校验通过的响应；支持按命名空间独立清理 | Key 经 `namespace:md5(...)` 哈希，**绝不落盘 API Key 或含凭据 URL** |
| **2. 本地期刊评级持久索引** | `<cacheDir>/journal-rankings.json`（兼容迁移旧版 `Profile/metaflow-journal-rankings-v1.json`） | `version: 1`；上限 20,000 个刊物/会议键；附带 `.bak` 快照 | 显式删除快照（`removed`）防止旧别名复活；支持清空与 JSON 导出备份 | **仅存本机配置目录，不写入 Zotero 同步字段**；清理索引不影响已写入 `Extra` 的评级 |
| **3. 批处理运行历史记录** | `<cacheDir>/operation-history.json` + `.bak` | `version: 1`；默认保留 30 天（1–365 天）、200 批（20–2000 批）、主文件 `<= 2 MiB` | 按时间与容量裁剪；异常退出重启自动标为 `interrupted` | 白名单校验：`normalizeRuntimeRun` **绝不保存文献题名、摘要、PDF 正文、URL 或原始错误文本** |
| **4. 会话内存加速缓存** | 进程内存（`Map` / `WeakMap`） | 请求池（Public 128 条 / 4 MiB；Service 512 条 / 16 MiB）、规则指纹（2048 条）、查重缓存（16 个文库）、卡片 DOM 片段（128/doc）、`DataLoader` 词表 | Zotero `Notifier` 条目变更与首选项修改立即失效；支持独立释放 | 随会话或 `dispose()` 释放；内置词典与自定义文件按批隔离 |
| **5. 缓存与存储治理事件留痕** | `<cacheDir>/cache-audit.json` + `.bak` | `version: 1`；保留期与历史记录一致；上限 200 条 / `512 KiB` | 按时间窗口与字节预算滚动裁剪；支持导出与清空 | `normalizeCacheAuditEvent` 强制枚举白名单：**绝不记录 API 密钥、URL、文献信息或本机绝对路径** |

---

## 2. 四重存储安全防线

1. **自定义目录危险路径围栏（`validateCustomCacheDirectory`）**：
   - 禁止将缓存目录设置为 `Zotero.DataDirectory.dir`（防止混入 `zotero.sqlite` 核心数据库）。
   - 禁止设置为 `Zotero.DataDirectory.dir/storage` 及其任何子目录（防止污染文献附件与阅读器检索）。
   - 拦截事件记入 `cache-audit.json`（`action: "directory-rejected"`, `outcome: "blocked"`）。
2. **读写故障区分与损坏隔离（`cache-io.ts`）**：
   - 严格区分 `missing`、`io-error`、`oversized`、`corrupt` 四种读取结果。
   - 遇到 `io-error` 或 `oversized` 时立即置为写保护（`writeBlocked` / `readOnly`），**严禁以内存空表反向覆盖磁盘原文件**。
   - 遇到 JSON 损坏时先通过 `quarantineCorruptCacheFile` 生成 `.corrupt-<timestamp>-<rand>` 取证副本，优先从 `.bak` 快照自愈恢复并记录 `corrupt-quarantined` / `backup-restored` 审计事件。
3. **高版本降级保护（Forward-Version Protection）**：
   - 当磁盘文件 `version` 高于当前插件支持版本时，自动进入只读保护模式（`readOnly = true`），拒绝改写或误删高版本数据，并在 UI 状态栏及留痕中提示。
4. **受管白名单孤儿文件卫生（`cache-hygiene.ts`）**：
   - 启动延迟 15 秒后及每 10 分钟定期巡检，仅清理超过 1 小时的受管 `.tmp` / `.metaflow-write-probe-*.tmp` 临时文件，并保留最近 7 天内最多 3 份 `.corrupt-*` 隔离样本；**绝不触碰非 MetaFlow 白名单文件**。

---

## 3. 事件留痕规范（`cache-audit.json`）

- 所有治理动作（分项清理、定时/手动过期清理、目录切换/重置/拦截、策略修改、损坏隔离、备份恢复、旧版迁移、只读保护、JSON 导出）统一通过 `recordCacheAuditEvent()` 记录并通过 `TypedEventBus` 广播 `cache:audit-recorded`。
- 设置页「缓存与维护」标签实时展示分类指标、最近 12 条事件留痕时间线及导出/清理按钮。
