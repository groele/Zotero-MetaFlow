## Zotero MetaFlow 18.9.0

- 修复 ACS Nano、Nano Letters 等期刊 PDF 末页（Author Information / Notes 区域）的收稿与接收日期漏提取问题：当前 2 页未命中完整收稿/接收日期时，按需读取 Zotero 全文缓存真实尾部 28 KB 或 PDF 末页文本，并与首页已提取的发表日期智能合并。
- 递增出版历程解析器版本号（`2.1.0`），重新提取时自动刷新旧版仅扫描前 2 页产生的残缺缓存。
- 补充大文件偏移量尾部读取与首页/末页日期合并单元测试。

## English

- Fixed missing Received/Accepted dates on journals that place submission history in PDF back-matter (such as ACS Nano and Nano Letters): when the first two pages lack Received or Accepted dates, MetaFlow now reads the trailing 28 KB of the Zotero fulltext cache (via byte offset) or full PDF tail on demand and merges it with front-page dates.
- Bumped `TIMELINE_PARSER_VERSION` to `2.1.0` so re-extraction refreshes incomplete cached records from earlier front-only scans.
- Added unit tests covering offset-based tail reading and front/back milestone merging.
