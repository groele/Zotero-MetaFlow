# Zotero MetaFlow 19.9.4

## Fixed

- Batch duplicate review now uses Zotero's in-memory groups without creating a temporary search table or issuing table cleanup commands. It checks membership and library ownership before preparing a merge.
- After a failed relationship write or merge, MetaFlow refreshes Zotero's cached relationship types so a later save can succeed.
- Cache migration uses Gecko file APIs for path checks. If both migration and rollback fail, MetaFlow keeps the recovery copy in the destination's staging directory.
- Zotero Plugin Toolkit 7.0.0 removes the installation and debugging link handlers bundled with earlier versions.

## Installation and compatibility

Install the attached XPI through Zotero's plugin manager. No settings migration is required. The installer is byte-identical to the local 19.9.4 r2 build. Users of an earlier 19.9.4 candidate should install this file manually.

The manifest declares Zotero 10.0 through 12.*. On Linux, Zotero 10.0 and 11.0 each passed 34 focused tests with this installer. Equivalent ISBN-10 and ISBN-13 pairs follow the host's matching rules, which differ between these versions. Choose an existing cache folder on Linux. If recovery fails, keep both folders and the .metaflow-migration staging directory until you have checked the files.

Windows packages for Zotero 10.0 and 11.0 passed static host checks. Windows path simulations passed all 16 cases. Live Windows junction handling, macOS and Zotero 12 have not been verified for this build. Native duplicate enumeration depends on internal Zotero interfaces and stops if the expected contract is unavailable.

## Verification

- 1,309 unit tests and 30 architecture checks passed.
- The local Zotero Plugins checker returned code grade A with analyzer 0.13.3 and rules 0.9.1-preview. See the [public listing](https://zoteroplugins.org/p/zotero-metaflow) for the version independently assessed by the directory.
- Installer size is 3,551,866 bytes.

```text
SHA-256  df0e676dd8eb9ae2e0592ec2b6ab123802d06e5ab9f356de93823ea264a32d6e
SHA-512  b63ae60a6f1740d55de45dc5ca0f29a8da1aacd4296f481fcf364b11aeac06c3b99dc4a9218f24f141d6ae849a72e0462b95e06cdae8cc846cdcaa1a1f52bcaa
```
