# Zotero MetaFlow 20.0.1

## 首次启动修复

新建 Zotero 配置时，缓存目录可能尚未创建。20.0.0 在 Linux 上可能因此误锁题名，投稿预检中的字段保护和在线预览控件也会消失。20.0.1 会先核验已存在的父目录，再拼接尚未创建的路径。读取时不会创建目录。遇到符号链接、权限异常或损坏的追踪记录时，仍会保留写入保护。

已安装 20.0.0 的用户可直接升级，无需删除缓存或重建文库。原有插件 ID、偏好和数据格式不变。回退时可从备份恢复升级前的配置。

## 20 系列功能

- **作者档案** 先查看本地论文和同名候选。具备可核对的 ORCID 或 OpenAlex 作者标识时，点击「查询 OpenAlex」才会发送作者标识和查询参数。首批最多 100 项，继续加载需要已验证的 API 密钥。结果不自动导入文库。
- **期刊历程** 分阶段查看有效样本和来源论文，作者与合作分析共用筛选条件。
- **元数据维护** 支持离线投稿预检、在线变更预览、字段保护和补充材料清单。后台追踪和文章公告核验默认关闭。

[20.0.0 完整更新说明](https://github.com/groele/Zotero-MetaFlow/releases/tag/v20.0.0)

## English

On fresh Unix profiles, a missing cache directory could prevent title formatting and hide field locks and online previews. MetaFlow now validates the nearest existing directory before resolving missing components. Unsafe paths, access errors and damaged tracking records still block writes. Upgrade directly without clearing your cache. The add-on ID, preferences and storage format are unchanged.

This release includes local author bibliographies, optional OpenAlex lookup, publication histories, collaboration analysis and submission checks. Retrieving further batches after the first 100 OpenAlex works requires a validated API key.

### Verification

The manifest declares Zotero 10.0 through 12.*. See the [installer checksums](https://github.com/groele/Zotero-MetaFlow/blob/v20.0.1/dist/SHA256SUMS.txt) and [update metadata](https://github.com/groele/Zotero-MetaFlow/blob/v20.0.1/dist/verification.json).

- `zotero-metaflow.xpi` · 3,642,541 bytes · SHA-256 `0d64d33f5ce72e4478da5816354f4cf775013534ff1b138d50c4a5994f9c3767`
- Windows 实测 Zotero 11.0。通过 1,616 项单元测试（含 8 项路径回归）、248 项隔离宿主测试、2 项缓存路径测试、30 项架构检查和 8 项宿主接口检查。
- A clean build from the Git index reproduced the installer. TypeScript, lint, distribution checks and the production dependency audit passed. The local Windows workflow run preceded CSS line-ending normalization. All scripts and other resources matched the final package.
