# Zotero MetaFlow 17.5.1

## Creator Name Style Preference

- **User-controlled author name style**: The "Creators" settings card gains a new "Creator name style" dropdown with two options — "Prefer full names" (default) and "Accept initials". The control is 100% Fluent-driven with symmetric en-US / zh-CN strings.
- **Source discrimination by name shape**: Online metadata updates now detect initials-only given names (single-letter tokens such as `X.` or `M. H.`, e.g. Semantic Scholar's `X. Subirats`). In "Prefer full names" mode such a creator list is not authoritative and is skipped, allowing a later full-name source (CrossRef / OpenAlex, e.g. `Xavier Subirats`) to win. Other fields from the skipped source are still adopted. In "Accept initials" mode the original behavior is preserved.
- **Safe fallback**: If the only available source returns initials in "Prefer full names" mode, the item's existing authors are left untouched rather than being overwritten with abbreviated names.
- **Detection boundaries**: Full names with middle initials (`Michael H.`), accented letters (`Martí`, `Rosés`), single-field institutional creators, and placeholder creators are never classified as initials.
- **Regression coverage**: 7 new tests (4 integration + 3 detection). Full suite: 148 files / 911 unit tests passing; 29 architecture guards; typecheck and production build clean.
