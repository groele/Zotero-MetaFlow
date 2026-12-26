# Zotero MetaFlow 19.9.8

「数据存储与备份」按备份位置、自动备份和备份记录排列。先校验所选快照，再执行恢复。切换目录或刷新列表后需重新校验。

可单独恢复操作历史或发表时间线。确认后只替换选中的数据，并先保留当前副本。

Windows 默认保存到 `D:\Zotero Flow\MetaFlow`，可选择其他根目录。默认每 24 小时检查一次，内容变化时创建备份，保留最近 11 份自动备份。手动和恢复前副本单独保留。备份为本地明文，请限制目录访问并另行备份 Zotero 文库。

## Storage and backup

Choose a folder, set the schedule and verify a snapshot before restoring it. Changing folders leaves existing files in place. Automatic backups keep the latest 11 changed snapshots by default. Local snapshots are unencrypted.

Restore operation history or publication timelines separately, with a safety copy before replacement.

Tested in an isolated Zotero 11.0 profile on Windows. The manifest declares Zotero 10.0–12.*.
