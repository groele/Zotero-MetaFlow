# Zotero MetaFlow 19.9.10

操作历史和发表时间线仍可单独恢复。恢复前会保存当前数据。

Restore operation history or publication timelines separately. A safety copy is kept before replacement.

## 快照校验

同一秒内创建的快照按清单记录的毫秒时间排序。检查清单、时间、文件大小和 SHA-256，并核对快照中的全部文件与目录。多出文件或校验失败的副本保留在原处，不能恢复，也不计入自动备份保留份数。不要在快照目录里添加说明文件。

默认每 24 小时检查一次，内容变化时备份，保留最近 11 份正常自动备份。手动备份和恢复前副本单独保留。Windows 默认位置为 `D:\Zotero Flow\MetaFlow`。切换根目录不会搬走原件。快照是本地明文，请限制文件夹访问，并单独备份 Zotero 文库。

## Snapshot integrity

Snapshots made within one second use millisecond timestamps for ordering. Recovery checks the complete directory against the manifest, including sizes and SHA-256. Damaged copies and folders with unexpected entries are preserved and excluded from recovery and automatic retention counts. Manual and safety copies are retained separately. Protect plaintext files and back up the Zotero library independently.
