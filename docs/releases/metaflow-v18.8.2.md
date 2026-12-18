## Zotero MetaFlow 18.8.2

- 移除右侧「Zotero MetaFlow 期刊索引」面板底部的「投稿与出版历程」内嵌卡片，保留上方「投稿周期中位数」及直达分析看板的入口。
- 缺少接收日期但已提取到网络首发或正式出版日期的文献（如部分 Wiley 期刊），现已自动纳入数据分析服务（期刊周期中位数、出版集团统计、分布直方图、多刊对比、年度趋势与样本核查），并在主列表周期列默认以 `153 d*` 显示；设置面板新增显示形式（`153 d*` / `~153 d` / `153 d` / 不显示）与浅色字体区分开关，修改后即时刷新。
- 数据缓存周期单位统一调整为天，默认大幅延长至 90 天（3 个月，上限 3650 天）；API 缓存默认容量提升至 64 MiB / 10000 条（上限 512 MiB / 100000 条），操作记录默认保留上限提升至 500 批 / 8 MiB。
- 统一顶部工具栏、Zotero 10 窗口标签栏（`.tab[data-id]`）与分析看板左上角三处图标为同款彩色圆角柱状图与珊瑚粉折线矢量风格。
- 优化出版集团行展开与收起交互：再次点击已选中的集团行可直接收起/展开，扩大折叠箭头点击热区并修复按压跳动脱靶，支持键盘左右方向键操作，同时移除切换重绘时的淡入闪烁与焦点框闪动。
- 全面重写并同步中英文 README 文档，对齐 80 项治理规则、30 项架构守卫与最新功能体系。

## English

- Removed the embedded publication timeline card from the bottom of the Journal Insights item pane while retaining the journal cycle median link.
- Included articles with received and online/published dates (but no accepted date) in analytics services, dashboard charts, journal medians, and the sortable item tree column (`153 d*` by default), with customizable display style (`153 d*`, `~153 d`, `153 d`, or hidden) and muted-color toggle in Settings.
- Switched API cache duration units to days with a 90-day default (up to 3650 days) and expanded default cache capacity to 64 MiB / 10,000 entries (up to 512 MiB / 100,000 entries) and 500 history runs / 8 MiB.
- Unified the toolbar button, Zotero 10 window tab bar icon (`.tab[data-id]`), and dashboard header emblem with the same colorful bar-chart SVG style.
- Improved publisher group expand/collapse UX (re-clicking selected group toggles state, enlarged stable toggle hit target, arrow-key support) and eliminated view-switch flicker.
- Rewrote `README.md`, `README.en.md`, and `README.zh-CN.md` to reflect current v18 capabilities and verified counts.
