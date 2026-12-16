# Zotero MetaFlow 18.0.0

This major release reorganizes source responsibilities and settings around metadata normalization, online enrichment, journal insights, duplicate management, editing tools and data maintenance.

Settings use one row of task tabs, single-level cards and BridgeFlow-aligned spacing. The overview introduces five subsystem switches.

## Breaking changes

Preferences now use a new namespace and caches use a new data directory. Previous MetaFlow settings, API credentials and cache data are not imported. Configure services again after upgrading. Existing Zotero library items are retained.

## Compatibility

The declared range is Zotero 10.0–12.*. Native acceptance uses the installed Zotero 10 host. Zotero 11 and 12 have not been tested.

## Verification

TypeScript and architecture checks, unit tests, native settings acceptance and deterministic package verification are performed locally. See the workspace delivery evidence for detailed logs.
