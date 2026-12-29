# Zotero MetaFlow 20.1.1

## 批量保存、期刊面板和联网查询

- 批量保存会重新核对写权限和目标状态。遇到失败重试时，保留同一文献上后来产生的编辑和草稿。

- 关闭期刊面板时取消未执行的刷新并移除订阅。限制失败提示的缓存数量，按目标条目处理变更，减少大批量修改后的重复扫描。

- 元数据查询和网页翻译入口接入共享请求调度。合并同一轮内的重复查询，避免网络故障长期遮蔽后续结果。

## English

Batch retries preserve later edits. Closing the journal pane cancels pending updates and removes subscriptions. Journal messages use a bounded cache. Metadata lookups and document translation now share request limits with other Flow add-ons.

## 验证范围

通过 1,683 项自动化测试、30 项架构检查。在 Windows 的 Zotero 10.0.6 和 11.0 上通过 8 组宿主契约检查。两个版本之间通过原生本地同步处理器双向交换合成变更，核对跨字段合并、同字段冲突和组库隔离。

三款 Flow 插件可独立使用。共同安装时，已接入的请求在同一个 Zotero 实例内共享并发额度，最多运行 12 个请求，每个来源最多 4 个。未接入的宿主内部请求不计在内。

支持范围声明为 Zotero 10.0 至 12.*。组库测试使用隔离数据，未连接真实团队服务器。Zotero 11 连续测试 8 分钟，未进行多日运行验证。

## 安装包校验

zotero-metaflow.xpi · 3,649,785 bytes

~~~text
SHA-256  daa183931d28bca8188daa18870364b3152ecd3ba70d03678d2031ba78455dbd
SHA-512  9f202a15556c23484e9f2aec672189394a8483d58bcc308125775b637de745d84d566aefec07d51f00410e4e88fd8dc1073e548f0709119d605c8cafb27a0080
~~~
