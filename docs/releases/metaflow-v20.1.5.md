# Zotero MetaFlow 20.1.5

区分公共请求与认证请求的限流状态，分别保留 429 和 503 的等待时间。避免旧插件实例影响当前请求，共享注册信息不兼容时仍执行本地并发限制。

## Verification

1,709 项测试、TypeScript 检查、变更文件的 ESLint 检查和 8 项宿主契约检查通过。Zotero 11.0.1 隔离文库中通过 18 组联测，覆盖批量处理、附件、合并、网络与取消。第三方服务使用模拟响应。

## XPI

zotero-metaflow.xpi · 3,649,846 bytes

SHA-256  62407f125e66d7471f132c04f7083d200799eac5cba66eb183ca3a4f27976f0b

SHA-512  79ad874cb75ce39239669f32a5a5ab1bb365855f4e88d71f0c23b0bae8ba4de461731cf2099745228aaabc590431ef3cf8d6e791760789da293e497e15e96613
