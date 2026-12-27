## General
prefs-title = Zotero MetaFlow

## Item tree
field-abbr = 缩写
field-first-author = 第一作者
field-last-author = 末位作者
field-author-count = 作者数
    .value = 缩写
    .label = 缩写
field-tldr = 撷论
    .value = 撷论
    .label = 撷论
info-row-tldr = 撷论
    .value = 撷论
    .label = 撷论

## batch
info-batch-init = 初始化中...
info-batch-no-selected = 未发现可执行的任务
info-batch-running = 正在处理中，请耐心等待...
info-batch-finish = 处理完成
info-batch-break = 点击此处结束本次处理
info-batch-stop-next = 将在当前条目处理完成后结束
info-batch-has-error = 存在错误，请在控制台查看错误信息

## dialog
confirm = 确认
cancel = 取消
subscript = 下标
supscript = 上标
bold = 粗体
italic = 斜体
no-case = 保持大小写
small-caps = 小型大写字母
unimplemented = 此功能尚未实现。

info-batch-pending-save = 等待保存...
info-batch-saving = 正在保存...
undo-action-lint-metadata = { $count ->
    [one] 整理元数据
   *[other] 整理 { $count } 个条目的元数据
}
info-batch-cancelled = 已停止：处理 { $processed } 条，跳过 { $skipped } 条
info-batch-duration = 耗时 { $seconds } 秒
report-export = 导出报告与字段变更
report-export-failed = 导出失败，点击重试。
report-prepare-failed = 规则准备失败
report-save-conflict = 条目在保存重试前已被更新，已保留当前文库内容，本次变更未覆盖。请核对后重新运行；冲突字段：{ $fields }。
info-batch-details = 已保存 { $saved }；未变化 { $unchanged }；不适用 { $notApplicable }；提醒 { $warnings }。

completion-notice-open = 点击查看报告 · 5 秒后自动消失

report-search = 搜索标题、条目 ID、规则或消息
report-filter = 筛选报告条目
report-filter-all = 所有条目
report-filter-warning = 有警告的条目
report-filter-error = 有错误的条目
report-filter-changed = 有字段变更的条目
report-previous = 上一页
report-next = 下一页
report-page = 第 { $page } / { $pages } 页 · { $count } 个条目

native-duplicates-merge-all = 一键合并当前库全部重复项
native-duplicates-start = 开始批量合并
native-duplicates-dismiss = 关闭结果
native-duplicates-scanning = 正在扫描当前文库的全部原生重复组…
native-duplicates-empty = 当前文库没有可处理的重复组。
native-duplicates-confirmation = 共 { $groups } 组、{ $items } 个条目。主条目策略：{ $strategy }。自动补齐空字段，冲突字段保留主条目值；附件、笔记、标签、集合及关联交由 Zotero 原生合并保留。不同类型、非重复标记或处理中变更的组将跳过。是否开始？
native-duplicates-progress = 已处理 { $completed }/{ $total } 组，合并 { $merged } 个重复条目，跳过 { $skipped } 组，失败 { $failed } 组。
native-duplicates-stopped = 已停止：处理 { $completed }/{ $total } 组，合并 { $merged } 个重复条目，跳过 { $skipped } 组，失败 { $failed } 组。已完成的合并保留。
native-duplicates-error = 批量合并失败：{ $error }

diag-missing-doi-url = DOI 字段为空（可从网址自动提取：{ $doi }）
diag-missing-doi = 缺少官方学术 DOI 标识符
diag-non-standard-doi = DOI 字段包含多余 URL 前缀或前置字符
diag-missing-creators = 作者字段为空，缺少创作者信息
diag-placeholder-creators = 作者字段仅含未解析的占位符（如 (姓), (名)）
diag-incomplete-creators = 部分作者缺少名字或包含未解析占位符
diag-contaminated-title = 标题包含网页/出版商抓取残留后缀（如 Wiley / ScienceDirect 等）
diag-glued-title = 标题存在英文单词粘连缺空格，建议联网更新或校对
diag-trailing-dot-title = 标题末尾包含多余标点句号
diag-missing-publication = 缺少期刊出版物名称 (Publication Title)
diag-missing-date = 缺少出版日期/年份 (Date)
diag-missing-pagination = 缺少文献定位信息 ({ $fields })
diag-field-volume = 卷号
diag-field-issue = 期号
diag-field-pages = 页码
diag-missing-abstract = 缺少论文摘要 (Abstract)
tldr-note-heading = 💡 撷论 (Semantic Scholar TL;DR)
attachment-role-main-prefix = 正文
attachment-role-supplement-prefix = 补充材料
diag-missing-title = 缺少文献题名 (Title)
diag-unparsed-pdf-title = 题名疑似未解析的 PDF 文件名
diag-doi-in-extra = DOI 仅存于附加字段（可迁移至正式字段：{ $doi }）
preprint-card-inplace-button = 原位升级为正式版（保留批注与笔记）
preprint-card-related-button = 新建关联正式版
actions-pane-undo-last = 仅撤销此条目
actions-pane-view-defects = 展开查看 { $count } 项待完善明细
actions-pane-done-partial = 已完成处理，但仍有 { $count } 项待完善
report-export-md = 导出 Markdown 报告
report-select-failed-items = 在主列表选中异常条目
report-retry-failed-metadata = 重跑异常条目元数据更新
report-retry-item-metadata = 重试
report-undo-batch = 撤销本次全部修改
report-undo-done = 完整恢复 { $restored } 条，部分恢复 { $partial } 条，跳过 { $skipped } 条，冲突 { $conflicts } 个字段。
report-revert-field = 撤销此字段
report-revert-field-done = 已撤销
report-revert-field-failed = 条目已变动，无法撤销
report-undo-retry = 撤销未完成，点击重试
report-diff-before = 原值
report-diff-after = 新值
report-diff-status-saved = 已保存
report-diff-status-dry = 未写入
field-meta-health = 元数据健康
health-col-retracted = 撤稿
diag-editorial-retracted = 学术安全警示：该文献已被撤稿 (Retracted)
diag-editorial-concern = 学术安全警示：该文献存在关切声明 (Expression of Concern)
diag-editorial-correction = 学术出版提示：该文献存在勘误或更正 (Correction)
diag-unconverted-preprint = 未转正的预印本，可检索正式发表版本
diag-unrevived-snapshot = 网页快照条目，可尝试嗅探并复活学术元数据
diag-all-caps-title = 标题疑似全大写英文，建议规范为句首大写
diag-missing-conference = 会议论文缺少会议录或会议名称
diag-missing-book-title = 书籍章节缺少所属书名 (Book Title)
diag-missing-university = 学位论文缺少授予机构/学校名称
diag-invalid-issn = ISSN 校验位无效 ({ $value })
diag-non-standard-issn = ISSN 格式不规范，可本地自动修复
diag-invalid-isbn = ISBN 校验位无效 ({ $value })
diag-non-standard-isbn = ISBN 格式不规范，可本地自动修复
diag-tracking-url = 网址包含追踪参数，可本地清理
actions-pane-preprint-short = 转正
report-save-md = 保存 Markdown 文件
report-export-csv = 导出 CSV
report-stat-items = 条目 { $count }
report-stat-changes = 已保存变更 { $count }
report-stat-warnings = 警告 { $count }
report-stat-errors = 错误 { $count }
review-panel-heading = 审阅元数据变更
review-panel-summary = 共发现 { $items } 篇文献、{ $changes } 项建议变更。请勾选要采纳的字段后应用：
review-panel-apply = 应用所选变更
review-panel-confirm-conflict = 确认覆写存在差异的字段：{ $fields }

report-diff-status-failed = 保存失败

report-diff-status-conflict = 冲突未写入

report-diff-status-intermediate = 中间值

report-diff-status-reverted = 已撤销

report-diff-status-unsaved = 未写入
report-open-tabs = 在新标签页选中异常条目
report-tabs-selected = 已选中 { $selected } / { $total } 条
report-tabs-failed = 未能定位，请检查条目后重试
sidebar-batch-heading = 上次批次
sidebar-batch-counts = { $notes } 条提示 · { $fields } 项变更
sidebar-batch-open = 完整报告
sidebar-batch-more = 另有 { $count } 项，见完整报告
sidebar-batch-error = 错误
sidebar-batch-warning = 警告
sidebar-batch-info = 提示
sidebar-batch-conflict = 保存冲突
sidebar-batch-failed = 保存失败
sidebar-batch-empty = 空值
sidebar-batch-intermediate = 中间步骤
sidebar-batch-cancelled = 批次已取消
sidebar-history-heading = 本篇处理记录
sidebar-history-latest = 最近处理
sidebar-history-saved = 最近保存
sidebar-history-fields = 涉及字段
sidebar-history-failed = 处理时有异常
sidebar-history-cancelled = 该批次已取消
sidebar-history-hint = 请以当前条目为准，历史记录不能直接撤销。

si-manifest-title = 补充材料清单
si-manifest-note = 按最近一次检查列出已发现的文件与来源，未必涵盖全部材料。受限与超限文件 24 小时后可重试，提高大小上限可立即重试超限文件。
si-manifest-close = 关闭
si-manifest-empty = 暂无清单。运行一次“补充材料”后可在这里查看结果。
si-manifest-unavailable = 无法读取或更新补充材料清单，下载结果仍可在附件中查看。
si-manifest-pending = 待处理
si-manifest-attached = 已挂载
si-manifest-existing = 本地已有
si-manifest-oversized = 超过大小上限
si-manifest-restricted = 访问受限
si-manifest-filtered = 已按设置过滤
si-manifest-failed = 未成功，待重试
si-manifest-reference = 仅记录出处
si-manifest-file = 补充文件
si-manifest-data = 关联数据
si-manifest-video = 视频
si-manifest-structure = 结构文件
si-manifest-code = 代码仓储
si-manifest-figure = 图
si-manifest-validator = 已记录强 ETag
si-manifest-payload = 返回的文件内容无效或不完整
si-manifest-timeout = 请求超时
si-manifest-transfer = 下载或挂载失败
si-manifest-publisher = 打开论文出版页
si-manifest-open-code = 查看代码仓储
si-manifest-limit = 当时的单文件上限
