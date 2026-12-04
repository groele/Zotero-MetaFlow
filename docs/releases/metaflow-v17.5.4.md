# Zotero MetaFlow 17.5.4

## User-Controlled Creator Name Style Switches & Preprint Parity

- **Decoupled Local Rule (`rule.correct-creators-name-style`)**: Extracted local creator name-style normalization into an independent standard rule (`correct-creators-name-style`), no longer requiring `correct-creators-case` to be enabled.
- **Full-Name Protection Toggle (`metadata.creators.protectFullNames`)**: Exposed a dedicated checkbox (enabled by default) so users can decide whether existing full given names are protected from being overwritten by initials-only sources.
- **Initials Fallback Toggle (`metadata.creators.allowInitialsFallback`)**: Exposed a dedicated checkbox (enabled by default) controlling whether authorless items fall back to initials when no online source provides full names.
- **Preprint Upgrade Parity**: Extended `finalizeCreatorStyle` to all `inspectPreprint` return paths.
- **Verification**: 148 unit test files / 918 tests passing; `tsc --noEmit` and 29 architecture guards passing.
