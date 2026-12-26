# Zotero MetaFlow 19.9.7

在数据维护中新增独立的本地备份，可分别校验和恢复操作历史、发表时间线。恢复前先保存当前数据，回读不一致时回滚。保留已有工作目录与自定义缓存路径，不复制服务响应或 API 密钥。

Back up operation history and publication timelines locally. Restore one dataset at a time with a safety copy and verification. Existing working folders and custom cache paths stay in place.

Windows 默认根目录为 `D:\Zotero Flow`，各插件可单独更改。默认每 24 小时检查变化，保留 11 份自动快照。备份为本地明文，请使用受限目录。手动与恢复前副本不自动清理。

The backup root is configurable per plugin. By default, automatic checks run every 24 hours and keep 11 automatic copies. Local files are unencrypted. Manual and safety copies are retained separately.
