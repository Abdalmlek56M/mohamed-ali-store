using System.Net;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class Phase12MediaResetTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    [Fact]
    public async Task Content_reset_keeps_settings_media_and_removes_article_only_and_trashed_media()
    {
        using var environment = new BackupTestEnvironment();
        var database = await fixture.CreateDatabaseAsync();
        const string ownerEmail = "phase12-media-reset-owner@example.test";
        var ownerId = await AdminApiFactory.StaffAsync(database, ownerEmail, "System.ManageBackups", "System.ResetData");
        await using var factory = environment.CreateFactory(fixture, database);
        using var owner = await AdminApiFactory.SignedInAsync(factory, ownerEmail);

        var storeLogo = await CreateAssetAsync(environment.MediaRoot, "Store logo");
        var watermark = await CreateAssetAsync(environment.MediaRoot, "Watermark");
        var articleImage = await CreateAssetAsync(environment.MediaRoot, "Article image");
        var trashed = await CreateAssetAsync(environment.MediaRoot, "Trashed image");
        trashed.DeletedAtUtc = TimeProvider.System.GetUtcNow();
        trashed.DeletedByUserId = ownerId;
        await using (var catalog = database.CreateCatalogContext())
        {
            catalog.ContentMediaAssets.AddRange(storeLogo, watermark, articleImage, trashed);
            await catalog.SaveChangesAsync();
        }

        var logos = new StoreLogos { StoreLogoKey = storeLogo.StorageKey, WatermarkLogoKey = watermark.ThumbnailStorageKey };
        await using (var storefront = database.CreateStorefrontContext())
        {
            var settings = await storefront.StoreSettings.SingleAsync();
            settings.Logos = logos;
            await storefront.SaveChangesAsync();
        }

        using var scope = factory.Services.CreateScope();
        var articles = scope.ServiceProvider.GetRequiredService<ContentArticleService>();
        await articles.CreateAsync(ContentArticles.Input("phase12-article") with
        {
            MainImageStorageKey = articleImage.StorageKey
        }, ownerId);
        await articles.CreateAsync(ContentArticles.Input("phase12-shared-logo") with
        {
            MainImageStorageKey = storeLogo.StorageKey
        }, ownerId);
        Assert.Equal(2, await SqlCounts.CountAsync(database, "content_media_asset_usages"));

        using var response = await TestSignIn.PostJsonAsync(
            owner,
            "/api/v1/admin/system/reset",
            new { sections = new[] { "content" }, confirm = "RESET" },
            await AdminApiFactory.StepUpAsync(owner, factory, ownerEmail));
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());

        await using (var storefront = database.CreateStorefrontContext())
        {
            Assert.Equal(logos, await storefront.StoreSettings.Select(settings => settings.Logos).SingleAsync());
            Assert.Empty(await storefront.ContentArticles.IgnoreQueryFilters().ToListAsync());
        }

        await using (var catalog = database.CreateCatalogContext())
        {
            Assert.Empty(await catalog.ContentMediaAssetUsages.ToListAsync());
            var assets = await catalog.ContentMediaAssets.IgnoreQueryFilters().OrderBy(asset => asset.TitleEn)
                .Select(asset => new { asset.Id, asset.TitleEn, asset.StorageKey, asset.ThumbnailStorageKey, asset.OriginalStorageKey })
                .ToListAsync();
            Assert.Collection(assets,
                asset => Assert.Equal((storeLogo.Id, storeLogo.TitleEn, storeLogo.StorageKey, storeLogo.ThumbnailStorageKey, storeLogo.OriginalStorageKey),
                    (asset.Id, asset.TitleEn, asset.StorageKey, asset.ThumbnailStorageKey, asset.OriginalStorageKey)),
                asset => Assert.Equal((watermark.Id, watermark.TitleEn, watermark.StorageKey, watermark.ThumbnailStorageKey, watermark.OriginalStorageKey),
                    (asset.Id, asset.TitleEn, asset.StorageKey, asset.ThumbnailStorageKey, asset.OriginalStorageKey)));
        }

        var storage = scope.ServiceProvider.GetRequiredService<ICatalogMediaStorage>();
        Assert.All(Keys(storeLogo).Concat(Keys(watermark)), key => Assert.True(storage.Exists(key), key));
        Assert.All(Keys(articleImage).Concat(Keys(trashed)), key => Assert.False(storage.Exists(key), key));

        foreach (var key in new[] { storeLogo.StorageKey, watermark.ThumbnailStorageKey })
        {
            using var media = await owner.GetAsync($"/api/v1/catalog/media/{key}");
            Assert.Equal(HttpStatusCode.OK, media.StatusCode);
            Assert.Equal(key, await media.Content.ReadAsStringAsync());
        }
    }

    private static async Task<ContentMediaAsset> CreateAssetAsync(string mediaRoot, string title)
    {
        var id = Guid.NewGuid();
        var now = TimeProvider.System.GetUtcNow();
        var asset = new ContentMediaAsset
        {
            Id = id,
            TitleAr = "صورة",
            TitleEn = title,
            AltAr = "صورة",
            AltEn = title,
            StorageKey = $"content/{id:N}/image.webp",
            ThumbnailStorageKey = $"content/{id:N}/image-thumb.webp",
            OriginalStorageKey = $"content/{id:N}/image.original",
            Width = 2,
            Height = 2,
            ThumbnailWidth = 1,
            ThumbnailHeight = 1,
            FileSizeBytes = 1,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
        Directory.CreateDirectory(Path.Combine(mediaRoot, "content", id.ToString("N")));
        foreach (var key in Keys(asset))
            await File.WriteAllTextAsync(Path.Combine(mediaRoot, key), key);
        return asset;
    }

    private static string[] Keys(ContentMediaAsset asset) =>
        [asset.StorageKey, asset.ThumbnailStorageKey, asset.OriginalStorageKey];
}
