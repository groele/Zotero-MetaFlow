# Zotero MetaFlow 20.0.8

## 作者论文、元数据更新与投稿预检

- 在作者档案中手动查询 OpenAlex 后，连续加载剩余作品时只需核对一次 ORCID 与作者标识的对应关系。每篇论文仍检查署名。如果中途关闭在线查询或更换密钥，本轮加载会停止。再次尝试时重新核对作者。
- 批量更新和单篇更新会复用同一次操作中的查询结果。相同的 Semantic Scholar 请求失败后，撷论步骤不会再重复发送。其他标识符及后续手动重试仍可使用。
- 加快批量检查、查重、作者统计与期刊历程读取。手动更正或撤销日期后，周期显示会随之更新。
- 右键选中的文献需要至少两篇主条目才能做投稿前合规缺失预检。按分类预检仍支持只有一篇文献的分类。
- 本次正式版合并 20.0.6 和 20.0.7 的本地改动。不会自动导入在线作品。

## English

An explicit OpenAlex lookup verifies the author once per continuous load and still checks individual bylines. Changing credentials or disabling online lookup stops the current load. A retry verifies the profile again.

Metadata updates avoid duplicate requests within the same operation. Batch checks, duplicate detection and author statistics reuse prepared data. Preflight for a selection requires two parent items. A collection can still be checked with one paper.

## 验证范围

在 Windows 的 Zotero 11.0 上使用隔离配置验证。通过 1,660 项单元测试、30 项架构检查、249 项宿主测试和 2 项缓存路径测试。OpenAlex 分页次数来自模拟响应，作品覆盖范围取决于该来源的收录与署名信息。未实测 Zotero 10 和 12。

两次构建的安装包逐字节一致。安装包 SHA-256 为 `f15d9b40d9674330c028db900bf2d9d61f2249b3b8c52d43a7f8183b37b6ddd5`。
