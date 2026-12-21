using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Protects stock item photos, ready-build photos, their kept originals, and historical order thumbnail snapshots
/// from catalog media deletion and orphan cleanup. Catalog does not depend on Retail, so this guard resolves references.
/// </summary>
public sealed class RetailMediaReferenceGuard(IDbContextFactory<RetailDbContext> contextFactory)
    : IMediaReferenceGuard
{
    public async Task<IReadOnlyList<MediaReferenceInfo>> FindReferencesAsync(
        string storageKey,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(storageKey)) return [];
        var photoKey = CatalogMediaKeys.TryGetWebpKeyForOriginal(storageKey, out var webpKey) ? webpKey : storageKey;
        var quoted = $"\"{photoKey}\"";

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var itemCandidates = await db.StockItems
            .FromSql($"SELECT * FROM stock_items WHERE strpos(photos::text, {quoted}) > 0")
            .AsNoTracking()
            .OrderBy(item => item.CreatedAtUtc)
            .Take(25)
            .Select(item => new { item.Id, item.Code, item.Photos })
            .ToListAsync(cancellationToken);
        var buildCandidates = await db.Assemblies
            .FromSql($"SELECT * FROM assemblies WHERE strpos(photos::text, {quoted}) > 0")
            .AsNoTracking()
            .OrderBy(build => build.CreatedAtUtc)
            .Take(25)
            .Select(build => new { build.Id, build.Code, build.Photos })
            .ToListAsync(cancellationToken);
        var orders = await db.OrderItems.AsNoTracking()
            .Where(item => item.ThumbnailStorageKeySnapshot == storageKey ||
                           (photoKey != storageKey && item.ThumbnailStorageKeySnapshot == photoKey))
            .OrderBy(item => item.Id)
            .Take(25)
            .Select(item => new { item.Id, item.OrderId, item.Code })
            .ToListAsync(cancellationToken);

        var references = new List<MediaReferenceInfo>();
        foreach (var item in itemCandidates)
        {
            if (item.Photos.Any(photo =>
                    string.Equals(photo.StorageKey, photoKey, StringComparison.Ordinal) ||
                    string.Equals(photo.ThumbnailStorageKey, photoKey, StringComparison.Ordinal)))
                references.Add(new MediaReferenceInfo("Retail", "StockItem", item.Id, $"Stock item '{item.Code}' uses this image."));
        }
        foreach (var build in buildCandidates)
        {
            if (build.Photos.Any(photo =>
                    string.Equals(photo.StorageKey, photoKey, StringComparison.Ordinal) ||
                    string.Equals(photo.ThumbnailStorageKey, photoKey, StringComparison.Ordinal)))
                references.Add(new MediaReferenceInfo("Retail", "Assembly", build.Id, $"Build '{build.Code}' uses this image."));
        }
        foreach (var line in orders)
        {
            references.Add(new MediaReferenceInfo("Retail", "OrderItem", line.Id,
                $"Order item '{line.Code ?? line.OrderId.ToString("N")}' keeps this thumbnail snapshot."));
        }
        return references;
    }

    public async Task<IReadOnlyCollection<string>> GetReferencedKeysAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var result = new HashSet<string>(StringComparer.Ordinal);

        var stockPhotos = await db.StockItems.AsNoTracking()
            .Where(item => item.PhotoCount > 0)
            .Select(item => item.Photos)
            .ToListAsync(cancellationToken);
        foreach (var photos in stockPhotos)
        {
            foreach (var photo in photos)
            {
                if (!string.IsNullOrWhiteSpace(photo.StorageKey)) result.Add(photo.StorageKey);
                if (!string.IsNullOrWhiteSpace(photo.ThumbnailStorageKey)) result.Add(photo.ThumbnailStorageKey);
            }
        }

        var assemblyPhotos = await db.Assemblies.AsNoTracking()
            .Select(build => build.Photos)
            .ToListAsync(cancellationToken);
        foreach (var photos in assemblyPhotos)
        {
            foreach (var photo in photos)
            {
                if (!string.IsNullOrWhiteSpace(photo.StorageKey)) result.Add(photo.StorageKey);
                if (!string.IsNullOrWhiteSpace(photo.ThumbnailStorageKey)) result.Add(photo.ThumbnailStorageKey);
            }
        }

        var orderSnapshots = await db.OrderItems.AsNoTracking()
            .Where(item => item.ThumbnailStorageKeySnapshot != null)
            .Select(item => item.ThumbnailStorageKeySnapshot!)
            .Distinct()
            .ToListAsync(cancellationToken);
        foreach (var key in orderSnapshots)
        {
            if (!string.IsNullOrWhiteSpace(key)) result.Add(key);
        }

        return result;
    }
}
