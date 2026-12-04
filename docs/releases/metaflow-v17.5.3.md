# Zotero MetaFlow 17.5.3

## Preferences UI Alignment & Label Fix

- **Visible Sub-Heading**: Fixed `creator-name-style` Fluent binding for XUL `<label>` (direct value instead of `.label` attribute) so the "Creator name style" / "作者姓名格式" heading renders properly.
- **16px / 40px Grid Alignment**: Replaced the nested `.indented-pref` wrapper with `#metaref-creators-name-style-row` and aligned the radio group flush with sibling Level 2 checkboxes (`16px` control edge, `40px` text edge).
- **Consistent Rule Phrasing**: Unified option wording in `en-US` and `zh-CN` (`作者应使用完整姓名（如 John Doe）` / `作者应使用首字母缩写（如 J. Doe）`).
