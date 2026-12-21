using System.Data;
using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Catalog;

/// <summary>
/// Clears article usages and removes unreferenced media library assets, including trashed ones.
/// Runs after other reset sources so that live references belong to preserved records.
/// </summary>
public sealed class ContentMediaDataReset(
    IDbContextFactory<CatalogDbContext> contextFactory,
    ICatalogMediaStorage storage,
    IEnumerable<IMediaReferenceGuard> referenceGuards) : IDataResetSource
{
    public async Task<int> ResetAsync(IReadOnlySet<string> sections, CancellationToken cancellationToken = default)
    {
        if (!sections.Contains(DataResetRules.Content)) return 0;
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, cancellationToken);
        var assets = await db.ContentMediaAssets.IgnoreQueryFilters()
            .Select(asset => new ResetAsset(asset.Id, asset.StorageKey, asset.ThumbnailStorageKey, asset.OriginalStorageKey))
            .ToListAsync(cancellationToken);
        if (assets.Count == 0) return 0;

        var referencedKeys = await CatalogMediaMaintenanceService.GetCatalogImageKeysAsync(db, cancellationToken);
        foreach (var guard in referenceGuards)
            referencedKeys.UnionWith(await guard.GetReferencedKeysAsync(cancellationToken));

        var keptIds = new List<Guid>();
        var keptFiles = new HashSet<string>(StringComparer.Ordinal);
        var filesToDelete = new HashSet<string>(StringComparer.Ordinal);
        foreach (var asset in assets)
        {
            if (asset.Keys.Any(referencedKeys.Contains))
            {
                keptIds.Add(asset.Id);
                keptFiles.UnionWith(asset.Keys);
            }
            else
            {
                filesToDelete.UnionWith(asset.Keys);
            }
        }

        var deleted = await db.ContentMediaAssetUsages.ExecuteDeleteAsync(cancellationToken);
        deleted += await db.ContentMediaAssets.IgnoreQueryFilters()
            .Where(asset => !keptIds.Contains(asset.Id))
            .ExecuteDeleteAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        filesToDelete.ExceptWith(keptFiles);
        foreach (var key in filesToDelete)
            if (!string.IsNullOrWhiteSpace(key))
                await storage.DeleteStorageKeyAsync(key, cancellationToken);
        return deleted;
    }

    private sealed record ResetAsset(Guid Id, string StorageKey, string ThumbnailStorageKey, string OriginalStorageKey)
    {
        public string[] Keys { get; } = [StorageKey, ThumbnailStorageKey, OriginalStorageKey];
    }
}
