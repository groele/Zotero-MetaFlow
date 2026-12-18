# Publication timeline storage

The timeline cache lives in publication-timeline.json inside the configured MetaFlow cache directory. The key is the library ID followed by a colon and the Zotero item key. An item ID and a DOI are not stable substitutes for this key.

## Document contract

The format is metaflow.publication-timeline. Both version fields are 2. The recordCount must equal the number of keys in entries. The encoder orders keys deterministically and validates the serialized snapshot before writing.

Each record separates four concerns.

- Identity fields include key, libraryID, itemKey, itemType, journalTitle and doi.
- The optional publishing object stores raw issn and publisher evidence. The group ID and period statistics are derived when browsing. Updating the catalog therefore requires no cache rewrite.
- The auto object holds extraction status, parser version, attachment fingerprint, timestamps, issues and dated evidence. An event carries a source, a calendar date when available and the supporting text.
- The manual object preserves user corrections and the prior automatic snapshot. Clearing automatic evidence retains manual corrections.

## Compatibility and recovery

Reading a version 1 file alone does not modify it. Before the first write the store copies the original into the same directory with the suffix .v1-<SHA256>.bak. Existing backups are never overwritten. The backup digest must match, and the live file must still have its initial fingerprint. On failure the write is rejected. The original backup stays in the original directory if the active cache is later moved.

The store serializes writes using a temporary path. File identity checks include size, last modification time and SHA-256 when the host provides digest support. Invalid documents and unsupported versions enter protected read-only mode. A failed write retains pending edits in memory for a retry. Backups are not automatically restored over newer data.

For recovery, close Zotero and preserve the current file separately. Verify the backup digest against its suffix before using a copy as the active file. A legacy backup does not contain subsequent edits.

## Extending the model

Keep timeline-types.ts, timeline-document.ts, cache-directory-migration.ts and their tests synchronized for format changes. The extraction parser version is independent of the file format. Extend journal-catalog.ts with exact title, identifier and alias records. Publisher group metadata and DOI hints belong in publishers.ts. Do not infer historical ownership from a DOI prefix alone.
