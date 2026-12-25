# Zotero MetaFlow 19.9.5

## Dependency updates

- Updated the build tool from pnpm 12.3.4 to 12.10.0 to address [GHSA-jg5c-8mvg-5wph](https://github.com/advisories/GHSA-jg5c-8mvg-5wph).
- Raised the minimum es-toolkit version to 1.53.1 to address [GHSA-mc5p-3gj7-h877](https://github.com/advisories/GHSA-mc5p-3gj7-h877). The plugin and build scaffold now resolve to 1.54.0, up from 1.52.0.

## Installation and compatibility

Install the attached XPI through Zotero's plugin manager or use the built-in update check. No settings migration is required. This patch leaves cache migration and native duplicate review code unchanged. The 19.9.4 installer remains available under its original tag.

The manifest declares Zotero 10.0 through 12.*. The integration suite runs on Linux. Live Windows junction handling, macOS runtime behavior and Zotero 12 remain unverified for this build.

## Verification

- The production dependency audit passed locally with the existing high-severity threshold. The release requires successful CI including the Zotero integration suite.
- The local Zotero Plugins checker returned code grade A with analyzer 0.13.3 and rules 0.9.1-preview. The [public listing](https://zoteroplugins.org/p/zotero-metaflow) may assess a different version.
- Installer size is 3,551,907 bytes.

```text
SHA-256  6d9b2db185f4954efb1b4315ce6c3b7314fd7815b0d9b5166abc757b1ae941db
SHA-512  cefe6c6694f8fe9f34de63bd87ed9584d939b75ec115562619cba722797d665556dbf3c89dae73978877313a3fdd650c0369a20b4dbf0b44c6f7c1ea35ee5ca2
```
