"""Keep the bilingual installation records tied to the verified dist package."""
import re
from pathlib import Path

REPO = "https://github.com/groele/Zotero-MetaFlow"
FEED = "https://raw.githubusercontent.com/groele/Zotero-MetaFlow/main/dist/update.json"
SITE = "https://zoteroplugins.org"
BADGE = f"[![Zotero Plugins grade]({SITE}/badge/zotero-metaflow.svg)]({SITE}/p/zotero-metaflow)"
START = "<!-- release:begin -->"
END = "<!-- release:end -->"


def installation(report, english):
    version = report["version"]
    name = report["archive"]
    url = f"{REPO}/releases/download/v{version}/{name}"
    size = f'{report["bytes"]:,}'
    low, high = report["strict_min_version"], report["strict_max_version"]
    title = "Verify the installer" if english else "核对安装包"
    unit = "bytes" if english else "字节"
    feed = "Update feed" if english else "更新源"
    hosts = "Declared range" if english else "清单声明"
    return f"""{START}

**[v{version}]({REPO}/releases/tag/v{version})** · [{name}]({url}) · {size} {unit}

{hosts} · Zotero `{low}` – `{high}` · `{report["addon_id"]}` · [{feed}]({FEED})

<details>
<summary>{title}</summary>

[SHA-256]({REPO}/blob/v{version}/dist/SHA256SUMS.txt) · [SHA-512]({REPO}/blob/v{version}/dist/verification.json)

```text
SHA-256  {report['sha256']}
SHA-512  {report['sha512']}
```

PowerShell · `Get-FileHash ./{name} -Algorithm SHA256`

macOS · `shasum -a 256 {name}`

Linux · `sha256sum {name}`

</details>

{END}"""


def check_readmes(report, source_version, write=False):
    changes = {}
    for name in ("README.md", "README.en.md", "README.zh-CN.md"):
        path = Path(name)
        original = text = path.read_text(encoding="utf-8")
        pattern = r"(?<=img\.shields\.io/badge/version-)\d+\.\d+\.\d+(?=-2f6fed\?)"
        text, count = re.subn(pattern, source_version, text)
        if count != 1:
            raise ValueError(f"{name}: expected one source version badge")
        if name != "README.zh-CN.md":
            if text.count(START) != 1 or text.count(END) != 1 or text.index(START) >= text.index(END):
                raise ValueError(f"{name}: invalid release markers")
            before, _, rest = text.partition(START)
            _, _, after = rest.partition(END)
            if (before + after).count(BADGE) != 1:
                raise ValueError(f"{name}: missing or duplicate MetaFlow grade badge")
            text = before + installation(report, name == "README.en.md") + after
        urls = re.findall(r'\]\(([^)\s]*\.xpi)\)', text)
        latest = f"{REPO}/releases/latest/download/zotero-metaflow.xpi"
        pinned = f"{REPO}/releases/download/v{report['version']}/zotero-metaflow.xpi"
        if urls != ([latest] if name == "README.zh-CN.md" else [latest, pinned]):
            raise ValueError(f"{name}: unexpected XPI link")
        if text != original:
            changes[path] = text
    if changes and not write:
        raise ValueError(f"{list(map(str, changes))}: run python scripts/verify-release.py --write-readmes")
    for path, text in changes.items():
        path.write_text(text, encoding="utf-8", newline="\n")
