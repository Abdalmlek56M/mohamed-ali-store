using System.Threading.Channels;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;

/// <summary>What one re-apply run did: photos swapped, photos without a kept original, photos that could not be swapped.</summary>
public sealed record WatermarkReapplyResult(int Replaced, int Skipped, int Failed);

/// <summary>
/// Re-renders every stock item and build photo that still has its original with the watermark settings of now (so turning the watermark
/// off and re-applying removes it). New files get new keys because public media is cached as immutable; the old files stay for orders
/// that keep their thumbnail, and the orphan cleanup removes them later.
/// </summary>
public sealed class WatermarkReapplyService(
    StockItemAdminService items,
    AssemblyService assemblies,
    ProductImageService productImages,
    ICatalogMediaStorage storage,
    MediaWatermarkSource watermarkSource,
    ILogger<WatermarkReapplyService> logger)
{
    public async Task<WatermarkReapplyResult> RunAsync(CancellationToken cancellationToken)
    {
        var watermark = await watermarkSource.ForPhotosAsync(cancellationToken);
        var counts = new int[3];
        foreach (var owned in await items.ListPhotosAsync(cancellationToken))
            counts[(int)await ReapplyAsync(owned, watermark, items.ReplacePhotoAsync, cancellationToken)]++;
        foreach (var owned in await assemblies.ListPhotosAsync(cancellationToken))
            counts[(int)await ReapplyAsync(owned, watermark, assemblies.ReplacePhotoAsync, cancellationToken)]++;
        foreach (var entry in await productImages.ListImagesForWatermarkReapplyAsync(cancellationToken))
            counts[(int)await ReapplyCatalogProductImageAsync(entry, watermark, cancellationToken)]++;
        return new WatermarkReapplyResult(counts[(int)Outcome.Replaced], counts[(int)Outcome.Skipped], counts[(int)Outcome.Failed]);
    }

    private enum Outcome { Replaced, Skipped, Failed }

    private async Task<Outcome> ReapplyAsync(OwnedPhoto owned, ImageWatermark? watermark,
        Func<Guid, string, StockItemPhoto, CancellationToken, Task<bool>> replace, CancellationToken cancellationToken)
    {
        var originalKey = CatalogMediaKeys.OriginalKeyFor(owned.Photo.StorageKey);
        if (!storage.Exists(originalKey)) return Outcome.Skipped;
        CatalogStoredMedia? stored = null;
        try
        {
            await using var original = storage.OpenRead(originalKey);
            stored = await storage.SaveImageAsync(owned.OwnerId, Guid.CreateVersion7(),
                new CatalogImageUpload(original, original.Length, null, null), watermark, cancellationToken);
            var replacement = owned.Photo with
            {
                StorageKey = stored.StorageKey,
                ThumbnailStorageKey = stored.ThumbnailStorageKey,
                Width = stored.Width,
                Height = stored.Height,
                ContentHash = stored.ContentHash ?? owned.Photo.ContentHash
            };
            if (await replace(owned.OwnerId, owned.Photo.StorageKey, replacement, cancellationToken))
                return Outcome.Replaced;
            await storage.DeleteAsync(stored.StorageKey, cancellationToken);
            return Outcome.Skipped;
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogWarning(exception, "Watermark re-apply failed for photo {StorageKey}.", owned.Photo.StorageKey);
            if (stored is not null) await storage.DeleteAsync(stored.StorageKey, CancellationToken.None);
            return Outcome.Failed;
        }
    }

    private async Task<Outcome> ReapplyCatalogProductImageAsync(
        ProductImageWatermarkEntry entry,
        ImageWatermark? watermark,
        CancellationToken cancellationToken)
    {
        var originalKey = !string.IsNullOrWhiteSpace(entry.OriginalStorageKey)
            ? entry.OriginalStorageKey
            : CatalogMediaKeys.TryGetOriginalKey(entry.StorageKey, out var derived) ? derived : null;
        if (originalKey is null || !storage.Exists(originalKey)) return Outcome.Skipped;
        CatalogStoredMedia? stored = null;
        try
        {
            await using var original = storage.OpenRead(originalKey);
            stored = await storage.SaveImageAsync(
                entry.ProductId,
                Guid.CreateVersion7(),
                new CatalogImageUpload(original, original.Length, null, null),
                watermark,
                cancellationToken);
            if (await productImages.ReplaceImageForWatermarkAsync(
                    entry.ProductId, entry.ImageId, entry.StorageKey, stored, cancellationToken))
                return Outcome.Replaced;
            await storage.DeleteAsync(stored.StorageKey, cancellationToken);
            return Outcome.Skipped;
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogWarning(exception, "Watermark re-apply failed for catalog product image {StorageKey}.", entry.StorageKey);
            if (stored is not null) await storage.DeleteAsync(stored.StorageKey, CancellationToken.None);
            return Outcome.Failed;
        }
    }
}

/// <summary>
/// Runs <see cref="WatermarkReapplyService"/> in the background. One worker; signals that arrive while a run is queued are merged into
/// it, and a signal during a run schedules exactly one more run. No polling: the worker sleeps on the channel.
/// </summary>
public sealed class WatermarkReapplyJob(
    IServiceScopeFactory scopeFactory,
    StoreChanges storeChanges,
    ILogger<WatermarkReapplyJob> logger) : BackgroundService
{
    private readonly Channel<bool> signals = Channel.CreateBounded<bool>(
        new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropWrite, SingleReader = true });

    public void Signal() => signals.Writer.TryWrite(true);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var _ in signals.Reader.ReadAllAsync(stoppingToken))
        {
            try
            {
                using var scope = scopeFactory.CreateScope();
                var result = await scope.ServiceProvider.GetRequiredService<WatermarkReapplyService>().RunAsync(stoppingToken);
                if (result.Replaced > 0)
                    storeChanges.Publish(StoreChanges.Area.Catalog);
                logger.LogInformation("Watermark re-apply: {Replaced} replaced, {Skipped} skipped, {Failed} failed.",
                    result.Replaced, result.Skipped, result.Failed);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception exception) { logger.LogError(exception, "Watermark re-apply failed."); }
        }
    }
}

/// <summary>
/// One-shot CLI command (`--reapply-watermark`) that ensures stored logos are valid `.webp` assets served by the media endpoint
/// and re-applies the active store watermark across every existing product and ready-build photo.
/// </summary>
public static class WatermarkCliCommand
{
    public static async Task<int> RunAsync(IServiceProvider services, CancellationToken cancellationToken = default)
    {
        using var scope = services.CreateScope();
        var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
        var storage = scope.ServiceProvider.GetRequiredService<ICatalogMediaStorage>();
        var reapply = scope.ServiceProvider.GetRequiredService<WatermarkReapplyService>();
        var identityFactory = scope.ServiceProvider.GetRequiredService<IDbContextFactory<IdentityDbContext>>();

        Guid? actorId;
        await using (var idb = await identityFactory.CreateDbContextAsync(cancellationToken))
        {
            actorId = await idb.UserAccounts
                .OrderBy(u => u.CreatedAtUtc)
                .Select(u => (Guid?)u.Id)
                .FirstOrDefaultAsync(cancellationToken);
        }

        var view = await settings.GetAdminAsync(cancellationToken);
        if (actorId is { } validActor)
        {
            await NormalizeLogoIfNeededAsync("store", view.Logos.StoreLogoKey, validActor, settings, storage, cancellationToken);
            await NormalizeLogoIfNeededAsync("watermark", view.Logos.WatermarkLogoKey, validActor, settings, storage, cancellationToken);
        }

        var refreshed = await settings.GetAdminAsync(cancellationToken);
        Console.WriteLine($"Watermark settings: enabled={refreshed.Watermark.Enabled}, position={refreshed.Watermark.Position}, size={refreshed.Watermark.SizePercent}%, opacity={refreshed.Watermark.OpacityPercent}%, logo={refreshed.Logos.WatermarkSourceKey}");

        var result = await reapply.RunAsync(cancellationToken);
        Console.WriteLine($"Watermark re-apply completed: Replaced={result.Replaced}, Skipped={result.Skipped}, Failed={result.Failed}");
        return result.Failed > 0 ? 1 : 0;
    }

    private static async Task NormalizeLogoIfNeededAsync(
        string kind,
        string? existingKey,
        Guid actorUserId,
        StoreSettingsService settings,
        ICatalogMediaStorage storage,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(existingKey) || existingKey.EndsWith(".webp", StringComparison.OrdinalIgnoreCase))
            return;
        if (!storage.Exists(existingKey))
            return;

        await using var stream = storage.OpenRead(existingKey);
        var newKey = await storage.SaveSettingsLogoAsync(kind, new CatalogImageUpload(stream, stream.Length, existingKey, null), cancellationToken);
        await settings.SetLogoAsync(kind, newKey, actorUserId, cancellationToken);
        Console.WriteLine($"Normalized {kind} logo: {existingKey} -> {newKey}");
    }
}
