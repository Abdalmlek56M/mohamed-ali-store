# Phase 12 media follow-up

| Observation | Change | Regression coverage |
| --- | --- | --- |
| `P02-QA-OBS-01` | Stock-item and assembly photo deletion use the catalog maintenance reference check for each file. Catalog product images, taxonomy assets and content assets (including trash) are checked alongside the existing module guards. A live reference to the full WebP protects its original. | `CatalogMediaSafetyPostgreSqlTests` exercises a shared WebP kept by a trashed catalog asset and verifies that its unreferenced thumbnail is removed. The existing suite also checks historical order thumbnails for stock items and assemblies. |
| `P02-QA-OBS-02` | The cleanup service checks `OrphanCleanupEnabled`, requires a preview token and rejects stale previews. The endpoint retains its authorization and step-up requirements. | `Phase12MediaGuardTests` calls the service directly to cover the disabled flag and missing tokens. Existing endpoint coverage exercises stale previews and successful cleanup. |
| `P02-QA-OBS-03` | `IsPublicWebp` rejects backslashes, percent-encoded keys and empty, current-directory or parent-directory segments. Recognized public WebP areas continue to be accepted. | `Phase12MediaGuardTests` covers canonical public keys, traversal, encoded paths and private media. |
| `P02-QA-OBS-05` | Stock photo copying validates and resolves each source inside its per-photo failure handler. A malformed source key is logged and the remaining photos are copied. | The existing copy test now places a malformed key before the original and WebP fallback cases. |
| `P02-QA-OBS-04` | Media trash purge checks each file with the catalog and external reference guards after the database commit. | `Purging_trashed_media_preserves_the_file_and_original_used_by_an_article` verifies the real files on disk after an article links to an asset already in the trash. |

The five duplicate copies of section 10 in the Phase 02 implementation log were compared and removed. The single remaining copy retains the unique WarehouseDirectoryService note.
