using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Retail;

/// <summary>
/// Deletes only the individual files of a removed stock item or build photo that are no longer referenced anywhere
/// (for example, keeping a thumbnail still referenced by historical <c>order_items.thumbnail_storage_key_snapshot</c>).
/// </summary>
internal static class MediaReferenceDeletion
{
    public static async Task DeleteUnreferencedPhotoFilesAsync(
        StockItemPhoto photo,
        ICatalogMediaStorage storage,
        CatalogMediaMaintenanceService maintenance,
        CancellationToken cancellationToken)
    {
        var keys = new HashSet<string>(StringComparer.Ordinal);
        if (!string.IsNullOrWhiteSpace(photo.StorageKey)) keys.Add(photo.StorageKey);
        if (!string.IsNullOrWhiteSpace(photo.ThumbnailStorageKey)) keys.Add(photo.ThumbnailStorageKey);
        if (CatalogMediaKeys.TryGetOriginalKey(photo.StorageKey, out var originalKey)) keys.Add(originalKey);

        foreach (var key in keys)
        {
            if (await maintenance.HasLiveReferenceAsync(key, cancellationToken))
                continue;
            await storage.DeleteStorageKeyAsync(key, cancellationToken);
        }
    }
}
