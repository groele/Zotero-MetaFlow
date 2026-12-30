# Zotero MetaFlow 20.0.9

## 取消预印本关联后可以继续处理其他条目

从预印本关联正式发表记录时，MetaFlow 会先在当前文库查找相同 DOI 的条目。此前，即使已经取消，后续任务也要等 Zotero 返回查询结果才能开始。现在取消会立即停止等待。搜索和装载候选条目共用 15 秒时限。超时后会提示重试，迟到的结果不会创建条目或建立关联。

如果已经进入写入事务，MetaFlow 会等保存完成或回滚后再开始下一个任务，避免两次操作互相覆盖。

## 回归检查

预印本测试只替换插件自己的请求和指定条目的查询。每组宿主测试核对逐条报告与总数。测试停滞时，独立监测记录最近的用例或钩子及主线程心跳。旧版可以复现队列阻塞和四条测试报告丢失。另一次 Windows 隔离测试捕捉到 Gecko 在高负载磁盘上写入启动缓存时主线程等锁。每次宿主测试现在使用系统临时目录中的独立启动缓存，不改变日常 Zotero 配置。

## English

Cancelling a preprint publication lookup now releases the command queue while the underlying read is still pending. The DOI search and item load share a 15-second limit. Late results cannot create records or links. Once a write begins, the next task waits for commit or rollback.

The native suite isolates its fixtures and checks individual test reports against the summary. Each host run now uses its own temporary Gecko startup cache to avoid contention on a busy source volume. This setting applies only to isolated tests.

## 安装包校验

在 Windows 的 Zotero 11.0 隔离配置中通过 249 项宿主测试和 2 项缓存路径检查。逐项报告与汇总一致。另通过 1,668 项单元测试、30 项架构检查和 7 项测试监测检查。未实测 Zotero 10 和 12。

安装包 SHA-256 为 `50147bbf1dcc49e81fd63cd9d67c42a29c56967d31b1eaea6936f9df6a1fb314`。
