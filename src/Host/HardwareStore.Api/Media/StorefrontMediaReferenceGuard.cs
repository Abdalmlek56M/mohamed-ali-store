using System.Text.Json;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Protects storefront banners (desktop and mobile), content articles (including trashed ones during the 30-day window),
/// and store/watermark logos from catalog orphan cleanup and deletion.
/// </summary>
public sealed class StorefrontMediaReferenceGuard(IDbContextFactory<StorefrontDbContext> contextFactory)
    : IMediaReferenceGuard
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    public async Task<IReadOnlyList<MediaReferenceInfo>> FindReferencesAsync(
        string storageKey,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(storageKey)) return [];
        var effectiveKey = CatalogMediaKeys.TryGetWebpKeyForOriginal(storageKey, out var webpKey) ? webpKey : storageKey;
        var quoted = $"\"{effectiveKey}\"";

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var references = new List<MediaReferenceInfo>();

        var banners = await db.StoreBanners.AsNoTracking()
            .Where(b => b.ImageStorageKey == storageKey ||
                        b.MobileImageStorageKey == storageKey ||
                        (effectiveKey != storageKey &&
                         (b.ImageStorageKey == effectiveKey || b.MobileImageStorageKey == effectiveKey)))
            .OrderBy(b => b.SortOrder)
            .Take(25)
            .Select(b => new { b.Id, b.TitleEn, b.TitleAr })
            .ToListAsync(cancellationToken);
        foreach (var banner in banners)
        {
            var label = string.IsNullOrWhiteSpace(banner.TitleEn) ? banner.TitleAr : banner.TitleEn;
            references.Add(new MediaReferenceInfo("Storefront", "StoreBanner", banner.Id, $"Banner '{label}' uses this image."));
        }

        var articleCandidates = await db.ContentArticles
            .FromSql($"SELECT * FROM content_articles WHERE main_image_storage_key = {storageKey} OR main_image_storage_key = {effectiveKey} OR strpos(blocks_ar::text, {quoted}) > 0 OR strpos(blocks_en::text, {quoted}) > 0")
            .IgnoreQueryFilters()
            .AsNoTracking()
            .OrderBy(a => a.CreatedAtUtc)
            .Take(25)
            .Select(a => new { a.Id, a.Slug, a.MainImageStorageKey, a.BlocksArJson, a.BlocksEnJson })
            .ToListAsync(cancellationToken);
        foreach (var article in articleCandidates)
        {
            if (string.Equals(article.MainImageStorageKey, storageKey, StringComparison.Ordinal) ||
                string.Equals(article.MainImageStorageKey, effectiveKey, StringComparison.Ordinal) ||
                ArticleBlockRules.ImageKeys(ParseBlocks(article.BlocksArJson)).Contains(effectiveKey, StringComparer.Ordinal) ||
                ArticleBlockRules.ImageKeys(ParseBlocks(article.BlocksEnJson)).Contains(effectiveKey, StringComparer.Ordinal))
            {
                references.Add(new MediaReferenceInfo("Storefront", "ContentArticle", article.Id, $"Article '{article.Slug}' uses this image."));
            }
        }

        var logos = await db.StoreSettings.AsNoTracking()
            .Select(s => s.Logos)
            .FirstOrDefaultAsync(cancellationToken);
        if (logos is not null &&
            (string.Equals(logos.StoreLogoKey, storageKey, StringComparison.Ordinal) ||
             string.Equals(logos.WatermarkLogoKey, storageKey, StringComparison.Ordinal)))
        {
            references.Add(new MediaReferenceInfo("Storefront", "StoreSettings", Guid.Empty, "Store settings logo uses this image."));
        }

        return references;
    }

    public async Task<IReadOnlyCollection<string>> GetReferencedKeysAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var result = new HashSet<string>(StringComparer.Ordinal);

        var banners = await db.StoreBanners.AsNoTracking()
            .Where(b => b.ImageStorageKey != null || b.MobileImageStorageKey != null)
            .Select(b => new { b.ImageStorageKey, b.MobileImageStorageKey })
            .ToListAsync(cancellationToken);
        foreach (var banner in banners)
        {
            if (!string.IsNullOrWhiteSpace(banner.ImageStorageKey)) result.Add(banner.ImageStorageKey);
            if (!string.IsNullOrWhiteSpace(banner.MobileImageStorageKey)) result.Add(banner.MobileImageStorageKey);
        }

        var articles = await db.ContentArticles.AsNoTracking().IgnoreQueryFilters()
            .Select(a => new { a.MainImageStorageKey, a.BlocksArJson, a.BlocksEnJson })
            .ToListAsync(cancellationToken);
        foreach (var article in articles)
        {
            if (!string.IsNullOrWhiteSpace(article.MainImageStorageKey)) result.Add(article.MainImageStorageKey);
            foreach (var key in ArticleBlockRules.ImageKeys(ParseBlocks(article.BlocksArJson)))
                if (!string.IsNullOrWhiteSpace(key)) result.Add(key);
            foreach (var key in ArticleBlockRules.ImageKeys(ParseBlocks(article.BlocksEnJson)))
                if (!string.IsNullOrWhiteSpace(key)) result.Add(key);
        }

        var logos = await db.StoreSettings.AsNoTracking()
            .Select(s => s.Logos)
            .FirstOrDefaultAsync(cancellationToken);
        if (logos is not null)
        {
            if (!string.IsNullOrWhiteSpace(logos.StoreLogoKey)) result.Add(logos.StoreLogoKey);
            if (!string.IsNullOrWhiteSpace(logos.WatermarkLogoKey)) result.Add(logos.WatermarkLogoKey);
        }

        return result;
    }

    private static IReadOnlyList<ArticleBlock> ParseBlocks(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try { return JsonSerializer.Deserialize<List<ArticleBlock>>(json, Json) ?? []; }
        catch (JsonException) { return []; }
    }
}
