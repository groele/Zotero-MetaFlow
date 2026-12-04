# Zotero MetaFlow 17.5.2

## Complete Creator Name Style Support (Full Names & Initials)

- **Metadata Inspector & Review Pipeline**: `inspectMetadata` now respects `metadata.creators.nameStyle` (`"full"` by default), continuing past initials-only sources (e.g. Semantic Scholar or translators) to retrieve full given names from Crossref / OpenAlex, and never proposing downgrades from existing full names to initials.
- **Full-Loop & Safe Fallback**: `tool-update-metadata` no longer breaks early in `mode: "all"` when only initials-only creators were seen, and falls back to initials only when the original item had no real authors and no full-name source is available.
- **Extended Initials Detection**: Recognizes hyphenated (`J.-P.`) and compact (`M.H.`) given-name initials in addition to spaced initials (`M. H.`).
- **Two-Way Formatting (`initials` mode)**: Selecting "Initials" in Creators settings now actively formats Latin given names to initials in online updates, metadata inspection, and local `correct-creators-case` normalization while preserving CJK and single-field institutional names.
- **Generic Settings Examples**: Settings labels in `en-US` and `zh-CN` use generic placeholder names (`John Doe` / `J. Doe`).
- **Verification**: `tsc --noEmit` clean; 148 unit test files / 916 tests passing; 29 architecture guards passing.
