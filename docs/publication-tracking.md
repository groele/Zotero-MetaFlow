# Zotero MetaFlow 变更追踪与投稿预检

适用于 Zotero MetaFlow 20.0.9。下列操作均可在 Zotero MetaFlow 内独立完成。

## 核实一位作者

1. 在条目操作栏展开作者信息。署名来自本地 Zotero 条目，先按署名顺序展示，再读取与本篇 DOI 匹配的 OpenAlex 本地缓存。点个人署名下方的「本库论文」可检索该作者在当前文库的作品，点「返回署名」切换作者。打开卡片不会发起在线检索。点击外部作者检索或标识链接会打开相应网站。可在作者设置中关闭卡片。
2. 在「期刊历程分析」选择「作者发文」，核对文库、分类、期刊和年份。作者统计可包含没有出版历程的普通条目，分母可能大于周期样本量。作者筛选支持姓名、别名、机构、期刊、ORCID 及 OpenAlex 作者标识。
3. 先查「待核对」。展开作者档案中的署名依据，点击署名、机构或年份返回对应论文。出处冲突、同篇重复标识、同名未关联和缩写等情况分别解释。作者 CSV 同步导出标识、署名变体和核对原因。

4. 在作者档案点「展开论文」，先查看当前范围，再选「整个当前文库」。本地读取包括没有出版历程的条目，不跨入其他文库。筛选外的论文需要作者标识一致才会并入。仅同名的候选单列，点击题名定位到 Zotero 原条目。可按年份、题名、期刊、署名或 DOI 筛选。
5. 需要核对公开作品时，点击「查询 OpenAlex」。只有作者身份有可核对标识时才能使用。查询发给 OpenAlex 的是作者标识和检索参数，结果不写回条目。返回的作品包含预印本等类型，撤稿与撤回会另作标记。作品按 OpenAlex ID 去重，覆盖以该来源实际收录和作者归属为限。
6. 首批最多 100 项。按 [OpenAlex 的翻页要求](https://help.openalex.org/api/paging/)，继续获取需要已验证的 API 密钥。在设置的「作者」页填写后可点击「加载下一批」或「加载剩余全部」。密钥保存在本机 Zotero 偏好中，密码框只遮挡显示。长列表可停止、继续，搜索仅覆盖已加载的作品。连续加载时只核对一次作者档案，仍逐篇检查署名。更换密钥或关闭在线查询会中止本轮加载，重试时重新核对作者。收起档案会清空在线列表。

| 分组 | 可以据此判断的内容 |
| --- | --- |
| 标识可核对 | 单篇 DOI 与作者匹配，并有有效格式的 ORCID 或 OpenAlex 作者标识。可对照来源，标识本身仍可能有误。 |
| 仅姓名 | 当前依据不足以核实身份。同一姓名组可能包含多位研究者。 |
| 待核对 | 标识或姓名存在歧义，或者同名组中的某些论文缺少可靠关联。请回看原文或出版页面。 |

不同论文可以在标识一致且姓名写法兼容时合并统计。相同机构、共同作者或第一作者位置都不能单独证明身份。只将来源明确标注的通讯作者计入已核对的通讯署名。拼音音节和姓名顺序支持规范化，不会仅凭拼音把汉字姓名和英文署名绑定。身份分组不改写 Zotero 作者字段。

## 读懂期刊历程

从条目操作栏查看收稿、各轮修回、接收、上线和正式出版。相邻已知节点旁显示间隔天数。缺少接收日期时，不会用上线或出版日期代替接收。若日期冲突，先核对原文或手动日期。

点击期刊卡进入同库期刊统计。收稿至接收按每篇论文的起止日期直接计算，其中可能包括作者修稿时间。阶段之间样本可不同，不能相加各段中位数。有效篇数的分母是筛选范围内去重后的记录。各阶段、年度或署名均可返回样本核对。仅在相邻两年各有至少 10 篇有效样本时显示年度变化。近期尚未接收的长周期稿件可能未纳入，估算仅适用于当前样本。

## 投稿前检查一组文献

1. 在「设置 → Zotero MetaFlow → 总览」关闭默认开启的「右键仅显示“检查并修复元数据”和“更新元数据”」。选中至少两条不同的文献主条目，右键选择「Zotero MetaFlow → 投稿前合规缺失预检」。附件、笔记和回收站条目不计入篇数。也可以右键点击左侧分类执行同一命令，分类里只有一篇文献时也能检查。
2. 选择本次要核对的格式预设。切换预设只重算当前报告，不套用全局格式。报告分别统计文章数和问题数，点击题名可定位条目。
3. 先看「优先核对」，再看「可修复」和「等待新信息」。离线检查只读取本机已有数据。没有发现公告不能证明文献从未被更正或撤稿。
4. 需要外部信息时点「联网试算」。它会查询服务并使用正常服务缓存，不保存条目和追踪记录。确认后点「核验并补空」，只处理当前范围内可写、可核实的记录。关闭书目信息更新后，按钮改成「联网核验」。

## 追踪期刊论文和预印本

右键单篇可编辑的期刊论文或预印本，在完整的 Zotero MetaFlow 菜单中开启或取消单篇追踪。批量追踪条目或分类时，在预检报告中操作。分类按其直接成员计算，新增成员会在下一轮纳入。取消单篇追踪后，所属分类的追踪仍然有效。后台联网默认关闭，在设置的在线更新页单独开启。手动试算、核验或重试可以独立使用。

- 后台任务启动后约 90 秒开始，之后每轮结束约 30 分钟再检查，每轮最多选 50 篇。条目变化会触发重新核对。信息已核对、仍待信息、上次失败的常规复查间隔分别为 30 天、7 天和 1 天。实际时刻受 Zotero 运行时间、队列和网络情况影响。
- 期刊论文按 DOI 查询 Crossref，核对题名、科研符号和第一作者姓氏。遇到冲突时保留原值。只补空卷、期、页码或文章号，在线日期与印刷日期分别保存在本地追踪记录中。可选的文章公告核验使用 Crossref 和 OpenAlex，默认关闭。未完成的来源可以重试，已记录的风险不会因一次失败消失。
- 预印本沿用已启用的版本核对服务。找到正式版后可打开 DOI 或在本库定位。追踪不会替换预印本、PDF 或批注。需要转换版本时，使用已有版本审核流程。
- 本地文件 publication-tracking.json 保存库和条目键、追踪范围、锁定字段、核对状态和出处。它随工作目录迁移，也可从数据备份单独恢复。恢复会关闭后台联网。追踪数据不写入 Extra，不通过 Zotero 同步。

## 核对单条记录

右键点击单个可编辑的文献主条目，在完整的 Zotero MetaFlow 菜单中分别保护或解除保护题名、作者和日期。锁定作用于 Zotero MetaFlow 的规则和元数据审核。涉及锁定条目的插件合并会跳过。外部编辑、其他插件和 Zotero 自身操作不受这些锁定控制。批次报告中撤销追踪补齐的卷、期、页码后，同一 DOI 的同值建议会跳过。

在右侧「补充材料」的展开结果中打开「补充材料清单」，查看已发现的文件和处理原因。清单限于已发现的来源，不保证出版社列出了所有材料。本地校验通过且版本证据足够时才跳过重复下载。旧版文件和批注保留。

在右侧「附件体检」的展开结果中点击「恢复附件名」。插件会核对库、条目、路径、文件内容和目标占用情况，无法证明一致的文件保持原样。附件改名记录和材料清单随工作目录迁移，当前不在数据备份中。

## English quick guide

Expand a profile under author statistics to inspect local papers. Widen the search to the current library on demand. Name-only candidates stay separate. OpenAlex retrieval starts only on request using a verified author identifier. The first batch contains up to 100 works. Loading another batch requires a validated API key stored in local Zotero preferences under Authors. Use the remaining count to track progress. Only loaded works are searchable. These results are not imported.

In **Overview**, disable the two-command context menu, which is on by default. Right-click at least two distinct references and choose **Zotero MetaFlow → Audit Submission Compliance Gaps**. Attachments, notes and trashed items do not count. You can also right-click a collection, even one with a single reference. The offline report uses local evidence, keeps the profile selection private to this dialog and separates papers from issue counts. Preview requests may populate service caches but do not modify items or tracking history. Explicit updates fill only verified gaps in volume, issue and pages or article number.

Right-click one editable reference to lock or unlock its title, creators or date. You can also watch or unwatch a journal article or preprint here. Removing a direct watch leaves collection watches in place. Scheduled checks and article notices require separate opt-in. A scheduled run processes up to 50 due records. Restoring tracking from backup disables scheduling. Locks are local to this plugin and profile.

Expand the **Get SI** results in the item pane to open **Supplementary files**. For **Restore filenames**, expand the **Hygiene** results. Filename history and supplementary inventories move with the working directory and are excluded from snapshots.
