using HardwareStore.Common.Domain;
using HardwareStore.Common.Infrastructure.Trash;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Catalog;

/// <summary>Trashed media-library assets. Purging also deletes unreferenced image files (full, thumbnail and original).</summary>
public sealed class ContentMediaTrashSource(
    IDbContextFactory<CatalogDbContext> contextFactory,
    ICatalogMediaStorage storage,
    CatalogMediaMaintenanceService maintenance)
    : SoftDeleteTrashSource<CatalogDbContext, ContentMediaAsset>(contextFactory)
{
    public const string TrashKind = "media-asset";

    public override string Kind => TrashKind;

    protected override DbSet<ContentMediaAsset> Set(CatalogDbContext db) => db.ContentMediaAssets;

    protected override string Label(ContentMediaAsset item) => string.IsNullOrWhiteSpace(item.TitleAr) ? item.TitleEn : item.TitleAr;

    protected override AppException NotFound() => new ContentMediaNotFoundException();

    protected override async Task AfterPurgeAsync(ContentMediaAsset item, CancellationToken cancellationToken)
    {
        var keys = new[] { item.StorageKey, item.ThumbnailStorageKey, item.OriginalStorageKey }
            .Where(key => !string.IsNullOrWhiteSpace(key))
            .Distinct(StringComparer.Ordinal)
            .ToArray();
        var referenced = new HashSet<string>(StringComparer.Ordinal);
        foreach (var key in keys)
        {
            if (await maintenance.HasLiveReferenceAsync(key, cancellationToken))
                referenced.Add(key);
        }
        if (referenced.Count == 0)
        {
            await storage.DeleteAsync(item.StorageKey, cancellationToken);
            return;
        }
        foreach (var key in keys)
        {
            if (!referenced.Contains(key))
                await storage.DeleteStorageKeyAsync(key, cancellationToken);
        }
    }
}
