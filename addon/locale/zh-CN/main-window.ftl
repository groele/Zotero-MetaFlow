## menu
richtext-toolbar-label = 论文标题格式工具栏
menuitem-label = 
  .label = Zotero MetaFlow
menuitem-stdFormatFlow = 
  .label = Zotero MetaFlow：检查并修复元数据
field-nature-index = Nature Index
    .value = Nature Index
    .label = Nature Index

menu-group-primary = 常用操作
menu-group-title = 标题与富文本
menu-group-creators = 作者与创作者
menu-group-publication = 语言与出版物
menu-group-indexing = 期刊索引识别
menu-group-maintenance = 标识符、日期与额外字段
journal-insights-heading =
    .label = Zotero MetaFlow 期刊索引
    .tooltiptext = ESI 学科与 Nature Index 名单识别
journal-insights-loading = 正在读取期刊索引名单…
field-esi = ESI 学科
field-timeline-cycle = 投稿周期
journal-insights-member = 是
journal-insights-unmatched = 暂无匹配记录
journal-insights-unavailable = 数据库暂不可用
journal-insights-basis-ISSN = ISSN
journal-insights-basis-publicationTitle = 期刊名称
journal-insights-basis-journalAbbreviation = 期刊缩写
journal-insights-source = 数据库版本
journal-insights-custom-fallback = 自定义 ESI 文件不可用，已回退到内置名单。
journal-insights-boundary = 仅匹配期刊名单，不代表文章收录或质量评价。
journal-insights-esi-custom = ESI · 自定义数据库
journal-insights-esi-builtin = ESI · Clarivate 2026 年第 6 期
journal-insights-nature-custom = Nature Index · 自定义数据库
journal-insights-nature-builtin = Nature Index · 2026 年 6 月名单
journal-insights-nature-fallback = 自定义 Nature Index 文件不可用，已回退到内置名单。
journal-database-working = 正在校验或读取数据库…
journal-database-choose-title = 选择期刊数据库
journal-database-export-title = 导出内置期刊数据库
journal-database-exported = 已导出内置数据库：{ $path }
journal-database-valid = 校验通过：{ $count } 条期刊记录；来源：{ $source }
journal-database-builtin = 内置数据库
journal-database-error = 数据库操作失败：{ $error }
journal-database-fallback = 自定义 Nature Index 数据不可用，使用内置名单：{ $error }

journal-database-record-error = 记录 { $row }：{ $detail }
journal-database-issue-records = 数据库必须包含 1–100000 条记录。
journal-database-issue-object = 必须是期刊对象。
journal-database-issue-text = 字段 { $field } 必须为文本。
journal-database-issue-esi-required = 缺少学科分类和期刊名称或 ISSN。
journal-database-issue-issn = ISSN 格式不正确，请保留前导零并使用文本。
journal-database-issue-list = 字段 { $field } 必须为文本或文本数组。
journal-database-issue-type = type 必须为 journal 或 conference。
journal-database-issue-nature-required = 缺少期刊名称或 ISSN。
journal-database-issue-journals = 数据库至少需要一条期刊记录，不能只有会议。

journal-insights-match-detail = 匹配依据·{ $basis }
journal-insights-match-issn-detail = 匹配依据·ISSN · { $issn }

journal-insights-scope-note = 期刊层面识别，仅供参考。

menu-show-data-directory = 打开 Zotero 数据目录
    .label = 打开 Zotero 数据目录
menu-show-profile-directory = 打开 Zotero 配置目录
    .label = 打开 Zotero 配置目录

journal-rankings-heading = 评价与指标
journal-indexing-heading = 学科与收录
journal-rankings-empty = 暂无已保存的评级。点击右侧 MetaFlow 图标可补全期刊信息。
journal-rankings-refresh-failed = 期刊信息补全失败，请检查网络和数据源设置后再次点击 MetaFlow 图标。
journal-insights-unnamed = 未填写期刊名称
journal-insights-saved-source = ESI · 条目已保存的信息
journal-rankings-saved-note = 显示已保存的分区及评级，仅供参考。

journal-rankings-cancelled = 本次查询已取消；此前保存的数据仍保留。
journal-rankings-query-complete = 查询完成，下方显示已保存的期刊信息。

journal-insights-api-source = EasyScholar API
journal-insights-basis-API = API 期刊名称查询
journal-insights-basis-saved = MetaFlow 本地期刊评级索引
journal-insights-api-missing = API 尚无此字段的可用数据：可能尚未查询、请求失败、未匹配或账号未启用对应数据集。
journal-insights-api-fallback = API 尚无可用数据，当前显示本地数据库结果；可从右键菜单执行查询。
field-esi-match = ESI 匹配依据
field-nature-match = Nature Index 匹配依据
field-esi-source = ESI 数据来源
field-nature-source = Nature Index 数据来源
journal-share-card = 分享期刊卡片
journal-share-copied = 已生成期刊卡片并复制到剪贴板！
journal-share-copy-image = 复制图片
journal-share-save-image = 保存图片
journal-share-copy-text = 复制文本

journal-share-copied-short = 已复制！

journal-share-image-copied = 图片已复制，可粘贴分享
journal-share-text-copied = 已复制文本卡片
journal-share-failed = 复制失败，请重试或保存图片
journal-share-busy = 正在生成并复制卡片…

journal-issn-unresolved = 未查到可确认的 ISSN，或查询服务不可用；已保留空值。请核对期刊全名或 DOI 后重试。

journal-share-brand = Zotero MetaFlow · 期刊索引
journal-share-footer = 由 Zotero MetaFlow 生成 · 仅供学术参考
journal-share-basis = 匹配依据
journal-share-saved = 图片已保存
journal-share-close = 关闭分享预览

journal-share-preview-ready = 预览已生成，请选择复制或保存
journal-share-save-failed = 图片保存失败，请检查保存位置后重试

journal-refresh-rankings = 强制刷新当前期刊指标（忽略缓存重新获取）
journal-refresh-busy = 正在强制刷新期刊指标…
journal-refresh-done = 已强制刷新「{ $title }」的期刊指标
journal-refresh-local-only = 已刷新「{ $title }」的本地期刊索引
editorial-notice-retracted = ⚠️ 学术预警：该文献已被撤稿 (Retracted)
editorial-notice-concern = ⚠️ 学术预警：该文献存在关切声明 (Expression of Concern)
editorial-notice-correction = ℹ️ 该文献存在官方勘误/更正记录 (Correction)

actions-pane-heading =
    .label = Zotero MetaFlow 元数据操作
    .tooltiptext = 检查并修复元数据 / 更新元数据
actions-pane-check-label = 检查并修复元数据
actions-pane-check-hint = 纯本地离线规范标题、作者、刊名缩写与格式
actions-pane-check-short = 检查并修复
actions-pane-check-mode = 离线
actions-pane-update-label = 更新元数据
actions-pane-update-hint = 联网核验补全书目、转正预印本及期刊指标
actions-pane-update-short = 更新元数据
actions-pane-update-mode = 联网
actions-pane-status-idle = 尚未检查当前条目 · 点击检查
actions-pane-status-readonly = 当前条目为只读，无法修改元数据
actions-pane-status-healthy = 元数据完整 · 点击复检
actions-pane-status-defects = 发现 { $count } 项待优化 · 点击处理
actions-pane-status-last-check = 上次检查：{ $time } · { $summary }
actions-pane-status-last-update = 上次更新：{ $time } · { $summary }
actions-pane-summary-clean = 无需修改
actions-pane-summary-saved = 已保存更新
actions-pane-summary-cancelled = 已停止
actions-pane-summary-failed = 执行异常
actions-pane-summary-warning = 存在警告
actions-pane-running-check = 正在检查并修复元数据…
actions-pane-running-update = 正在更新元数据…
actions-pane-done-saved = 已完成，已保存最新元数据。
actions-pane-done-clean = 已完成检查，当前条目无需修改。
actions-pane-done-cancelled = 本次操作已停止。
actions-pane-done-failed = 执行遇到问题，可在设置页查看最近报告。
actions-pane-chip-si = 补充材料
actions-pane-chip-timeline = 出版历程
actions-pane-chip-hygiene = 附件体检

timeline-pane-heading = 投稿与出版历程
timeline-pane-not-extracted = 尚未提取该文献的投稿与出版时间线。
timeline-pane-received = 收稿
timeline-pane-revised = 修回
timeline-pane-accepted = 接收
timeline-pane-online = 网络首发
timeline-pane-published = 正式出版
timeline-pane-days = { $days } 天
timeline-pane-inverted = ⚠ 日期倒置
timeline-pane-empty = 状态：未提取到明确日期（{ $status }）
timeline-pane-summary = 投稿至接收共 { $days } 天
timeline-pane-summary-manual = 投稿至接收共 { $days } 天（含人工确认）
timeline-pane-conflict = 存在日期冲突或新候选，建议人工复核。
