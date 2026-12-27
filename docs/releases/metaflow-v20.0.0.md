# Zotero MetaFlow 20.0.0

## 本次更新

- **作者档案与论文列表** 在「期刊历程分析 → 作者发文」展开论文，先查当前范围或整个当前文库。同名候选单列。核对署名依据后，可点击「查询 OpenAlex」浏览收录作品，支持翻页、搜索、停止和继续。在线结果不会自动导入文库。
- **期刊历程与合作分析** 先关联完整历程，再按所选年份筛选。兼容署名有一致的标识证据时，合作网络使用同一作者节点。切换作者与合作页可复用当前范围的统计，排序后保留同一作者已展开的论文。
- **投稿预检与变更追踪** 支持离线预检、在线变更预览、字段保护、补充材料清单及可核验的附件名恢复。后台追踪和文章公告核验默认关闭。缺少作者会提示一次，已成功保存的标题修正不会因此记作失败。
- **稳定性** 同一条目的追踪依次执行。撤销、恢复备份或关闭窗口后，过期任务会放弃回写。进行中的请求与已完成的缓存分别管理，支持取消并遵守限流等待时间。

## 升级与数据

从 19.9.15 升级可直接安装，原插件 ID、偏好及数据格式保持兼容。建议升级前完成一次备份，保留旧版安装包和备份以便回退。按需查询作品会向 OpenAlex 发送作者标识和检索参数，覆盖范围取决于 OpenAlex 收录与署名归属。只有具备可核对的 ORCID 或 OpenAlex 作者标识的档案才能查询。首批最多返回 100 项，继续加载需要已验证的 API 密钥。已加载的作品可在本地翻页和搜索。

## English

- Inspect bylines and separate namesakes in author profiles. Browse local papers first, then request indexed works from OpenAlex on demand. A matching ORCID or OpenAlex author ID is required. The first request returns up to 100 works. Loading another batch requires a validated API key. Searching or paging through loaded works makes no further requests. Results are not imported automatically.
- Filter publication histories on the selected year axis and reuse a single analysis across author and collaboration views. Consistent identifiers link compatible bylines across teams.
- Review references offline, preview online changes, protect selected fields and inspect supplementary files. Scheduled checks and article notice checks remain opt-in.
- Serialize checks for the same item, discard stale writes after restores or cancellation and keep in-flight requests separate from bounded response caches.

### Compatibility and rollback

No breaking API, preference or data format changes are required for an upgrade from 19.9.15. Keep a backup and the previous installer before upgrading. To roll back, reinstall the earlier XPI and restore the pre-upgrade backup if necessary.

### Verification

The manifest declares Zotero 10.0 through 12.*. See the [installer checksums](https://github.com/groele/Zotero-MetaFlow/blob/v20.0.0/dist/SHA256SUMS.txt) and [update metadata](https://github.com/groele/Zotero-MetaFlow/blob/v20.0.0/dist/verification.json).

- `zotero-metaflow.xpi` · 3,642,433 bytes · SHA-256 `3c104edfc889a041b0f67fc9e776dc5282b9049060100a8dd518def48f6c4090`
- Windows 本地实测 Zotero 11.0。通过 1,608 项单元测试、248 项隔离宿主测试、2 项缓存路径测试、30 项架构检查和 8 项宿主接口检查。
- TypeScript, lint, distribution checks and production dependency audit passed. Local host testing covered Zotero 11.0 on Windows. The full declared version and OS range was not tested locally.
