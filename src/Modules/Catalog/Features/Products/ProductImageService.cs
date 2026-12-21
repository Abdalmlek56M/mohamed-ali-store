using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Catalog;

public sealed record ProductImageWatermarkEntry(
    Guid ProductId,
    Guid ImageId,
    string StorageKey,
    string? OriginalStorageKey);

/// <summary>
/// Product gallery: upload (first image becomes primary), edit metadata, delete (blocked while historical
/// records reference the file; the next image is promoted to primary).
/// </summary>
public sealed class ProductImageService(
    IDbContextFactory<CatalogDbContext> contextFactory,
    ICatalogMediaStorage mediaStorage,
    TimeProvider timeProvider,
    IEnumerable<IMediaReferenceGuard> referenceGuards)
{
    public async Task<ProductImageView> AddImageAsync(
        Guid productId,
        string? altText,
        bool isPrimary,
        CatalogImageUpload image,
        ImageWatermark? watermark = null,
        CancellationToken cancellationToken = default)
    {
        var normalizedAltText = CatalogValidation.Required(altText, "altText", 300);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        if (!await db.Products.AnyAsync(product => product.Id == productId, cancellationToken))
            throw new CatalogNotFoundException("Product was not found.");

        var imageId = Guid.CreateVersion7();
        var stored = await mediaStorage.SaveImageAsync(
            productId, imageId, image, watermark, cancellationToken);
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await LockProductAsync(db, productId, cancellationToken);
            if (!await db.Products.AnyAsync(product => product.Id == productId, cancellationToken))
                throw new CatalogNotFoundException("Product was not found.");
            var hasPrimary = await db.ProductImages.AnyAsync(
                item => item.ProductId == productId && item.IsPrimary, cancellationToken);
            var makePrimary = isPrimary || !hasPrimary;
            if (makePrimary && hasPrimary)
            {
                var existingPrimary = await db.ProductImages
                    .Where(item => item.ProductId == productId && item.IsPrimary)
                    .ToListAsync(cancellationToken);
                foreach (var item in existingPrimary)
                    item.IsPrimary = false;
                await db.SaveChangesAsync(cancellationToken);
            }
            var sortOrder = await db.ProductImages
                .Where(item => item.ProductId == productId)
                .Select(item => (int?)item.SortOrder)
                .MaxAsync(cancellationToken) ?? -1;
            var imageEntity = new CatalogProductImage
            {
                Id = imageId,
                ProductId = productId,
                StorageKey = stored.StorageKey,
                ThumbnailStorageKey = stored.ThumbnailStorageKey,
                OriginalStorageKey = stored.OriginalStorageKey,
                AltText = normalizedAltText,
                FileSizeBytes = stored.FileSizeBytes,
                Width = stored.Width,
                Height = stored.Height,
                ThumbnailWidth = stored.ThumbnailWidth,
                ThumbnailHeight = stored.ThumbnailHeight,
                SortOrder = sortOrder + 1,
                IsPrimary = makePrimary,
                CreatedAtUtc = UtcNow()
            };
            db.ProductImages.Add(imageEntity);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return new ProductImageView(
                imageEntity.Id, imageEntity.StorageKey, imageEntity.ThumbnailStorageKey,
                imageEntity.AltText, imageEntity.SortOrder, imageEntity.IsPrimary,
                imageEntity.Width, imageEntity.Height,
                imageEntity.ThumbnailWidth, imageEntity.ThumbnailHeight);
        }
        catch
        {
            await mediaStorage.DeleteAsync(stored.StorageKey, CancellationToken.None);
            throw;
        }
    }

    public async Task<ProductImageView> UpdateImageAsync(
        Guid productId,
        Guid imageId,
        string? altText,
        int sortOrder,
        bool isPrimary,
        CancellationToken cancellationToken = default)
    {
        if (sortOrder < 0)
            throw new CatalogValidationException("sortOrder", "Sort order must not be negative.");
        var normalizedAltText = CatalogValidation.Required(altText, "altText", 300);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await LockProductAsync(db, productId, cancellationToken);
        var image = await db.ProductImages.SingleOrDefaultAsync(
            item => item.Id == imageId && item.ProductId == productId, cancellationToken)
            ?? throw new CatalogNotFoundException("Product image was not found.");
        if (isPrimary && !image.IsPrimary)
        {
            var existingPrimary = await db.ProductImages
                .Where(item => item.ProductId == productId && item.IsPrimary && item.Id != imageId)
                .ToListAsync(cancellationToken);
            if (existingPrimary.Count > 0)
            {
                foreach (var item in existingPrimary)
                    item.IsPrimary = false;
                await db.SaveChangesAsync(cancellationToken);
            }
            image.IsPrimary = true;
        }
        else if (!isPrimary && image.IsPrimary)
        {
            var replacement = await db.ProductImages
                .Where(item => item.ProductId == productId && item.Id != imageId)
                .OrderBy(item => item.SortOrder).ThenBy(item => item.CreatedAtUtc)
                .FirstOrDefaultAsync(cancellationToken);
            if (replacement is null)
                throw new CatalogValidationException("isPrimary", "A product with images must keep a primary image.");
            image.IsPrimary = false;
            await db.SaveChangesAsync(cancellationToken);
            replacement.IsPrimary = true;
        }
        image.AltText = normalizedAltText;
        image.SortOrder = sortOrder;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new ProductImageView(
            image.Id, image.StorageKey, image.ThumbnailStorageKey,
            image.AltText, image.SortOrder, image.IsPrimary,
            image.Width, image.Height, image.ThumbnailWidth, image.ThumbnailHeight);
    }

    public async Task DeleteImageAsync(
        Guid productId,
        Guid imageId,
        CancellationToken cancellationToken = default)
    {
        string storageKeyToDelete;
        await using (var db = await contextFactory.CreateDbContextAsync(cancellationToken))
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await LockProductAsync(db, productId, cancellationToken);
            var image = await db.ProductImages.SingleOrDefaultAsync(
                item => item.Id == imageId && item.ProductId == productId, cancellationToken)
                ?? throw new CatalogNotFoundException("Product image was not found.");
            var keysToCheck = new[] { image.StorageKey, image.ThumbnailStorageKey, image.OriginalStorageKey }
                .Where(key => !string.IsNullOrWhiteSpace(key))
                .Distinct(StringComparer.Ordinal);
            foreach (var key in keysToCheck)
            {
                foreach (var guard in referenceGuards)
                {
                    var references = await guard.FindReferencesAsync(key!, cancellationToken);
                    if (references.Count > 0)
                        throw new CatalogValidationException("image",
                            "This image is kept by historical inventory or operational records and cannot be deleted.");
                }
            }
            var wasPrimary = image.IsPrimary;
            storageKeyToDelete = image.StorageKey;
            db.ProductImages.Remove(image);
            await db.SaveChangesAsync(cancellationToken);
            if (wasPrimary)
            {
                var replacement = await db.ProductImages
                    .Where(item => item.ProductId == productId)
                    .OrderBy(item => item.SortOrder).ThenBy(item => item.CreatedAtUtc)
                    .FirstOrDefaultAsync(cancellationToken);
                if (replacement is not null)
                {
                    replacement.IsPrimary = true;
                    await db.SaveChangesAsync(cancellationToken);
                }
            }
            await transaction.CommitAsync(cancellationToken);
        }
        await mediaStorage.DeleteAsync(storageKeyToDelete, CancellationToken.None);
    }

    public async Task<IReadOnlyList<ProductImageWatermarkEntry>> ListImagesForWatermarkReapplyAsync(
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.ProductImages.AsNoTracking()
            .OrderBy(image => image.ProductId).ThenBy(image => image.SortOrder)
            .Select(image => new ProductImageWatermarkEntry(
                image.ProductId, image.Id, image.StorageKey, image.OriginalStorageKey))
            .ToListAsync(cancellationToken);
    }

    public async Task<bool> ReplaceImageForWatermarkAsync(
        Guid productId,
        Guid imageId,
        string expectedStorageKey,
        CatalogStoredMedia stored,
        CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await LockProductAsync(db, productId, cancellationToken);
        var image = await db.ProductImages.SingleOrDefaultAsync(
            item => item.Id == imageId && item.ProductId == productId, cancellationToken);
        if (image is null || !string.Equals(image.StorageKey, expectedStorageKey, StringComparison.Ordinal))
            return false;

        image.StorageKey = stored.StorageKey;
        image.ThumbnailStorageKey = stored.ThumbnailStorageKey;
        image.OriginalStorageKey = stored.OriginalStorageKey;
        image.Width = stored.Width;
        image.Height = stored.Height;
        image.ThumbnailWidth = stored.ThumbnailWidth;
        image.ThumbnailHeight = stored.ThumbnailHeight;
        image.FileSizeBytes = stored.FileSizeBytes;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return true;
    }

    private static Task LockProductAsync(CatalogDbContext db, Guid productId, CancellationToken cancellationToken) =>
        db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT 1 FROM products WHERE id = {productId} FOR UPDATE",
            cancellationToken);

    private DateTimeOffset UtcNow() => timeProvider.GetUtcNow().ToUniversalTime();
}
