# Zotero MetaFlow 20.0.4

- 切换作者分析范围时，停止读取旧分类。深层分类按原有层级列出，文库或分类标识不匹配时停止分析。
- 在线论文仍由点击触发。筛选已加载作品时，在当前作者档案内复用检索文本。条件不变时，只检查新增的作品。
- 连续两页只包含已加载的作品时，自动翻页暂停。已加载的论文和继续位置都会保留，可手动重试。
- 原有设置、文库和缓存目录保持不变。首批在线作品最多 100 项，继续加载需要已验证的 OpenAlex API 密钥。

[中文指南](https://github.com/groele/Zotero-MetaFlow/blob/v20.0.4/README.md) · [English guide](https://github.com/groele/Zotero-MetaFlow/blob/v20.0.4/README.en.md)

## 安装与核验

- 请在 Zotero 的插件管理器中选择从文件安装。已安装 20 系列的用户可以直接升级。
- 安装包为 `zotero-metaflow.xpi`，共 3,643,108 字节。
- SHA-256 为 `67df9f0d6fa54573d8a2f2a34c29b0156ac69c0f93243851cf369be682531e59`。
- 通过 30 项架构检查和 1,622 项单元测试。在 Windows 的 Zotero 11.0 隔离配置中通过 248 项宿主测试、2 项缓存路径测试，并核对了 8 项宿主接口。其他平台和版本未在本机实测。

## English

Changing the analysis scope stops work on the previous collection. Repeated searches now reuse the text of papers already loaded. If two consecutive pages add no new works, automatic loading pauses and the next cursor remains available for a manual retry.

Download the attached `zotero-metaflow.xpi` and use Zotero’s add-on manager to install it. The manifest targets Zotero 10.0 through 12.*. Online author lookups remain opt-in.
