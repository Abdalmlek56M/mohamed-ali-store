using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Common.Domain.Paging;
using HardwareStore.Common.Infrastructure.Audit;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Inventory;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using SkiaSharp;
using Xunit;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 02 regression & integration tests: cross-module media reference protection in audit/cleanup,
/// safe photo deletion against order snapshots, upload failure cleanup, StockPhotoCopy metadata,
/// WatermarkReapplyJob StoreChanges broadcast, TaxonomyImageService endpoints, and Category audit restore.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class CatalogMediaSafetyPostgreSqlTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string SettingsApi = "/api/v1/admin/storefront/settings";
    private const string RetailApi = "/api/v1/admin/retail";
    private const string CatalogAdminApi = "/api/v1/admin/catalog";
    private const string BannersApi = "/api/v1/admin/content/banners";

    private sealed class Env : IAsyncDisposable
    {
        public required OwnerBootstrapDatabase Database { get; init; }
        public required IdentityLoginApiFactory Factory { get; init; }
        public required MutableTimeProvider Clock { get; init; }
        public required string Root { get; init; }
        public required HttpClient Admin { get; init; }
        public required HttpClient Owner { get; init; }
        public required RetailTestServices Retail { get; init; }
        public required Guid AdminId { get; init; }
        public required Guid OwnerId { get; init; }

        public async ValueTask DisposeAsync()
        {
            Admin.Dispose();
            Owner.Dispose();
            await Factory.DisposeAsync();
            if (Directory.Exists(Root)) Directory.Delete(Root, recursive: true);
        }

        public string PathOf(string storageKey) => Path.Combine(Root, storageKey.Replace('/', Path.DirectorySeparatorChar));

        public async Task<Dictionary<string, string>> OwnerStepUpHeaderAsync()
        {
            using var req = await TestSignIn.PostJsonAsync(Owner, "/api/v1/identity/step-up/request", new { });
            Assert.Equal(HttpStatusCode.Accepted, req.StatusCode);
            var code = await TestSignIn.LatestCodeAsync(Factory.Services, "p02-owner@example.test");
            Assert.Equal(EmailCodePurpose.StepUp, code.Purpose);
            return new Dictionary<string, string> { [StepUpService.HeaderName] = code.Code };
        }
    }

    private async Task<Env> StartAsync(bool orphanCleanupEnabled = false, bool legacyWarehousesEnabled = false)
    {
        var database = await fixture.CreateDatabaseAsync();
        var root = Path.Combine(Path.GetTempPath(), "mas-p02-safety-" + Guid.NewGuid().ToString("N"));
        var clock = new MutableTimeProvider(DateTimeOffset.UtcNow);
        var factory = new IdentityLoginApiFactory(database.ConnectionString, timeProvider: clock, configureTestServices: services =>
        {
            services.RemoveAll<IDbContextFactory<StorefrontDbContext>>();
            services.AddAuditedDbContextFactory<StorefrontDbContext>(database.ConnectionString);
            services.RemoveAll<IDbContextFactory<RetailDbContext>>();
            services.AddAuditedDbContextFactory<RetailDbContext>(database.ConnectionString);
            services.RemoveAll<IDbContextFactory<CatalogDbContext>>();
            services.AddAuditedDbContextFactory<CatalogDbContext>(database.ConnectionString);
            services.RemoveAll<IDbContextFactory<InventoryDbContext>>();
            services.AddAuditedDbContextFactory<InventoryDbContext>(database.ConnectionString);
            services.RemoveAll<CatalogMediaOptions>();
            services.AddSingleton(new CatalogMediaOptions
            {
                RootPath = root,
                OrphanCleanupEnabled = orphanCleanupEnabled
            });
            services.RemoveAll<LegacyWarehousesOptions>();
            services.AddSingleton(new LegacyWarehousesOptions { Enabled = legacyWarehousesEnabled });
        });
        var adminId = await EmailCodeSignInTests.CreateAccountAsync(
            database,
            "p02-admin@example.test",
            verified: true,
            active: true,
            "p02-role",
            "System.StoreSettings",
            "Catalog.View",
            "Catalog.ManageTaxonomy",
            "Catalog.ManageProducts",
            "Catalog.ManageMedia",
            "Inventory.View",
            "Inventory.ManageWarehouses",
            "Inventory.StockAdjust",
            "Sales.ViewOrders",
            "System.ViewAuditLogs");
        var ownerId = await EmailCodeSignInTests.CreateAccountAsync(
            database,
            "p02-owner@example.test",
            verified: true,
            active: true,
            "p02-owner-role",
            "System.Purge",
            "Catalog.ManageMedia");
        var admin = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(admin, factory.Services, "p02-admin@example.test");
        var owner = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(owner, factory.Services, "p02-owner@example.test");
        return new Env
        {
            Database = database,
            Factory = factory,
            Clock = clock,
            Root = root,
            Admin = admin,
            Owner = owner,
            Retail = database.CreateRetailServices(clock),
            AdminId = adminId,
            OwnerId = ownerId
        };
    }

    private static byte[] SolidPng(int width, int height, SKColor color)
    {
        using var bitmap = new SKBitmap(width, height);
        bitmap.Erase(color);
        using var image = SKImage.FromBitmap(bitmap);
        return image.Encode(SKEncodedImageFormat.Png, 100).ToArray();
    }

    private static readonly byte[] BluePhoto = SolidPng(400, 300, SKColors.Blue);
    private static readonly byte[] RedLogo = SolidPng(100, 50, SKColors.Red);

    private static SKColor PixelOf(byte[] webp, int x, int y)
    {
        using var bitmap = SKBitmap.Decode(webp);
        return bitmap.GetPixel(x, y);
    }

    private static void AgeFile(string path, DateTimeOffset utcTime)
    {
        Assert.True(File.Exists(path), $"Expected file to exist before aging: {path}");
        File.SetLastWriteTimeUtc(path, utcTime.UtcDateTime);
    }

    [Fact]
    public async Task Media_audit_and_cleanup_preserve_stock_assembly_originals_banners_avatars_articles_and_order_snapshots_while_deleting_true_orphans()
    {
        await using var env = await StartAsync(orphanCleanupEnabled: true);
        var storage = env.Factory.Services.GetRequiredService<ICatalogMediaStorage>();

        // 1. Stock item photo (.webp, -thumb.webp, .original)
        var stockItem = Assert.Single((await env.Retail.Units.ReceiveAsync(
            RetailReceipts.Receipt(Guid.NewGuid(), null, [new ReceiptLine("RTX 4070", "New", 2, 18000m, 22000m)]), env.AdminId)).Items);
        StockItemPhoto stockPhoto;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, $"{RetailApi}/stock-items/{stockItem.Id}/photos", BluePhoto))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            var list = await res.Content.ReadFromJsonAsync<List<StockItemPhoto>>();
            stockPhoto = Assert.Single(list!);
        }
        var stockOriginal = CatalogMediaKeys.OriginalKeyFor(stockPhoto.StorageKey);

        // 2. Assembly photo (.webp, -thumb.webp, .original)
        var assemblyUnit = Assert.Single((await env.Retail.Units.ReceiveAsync(
            RetailReceipts.Receipt(Guid.NewGuid(), null, [new ReceiptLine("Ryzen 5", "New", 1, 5000m, 7000m)]), env.AdminId)).Items).Units.Single().Id;
        var assembly = await env.Retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("P02 Build", [assemblyUnit]), true);
        StockItemPhoto assemblyPhoto;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, $"{RetailApi}/assemblies/{assembly.Id}/photos", BluePhoto))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            var list = await res.Content.ReadFromJsonAsync<List<StockItemPhoto>>();
            assemblyPhoto = Assert.Single(list!);
        }
        var assemblyOriginal = CatalogMediaKeys.OriginalKeyFor(assemblyPhoto.StorageKey);

        // 3. Store banner desktop + mobile images (banners/*.webp)
        Guid bannerId;
        using (var res = await TestSignIn.PostJsonAsync(env.Admin, BannersApi, new
        {
            titleAr = "بانر", titleEn = "Banner", linkType = "none", tone = "navy", placement = "hero", sortOrder = 0, isActive = true
        }))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            bannerId = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        }
        string bannerDesktopKey;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Put, $"{BannersApi}/{bannerId}/image", BluePhoto))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            bannerDesktopKey = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("imageStorageKey").GetString()!;
        }
        string bannerMobileKey;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Put, $"{BannersApi}/{bannerId}/mobile-image", BluePhoto))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            bannerMobileKey = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("mobileImageStorageKey").GetString()!;
        }

        // 4. User avatar (avatars/*.webp)
        string avatarKey;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, "/api/v1/identity/profile/avatar", BluePhoto))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            avatarKey = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("avatarStorageKey").GetString()!;
        }

        // 5. Store logo (settings/store/*) and private image (private/requests/*)
        string logoKey;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Put, $"{SettingsApi}/logos/store", RedLogo))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            logoKey = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("logos").GetProperty("storeLogoKey").GetString()!;
        }
        var privateKey = await storage.SavePrivateImageAsync("requests", Guid.NewGuid(),
            new CatalogImageUpload(new MemoryStream(BluePhoto), BluePhoto.Length, "req.png", "image/png"));

        // 6. ContentArticle referencing an image key (plus a trashed article referencing another key)
        var articleInlineKey = await storage.SaveAssetImageAsync("banners", Guid.NewGuid(), Guid.NewGuid(),
            new CatalogImageUpload(new MemoryStream(BluePhoto), BluePhoto.Length, "art.png", "image/png"));
        var trashedArticleKey = await storage.SaveAssetImageAsync("banners", Guid.NewGuid(), Guid.NewGuid(),
            new CatalogImageUpload(new MemoryStream(BluePhoto), BluePhoto.Length, "trashed-art.png", "image/png"));
        await using (var sdb = await env.Factory.Services.GetRequiredService<IDbContextFactory<StorefrontDbContext>>().CreateDbContextAsync())
        {
            var now = env.Clock.GetUtcNow();
            sdb.ContentArticles.Add(new ContentArticle
            {
                Id = Guid.CreateVersion7(),
                Slug = "live-article",
                TitleAr = "مقال", TitleEn = "Article",
                SummaryAr = "ملخص", SummaryEn = "Summary",
                BlocksArJson = JsonSerializer.Serialize(new[] { new { type = "image", imageKey = articleInlineKey, alt = "a" } }),
                BlocksEnJson = "[]",
                Status = ContentStatus.Published,
                CreatedAtUtc = now, UpdatedAtUtc = now
            });
            sdb.ContentArticles.Add(new ContentArticle
            {
                Id = Guid.CreateVersion7(),
                Slug = "trashed-article",
                TitleAr = "محذوف", TitleEn = "Trashed",
                SummaryAr = "ملخص", SummaryEn = "Summary",
                MainImageStorageKey = trashedArticleKey,
                Status = ContentStatus.Draft,
                DeletedAtUtc = now,
                DeletedByUserId = env.AdminId,
                CreatedAtUtc = now, UpdatedAtUtc = now
            });
            await sdb.SaveChangesAsync();
        }

        // 7. Historical OrderItem ThumbnailStorageKeySnapshot (pointing to a thumbnail whose stock item no longer holds it)
        var orderSnapshotStored = await storage.SaveImageAsync(Guid.CreateVersion7(), Guid.CreateVersion7(),
            new CatalogImageUpload(new MemoryStream(BluePhoto), BluePhoto.Length, "snap.png", "image/png"));
        await using (var rdb = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            var now = env.Clock.GetUtcNow();
            var orderId = Guid.CreateVersion7();
            rdb.Orders.Add(new StoreOrder
            {
                Id = orderId,
                Reference = "ORD-P02-0001",
                TrackingToken = Guid.NewGuid().ToString("N"),
                Channel = OrderChannel.Online,
                CustomerName = "Test Customer",
                PhoneNumber = "01012345678",
                FulfillmentMethod = OrderFulfillment.Pickup,
                Status = OrderStatus.Completed,
                PaymentStatus = PaymentStatus.Paid,
                PaymentMethod = OrderPaymentMethod.Cash,
                Subtotal = 1000m, Total = 1000m, PaidAmount = 1000m,
                CreatedAtUtc = now, UpdatedAtUtc = now
            });
            rdb.OrderItems.Add(new OrderItem
            {
                Id = Guid.CreateVersion7(),
                OrderId = orderId,
                Name = "Sold GPU",
                Code = "MA-0001",
                ThumbnailStorageKeySnapshot = orderSnapshotStored.ThumbnailStorageKey,
                Quantity = 1, UnitPrice = 1000m, LineTotal = 1000m, UnitCostSnapshot = 800m, NetProfit = 200m
            });
            await rdb.SaveChangesAsync();
        }

        // 8. True old orphan + recent orphan (< 30 min)
        var trueOrphan = await storage.SaveImageAsync(Guid.CreateVersion7(), Guid.CreateVersion7(),
            new CatalogImageUpload(new MemoryStream(BluePhoto), BluePhoto.Length, "orphan.png", "image/png"));
        var recentOrphan = await storage.SaveAssetImageAsync("categories", Guid.NewGuid(), Guid.NewGuid(),
            new CatalogImageUpload(new MemoryStream(BluePhoto), BluePhoto.Length, "recent.png", "image/png"));

        // Age every file older than the 30-min grace period, except recentOrphan
        var oldTime = env.Clock.GetUtcNow().AddHours(-2);
        var protectedKeys = new[]
        {
            stockPhoto.StorageKey, stockPhoto.ThumbnailStorageKey, stockOriginal,
            assemblyPhoto.StorageKey, assemblyPhoto.ThumbnailStorageKey, assemblyOriginal,
            bannerDesktopKey, bannerMobileKey,
            avatarKey, logoKey, privateKey,
            articleInlineKey, trashedArticleKey,
            orderSnapshotStored.ThumbnailStorageKey
        };
        foreach (var key in protectedKeys)
            AgeFile(env.PathOf(key), oldTime);

        var expectedOrphans = new[]
        {
            trueOrphan.StorageKey, trueOrphan.ThumbnailStorageKey, trueOrphan.OriginalStorageKey,
            orderSnapshotStored.StorageKey, orderSnapshotStored.OriginalStorageKey
        };
        foreach (var key in expectedOrphans)
            AgeFile(env.PathOf(key), oldTime);
        AgeFile(env.PathOf(recentOrphan), env.Clock.GetUtcNow().AddMinutes(-5));

        // Audit must NOT flag any live or protected file as orphan, and returns a deterministic PreviewToken
        using var auditRes = await env.Admin.GetAsync($"{CatalogAdminApi}/media-audit");
        Assert.Equal(HttpStatusCode.OK, auditRes.StatusCode);
        var auditView = (await auditRes.Content.ReadFromJsonAsync<CatalogMediaAuditView>())!;
        Assert.False(string.IsNullOrWhiteSpace(auditView.PreviewToken));
        foreach (var key in protectedKeys.Append(recentOrphan))
            Assert.DoesNotContain(key, auditView.OrphanStorageKeys);
        Assert.Equal(expectedOrphans.Order(StringComparer.Ordinal), auditView.OrphanStorageKeys);

        // DEC-11: Non-owner staff (even with Catalog.ManageMedia) cannot run cleanup (403)
        using (var nonOwnerRes = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Post, $"{CatalogAdminApi}/media-audit/cleanup",
                   new CatalogMediaCleanupRequest(auditView.PreviewToken)))
            Assert.Equal(HttpStatusCode.Forbidden, nonOwnerRes.StatusCode);

        // DEC-11: Owner without Step-Up code is rejected (403)
        using (var noStepUpRes = await TestSignIn.SendJsonAsync(env.Owner, HttpMethod.Post, $"{CatalogAdminApi}/media-audit/cleanup",
                   new CatalogMediaCleanupRequest(auditView.PreviewToken)))
            Assert.Equal(HttpStatusCode.Forbidden, noStepUpRes.StatusCode);

        // DEC-11: Owner with Step-Up but missing previewToken -> 400; stale previewToken -> 409
        var badStepUpHeader = await env.OwnerStepUpHeaderAsync();
        using (var missingTokenRes = await TestSignIn.SendJsonAsync(env.Owner, HttpMethod.Post, $"{CatalogAdminApi}/media-audit/cleanup",
                   new CatalogMediaCleanupRequest(""), badStepUpHeader))
            Assert.Equal(HttpStatusCode.BadRequest, missingTokenRes.StatusCode);

        env.Clock.Advance(TimeSpan.FromMinutes(2));
        var staleStepUpHeader = await env.OwnerStepUpHeaderAsync();
        using (var staleTokenRes = await TestSignIn.SendJsonAsync(env.Owner, HttpMethod.Post, $"{CatalogAdminApi}/media-audit/cleanup",
                   new CatalogMediaCleanupRequest("stale-preview-token"), staleStepUpHeader))
            Assert.Equal(HttpStatusCode.Conflict, staleTokenRes.StatusCode);

        // Cleanup with Owner + Step-Up + fresh PreviewToken deletes ONLY true old orphans and preserves EVERY live/protected file
        env.Clock.Advance(TimeSpan.FromMinutes(2));
        var cleanupHeader = await env.OwnerStepUpHeaderAsync();
        using var cleanupRes = await TestSignIn.SendJsonAsync(env.Owner, HttpMethod.Post, $"{CatalogAdminApi}/media-audit/cleanup",
            new CatalogMediaCleanupRequest(auditView.PreviewToken), cleanupHeader);
        Assert.Equal(HttpStatusCode.OK, cleanupRes.StatusCode);
        var cleanupView = (await cleanupRes.Content.ReadFromJsonAsync<CatalogMediaCleanupView>())!;
        Assert.Equal(expectedOrphans.Order(StringComparer.Ordinal), cleanupView.DeletedStorageKeys.Order(StringComparer.Ordinal));

        foreach (var key in protectedKeys.Append(recentOrphan))
            Assert.True(File.Exists(env.PathOf(key)), $"Protected file was wrongly deleted: {key}");
        foreach (var key in expectedOrphans)
            Assert.False(File.Exists(env.PathOf(key)), $"True orphan should have been deleted: {key}");

        // Security audit event recorded with Owner actor
        await using (var auditDb = env.Database.CreateAuditContext())
        {
            var entry = await auditDb.SecurityAuditEvents.SingleAsync(e => e.EventType == "Catalog.MediaCleanup");
            Assert.Equal("Succeeded", entry.Outcome);
            Assert.Equal(env.OwnerId, entry.ActorUserAccountId);
            using var meta = JsonDocument.Parse(entry.SafeMetadata);
            Assert.Equal(expectedOrphans.Length, meta.RootElement.GetProperty("filesDeleted").GetInt32());
            Assert.Equal(expectedOrphans.Length, meta.RootElement.GetProperty("count").GetInt32());
        }

        // Watermark reapply still works on both stock item and assembly because .original files survived cleanup!
        using var scope = env.Factory.Services.CreateScope();
        var reapply = await scope.ServiceProvider.GetRequiredService<WatermarkReapplyService>().RunAsync(CancellationToken.None);
        Assert.Equal(new WatermarkReapplyResult(2, 0, 0), reapply);
    }

    [Fact]
    public async Task Removing_stock_or_assembly_photo_keeps_thumbnail_referenced_by_historical_order_and_upload_failure_cleans_up_files()
    {
        await using var env = await StartAsync();
        var stockItem = Assert.Single((await env.Retail.Units.ReceiveAsync(
            RetailReceipts.Receipt(Guid.NewGuid(), null, [new ReceiptLine("GPU Snap", "New", 2, 1000m, 1500m)]), env.AdminId)).Items);
        StockItemPhoto stockPhoto;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, $"{RetailApi}/stock-items/{stockItem.Id}/photos", BluePhoto))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            stockPhoto = Assert.Single((await res.Content.ReadFromJsonAsync<List<StockItemPhoto>>())!);
        }

        var unitId = Assert.Single((await env.Retail.Units.ReceiveAsync(
            RetailReceipts.Receipt(Guid.NewGuid(), null, [new ReceiptLine("CPU Snap", "New", 1, 500m, 800m)]), env.AdminId)).Items).Units.Single().Id;
        var assembly = await env.Retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Snap Build", [unitId]), true);
        StockItemPhoto assemblyPhoto;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, $"{RetailApi}/assemblies/{assembly.Id}/photos", BluePhoto))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            assemblyPhoto = Assert.Single((await res.Content.ReadFromJsonAsync<List<StockItemPhoto>>())!);
        }

        // Snapshot both thumbnails in a historical order
        await using (var rdb = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            var now = env.Clock.GetUtcNow();
            var orderId = Guid.CreateVersion7();
            rdb.Orders.Add(new StoreOrder
            {
                Id = orderId,
                Reference = "ORD-SNAP-01",
                TrackingToken = Guid.NewGuid().ToString("N"),
                Channel = OrderChannel.Online,
                CustomerName = "Buyer", PhoneNumber = "01022223333",
                FulfillmentMethod = OrderFulfillment.Pickup,
                Status = OrderStatus.Completed, PaymentStatus = PaymentStatus.Paid, PaymentMethod = OrderPaymentMethod.Cash,
                Subtotal = 2000m, Total = 2000m, PaidAmount = 2000m, CreatedAtUtc = now, UpdatedAtUtc = now
            });
            rdb.OrderItems.AddRange(
                new OrderItem
                {
                    Id = Guid.CreateVersion7(), OrderId = orderId, Name = "GPU Snap", Code = stockItem.Code,
                    ThumbnailStorageKeySnapshot = stockPhoto.ThumbnailStorageKey, Quantity = 1, UnitPrice = 1500m, LineTotal = 1500m
                },
                new OrderItem
                {
                    Id = Guid.CreateVersion7(), OrderId = orderId, Name = "Snap Build", Code = assembly.Code,
                    ThumbnailStorageKeySnapshot = assemblyPhoto.ThumbnailStorageKey, Quantity = 1, UnitPrice = 500m, LineTotal = 500m
                });
            await rdb.SaveChangesAsync();
        }

        // Delete both photos via admin endpoints
        using (var delStock = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Delete,
                   $"{RetailApi}/stock-items/{stockItem.Id}/photos?storageKey={Uri.EscapeDataString(stockPhoto.StorageKey)}", null))
            Assert.Equal(HttpStatusCode.NoContent, delStock.StatusCode);
        using (var delAssembly = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Delete,
                   $"{RetailApi}/assemblies/{assembly.Id}/photos?storageKey={Uri.EscapeDataString(assemblyPhoto.StorageKey)}", null))
            Assert.Equal(HttpStatusCode.NoContent, delAssembly.StatusCode);

        // Historical order thumbnails MUST stay on disk while unreferenced full/original files are removed
        Assert.True(File.Exists(env.PathOf(stockPhoto.ThumbnailStorageKey)));
        Assert.False(File.Exists(env.PathOf(stockPhoto.StorageKey)));
        Assert.False(File.Exists(env.PathOf(CatalogMediaKeys.OriginalKeyFor(stockPhoto.StorageKey))));

        Assert.True(File.Exists(env.PathOf(assemblyPhoto.ThumbnailStorageKey)));
        Assert.False(File.Exists(env.PathOf(assemblyPhoto.StorageKey)));
        Assert.False(File.Exists(env.PathOf(CatalogMediaKeys.OriginalKeyFor(assemblyPhoto.StorageKey))));

        // Fill up to MaxPhotos on stockItem and verify a rejected extra upload leaves no leaked files on disk
        for (var i = 0; i < StockItemRules.MaxPhotos; i++)
        {
            using var ok = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, $"{RetailApi}/stock-items/{stockItem.Id}/photos", BluePhoto);
            Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        }
        var dir = Path.Combine(env.Root, "products", stockItem.Id.ToString("N"));
        var filesBeforeOverflow = Directory.GetFiles(dir).Length;
        using (var overflow = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, $"{RetailApi}/stock-items/{stockItem.Id}/photos", BluePhoto))
            Assert.Equal(HttpStatusCode.Conflict, overflow.StatusCode);
        Assert.Equal(filesBeforeOverflow, Directory.GetFiles(dir).Length);
    }

    [Fact]
    public async Task Purging_trashed_media_preserves_the_file_and_original_used_by_an_article()
    {
        await using var env = await StartAsync();
        await using var scope = env.Factory.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var media = services.GetRequiredService<ContentMediaService>();
        var trash = ActivatorUtilities.CreateInstance<ContentMediaTrashSource>(services);
        var asset = await media.UploadAsync(
            new CatalogImageUpload(new MemoryStream(BluePhoto), BluePhoto.Length, "article.png", "image/png"),
            new ContentMediaMetadataInput("صورة", "Image", "وصف", "Description", null, null, null, 0), env.AdminId);
        await media.DeleteAsync(asset.Id, asset.RowVersion, env.AdminId);

        // A reference created after soft deletion must still protect the physical file.
        await using var db = await services.GetRequiredService<IDbContextFactory<StorefrontDbContext>>().CreateDbContextAsync();
        var now = env.Clock.GetUtcNow();
        db.ContentArticles.Add(new ContentArticle
        {
            Id = Guid.CreateVersion7(), Slug = "article-after-trash",
            TitleAr = "مقال", TitleEn = "Article", SummaryAr = "ملخص", SummaryEn = "Summary",
            MainImageStorageKey = asset.StorageKey, Status = ContentStatus.Published,
            CreatedAtUtc = now, UpdatedAtUtc = now
        });
        await db.SaveChangesAsync();
        Assert.True(File.Exists(env.PathOf(asset.ThumbnailStorageKey)));
        await trash.PurgeAsync(asset.Id);
        Assert.DoesNotContain(await trash.ListAsync(), row => row.Id == asset.Id);
        Assert.True(File.Exists(env.PathOf(asset.StorageKey)));
        Assert.True(File.Exists(env.PathOf(CatalogMediaKeys.OriginalKeyFor(asset.StorageKey))));
        Assert.False(File.Exists(env.PathOf(asset.ThumbnailStorageKey)));
    }

    [Fact]
    public async Task Removing_stock_photo_preserves_full_image_and_original_shared_with_trashed_catalog_media()
    {
        await using var env = await StartAsync();
        var stockItem = Assert.Single((await env.Retail.Units.ReceiveAsync(
            RetailReceipts.Receipt(Guid.NewGuid(), null, [new ReceiptLine("Shared photo GPU", "New", 1, 1000m, 1500m)]), env.AdminId)).Items);
        using var upload = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, $"{RetailApi}/stock-items/{stockItem.Id}/photos", BluePhoto);
        Assert.Equal(HttpStatusCode.OK, upload.StatusCode);
        var photo = Assert.Single((await upload.Content.ReadFromJsonAsync<List<StockItemPhoto>>())!);
        var originalKey = CatalogMediaKeys.OriginalKeyFor(photo.StorageKey);

        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<CatalogDbContext>>().CreateDbContextAsync())
        {
            var now = env.Clock.GetUtcNow();
            db.ContentMediaAssets.Add(new ContentMediaAsset
            {
                Id = Guid.CreateVersion7(),
                TitleAr = "صورة مشتركة", TitleEn = "Shared photo",
                AltAr = "صورة مشتركة", AltEn = "Shared photo",
                StorageKey = photo.StorageKey,
                ThumbnailStorageKey = "content/fixture/photo-thumb.webp",
                OriginalStorageKey = "content/fixture/photo.original",
                Width = 1, Height = 1, ThumbnailWidth = 1, ThumbnailHeight = 1, FileSizeBytes = 1,
                CreatedAtUtc = now, UpdatedAtUtc = now, DeletedAtUtc = now, DeletedByUserId = env.AdminId
            });
            await db.SaveChangesAsync();
        }

        using var removal = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Delete,
            $"{RetailApi}/stock-items/{stockItem.Id}/photos?storageKey={Uri.EscapeDataString(photo.StorageKey)}", null);
        Assert.Equal(HttpStatusCode.NoContent, removal.StatusCode);
        Assert.Empty(await env.Retail.StockItems.FindPhotosAsync(stockItem.Id));
        Assert.True(File.Exists(env.PathOf(photo.StorageKey)));
        Assert.True(File.Exists(env.PathOf(originalKey)));
        Assert.False(File.Exists(env.PathOf(photo.ThumbnailStorageKey)));
    }

    [Fact]
    public async Task StockPhotoCopyService_copies_from_original_with_current_watermark_preserves_metadata_clears_real_condition_and_falls_back_to_webp()
    {
        await using var env = await StartAsync();
        var items = (await env.Retail.Units.ReceiveAsync(
            RetailReceipts.Receipt(Guid.NewGuid(), null, [
                new ReceiptLine("Copy Source GPU", "Used", 1, 8000m, 10000m, SerialNumber: "SN-SRC"),
                new ReceiptLine("Copy Target GPU", "Used", 1, 8000m, 10000m, SerialNumber: "SN-TGT")
            ]), env.AdminId)).Items;
        var source = items[0];
        var target = items[1];

        // A malformed legacy key must not abort the copy of the remaining source photos.
        await env.Retail.StockItems.AddPhotoAsync(source.Id,
            new StockItemPhoto("products/fixture/invalid.jpg", "products/fixture/invalid-thumb.jpg"));

        // Upload watermark logo (watermark still OFF)
        using (var logoRes = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Put, $"{SettingsApi}/logos/watermark", RedLogo))
            Assert.Equal(HttpStatusCode.OK, logoRes.StatusCode);

        // Upload clean photo with altText + isRealConditionPhoto = true
        StockItemPhoto sourcePhoto;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post,
                   $"{RetailApi}/stock-items/{source.Id}/photos?altText=Front+box&isRealConditionPhoto=true", BluePhoto))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            sourcePhoto = Assert.Single((await res.Content.ReadFromJsonAsync<List<StockItemPhoto>>())!, photo => photo.IsRealConditionPhoto);
        }
        Assert.Equal("Front box", sourcePhoto.AltText);
        Assert.True(sourcePhoto.IsRealConditionPhoto);

        // Add a legacy .webp-only photo without an .original file
        var storage = env.Factory.Services.GetRequiredService<ICatalogMediaStorage>();
        var legacyKey = await storage.SaveAssetImageAsync("categories", Guid.NewGuid(), Guid.NewGuid(),
            new CatalogImageUpload(new MemoryStream(BluePhoto), BluePhoto.Length, "legacy.png", "image/png"));
        await env.Retail.StockItems.AddPhotoAsync(source.Id,
            new StockItemPhoto(legacyKey, legacyKey, AltText: "Legacy photo", Width: 400, Height: 300, IsRealConditionPhoto: true));

        // Turn watermark ON (TopLeft, 100% opacity, 30% size)
        var settingsJson = await (await env.Admin.GetAsync(SettingsApi)).Content.ReadFromJsonAsync<JsonElement>();
        using (var wmRes = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Put, $"{SettingsApi}/watermark", new
        {
            value = new { enabled = true, position = "TopLeft", opacityPercent = 100, sizePercent = 30, applyToArticles = false },
            rowVersion = settingsJson.GetProperty("rowVersion").GetInt64()
        }))
            Assert.Equal(HttpStatusCode.OK, wmRes.StatusCode);

        // Execute StockPhotoCopyService
        using var scope = env.Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<StockPhotoCopyService>()
            .CopyAsync(source.Id, [target.Id], CancellationToken.None);

        var copied = (await env.Retail.StockItems.GetAsync(target.Id, false, false)).Photos;
        Assert.Equal(2, copied.Count);

        // First photo copied from .original with current watermark applied and metadata preserved (except IsRealConditionPhoto = false)
        var firstCopy = copied[0];
        Assert.NotEqual(sourcePhoto.StorageKey, firstCopy.StorageKey);
        Assert.Equal("Front box", firstCopy.AltText);
        Assert.Equal(400, firstCopy.Width);
        Assert.Equal(300, firstCopy.Height);
        Assert.False(string.IsNullOrWhiteSpace(firstCopy.ContentHash));
        Assert.False(firstCopy.IsRealConditionPhoto);
        var watermarkPixel = PixelOf(await File.ReadAllBytesAsync(env.PathOf(firstCopy.StorageKey)), 69, 39);
        Assert.True(watermarkPixel.Red > 150 && watermarkPixel.Blue < 100, $"Expected red watermark on copy, got {watermarkPixel}");

        // Second photo fell back to .webp (no double watermark), preserved AltText and dimensions, cleared IsRealConditionPhoto
        var secondCopy = copied[1];
        Assert.NotEqual(legacyKey, secondCopy.StorageKey);
        Assert.Equal("Legacy photo", secondCopy.AltText);
        Assert.Equal(400, secondCopy.Width);
        Assert.Equal(300, secondCopy.Height);
        Assert.False(secondCopy.IsRealConditionPhoto);
        var unwatermarkedPixel = PixelOf(await File.ReadAllBytesAsync(env.PathOf(secondCopy.StorageKey)), 69, 39);
        Assert.True(unwatermarkedPixel.Blue > 200, $"Expected no watermark on fallback copy, got {unwatermarkedPixel}");
    }

    [Fact]
    public async Task WatermarkReapplyJob_publishes_catalog_store_change_when_photos_are_replaced()
    {
        await using var env = await StartAsync();
        var stockItem = Assert.Single((await env.Retail.Units.ReceiveAsync(
            RetailReceipts.Receipt(Guid.NewGuid(), null, [new ReceiptLine("Reapply GPU", "New", 1, 5000m, 7000m)]), env.AdminId)).Items);
        StockItemPhoto beforePhoto;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, $"{RetailApi}/stock-items/{stockItem.Id}/photos", BluePhoto))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            beforePhoto = Assert.Single((await res.Content.ReadFromJsonAsync<List<StockItemPhoto>>())!);
        }
        using (var logoRes = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Put, $"{SettingsApi}/logos/watermark", RedLogo))
            Assert.Equal(HttpStatusCode.OK, logoRes.StatusCode);

        var settingsJson = await (await env.Admin.GetAsync(SettingsApi)).Content.ReadFromJsonAsync<JsonElement>();
        using (var wmRes = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Put, $"{SettingsApi}/watermark", new
        {
            value = new { enabled = true, position = "TopLeft", opacityPercent = 100, sizePercent = 30, applyToArticles = false },
            rowVersion = settingsJson.GetProperty("rowVersion").GetInt64()
        }))
            Assert.Equal(HttpStatusCode.OK, wmRes.StatusCode);

        var changes = env.Factory.Services.GetRequiredService<StoreChanges>();
        var catalogKeyBefore = changes.CatalogKey;

        using var reapplyRes = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Post, $"{SettingsApi}/watermark/reapply", null);
        Assert.Equal(HttpStatusCode.Accepted, reapplyRes.StatusCode);

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        while (changes.CatalogKey == catalogKeyBefore)
            await changes.WaitForChangeAsync(cts.Token);

        Assert.NotEqual(catalogKeyBefore, changes.CatalogKey);
        var afterPhoto = Assert.Single((await env.Retail.StockItems.GetAsync(stockItem.Id, false, false)).Photos);
        Assert.NotEqual(beforePhoto.StorageKey, afterPhoto.StorageKey);
    }

    [Fact]
    public async Task TaxonomyImageService_uploads_replaces_deletes_category_icon_and_brand_logo_and_blocks_private_keys()
    {
        await using var env = await StartAsync();
        CategoryView category;
        using (var res = await TestSignIn.PostJsonAsync(env.Admin, $"{CatalogAdminApi}/categories",
                   new CategoryInput("Cooling", "cooling-img", null, null, null, 0, true, null)))
        {
            Assert.Equal(HttpStatusCode.Created, res.StatusCode);
            category = (await res.Content.ReadFromJsonAsync<CategoryView>())!;
        }
        BrandView brand;
        using (var res = await TestSignIn.PostJsonAsync(env.Admin, $"{CatalogAdminApi}/brands",
                   new BrandInput("Noctua", "noctua-img", null, null, null, true, null)))
        {
            Assert.Equal(HttpStatusCode.Created, res.StatusCode);
            brand = (await res.Content.ReadFromJsonAsync<BrandView>())!;
        }

        // Upload, replace, and delete category image
        CategoryView catImg1;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, $"{CatalogAdminApi}/categories/{category.Id}/image", BluePhoto))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            catImg1 = (await res.Content.ReadFromJsonAsync<CategoryView>())!;
        }
        Assert.StartsWith($"categories/{category.Id:N}/", catImg1.IconStorageKey);
        Assert.True(File.Exists(env.PathOf(catImg1.IconStorageKey!)));

        CategoryView catImg2;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, $"{CatalogAdminApi}/categories/{category.Id}/image", RedLogo))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            catImg2 = (await res.Content.ReadFromJsonAsync<CategoryView>())!;
        }
        Assert.NotEqual(catImg1.IconStorageKey, catImg2.IconStorageKey);
        Assert.False(File.Exists(env.PathOf(catImg1.IconStorageKey!)));
        Assert.True(File.Exists(env.PathOf(catImg2.IconStorageKey!)));

        using (var res = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Delete, $"{CatalogAdminApi}/categories/{category.Id}/image", null))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            var cleared = (await res.Content.ReadFromJsonAsync<CategoryView>())!;
            Assert.Null(cleared.IconStorageKey);
            Assert.Equal(catImg2.RowVersion + 1, cleared.RowVersion);
        }
        Assert.False(File.Exists(env.PathOf(catImg2.IconStorageKey!)));

        // Upload, replace, and delete brand logo
        BrandView brandLogo1;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, $"{CatalogAdminApi}/brands/{brand.Id}/logo", BluePhoto))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            brandLogo1 = (await res.Content.ReadFromJsonAsync<BrandView>())!;
        }
        Assert.StartsWith($"brands/{brand.Id:N}/", brandLogo1.LogoStorageKey);
        Assert.True(File.Exists(env.PathOf(brandLogo1.LogoStorageKey!)));

        BrandView brandLogo2;
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Post, $"{CatalogAdminApi}/brands/{brand.Id}/logo", RedLogo))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            brandLogo2 = (await res.Content.ReadFromJsonAsync<BrandView>())!;
        }
        Assert.NotEqual(brandLogo1.LogoStorageKey, brandLogo2.LogoStorageKey);
        Assert.False(File.Exists(env.PathOf(brandLogo1.LogoStorageKey!)));
        Assert.True(File.Exists(env.PathOf(brandLogo2.LogoStorageKey!)));

        using (var res = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Delete, $"{CatalogAdminApi}/brands/{brand.Id}/logo", null))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
            var cleared = (await res.Content.ReadFromJsonAsync<BrandView>())!;
            Assert.Null(cleared.LogoStorageKey);
        }
        Assert.False(File.Exists(env.PathOf(brandLogo2.LogoStorageKey!)));

        // Reject private/, settings/, traversal, or wrong-prefix keys in SaveCategoryAsync & SaveBrandAsync
        foreach (var badKey in new[] { "private/receipts/a/b.webp", "settings/store/logo.webp", "../evil.webp", "brands/a/b.webp", "categories/a/b.original" })
        {
            using var badCat = await TestSignIn.PostJsonAsync(env.Admin, $"{CatalogAdminApi}/categories",
                new CategoryInput("Bad", $"bad-{Guid.NewGuid():N}"[..16], null, null, badKey, 0, true, null));
            Assert.Equal(HttpStatusCode.BadRequest, badCat.StatusCode);
        }
        foreach (var badKey in new[] { "private/receipts/a/b.webp", "settings/store/logo.webp", "../evil.webp", "categories/a/b.webp" })
        {
            using var badBrand = await TestSignIn.PostJsonAsync(env.Admin, $"{CatalogAdminApi}/brands",
                new BrandInput("Bad", $"bad-{Guid.NewGuid():N}"[..16], null, badKey, null, true, null));
            Assert.Equal(HttpStatusCode.BadRequest, badBrand.StatusCode);
        }
    }

    [Fact]
    public async Task CatalogAuditRestore_restores_category_icon_key_and_price_labels()
    {
        await using var env = await StartAsync();
        CategoryView created;
        var initialLabels = new CategoryPriceLabels("لوحدها", "Alone", "مع بوردة", "With board", "داخل تجميعة", "In build");
        using (var res = await TestSignIn.PostJsonAsync(env.Admin, $"{CatalogAdminApi}/categories",
                   new CategoryInput("Restore Cat", "restore-cat", null, null, null, 0, true, null, IconKey: "gpu", PriceLabels: initialLabels)))
        {
            Assert.Equal(HttpStatusCode.Created, res.StatusCode);
            created = (await res.Content.ReadFromJsonAsync<CategoryView>())!;
        }

        var updatedLabels = new CategoryPriceLabels("منفردة", "Standalone", null, null, null, null);
        using (var res = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Put, $"{CatalogAdminApi}/categories/{created.Id}",
                   new CategoryInput("Restore Cat", "restore-cat", null, null, null, 0, true, created.RowVersion, IconKey: "cpu", PriceLabels: updatedLabels)))
        {
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        }

        Guid updateAuditId;
        await using (var auditDb = env.Database.CreateAuditContext())
        {
            var entry = await auditDb.AuditEntries.AsNoTracking()
                .Where(e => e.Entity == "categories" && e.EntityId == created.Id.ToString() && e.Action == "Updated")
                .OrderByDescending(e => e.OccurredAtUtc)
                .FirstAsync();
            updateAuditId = entry.Id;
        }

        using var scope = env.Factory.Services.CreateScope();
        var auditService = scope.ServiceProvider.GetRequiredService<AuditLogService>();
        await auditService.RestoreAsync(updateAuditId, CancellationToken.None);

        var taxonomy = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
        var restored = (await taxonomy.GetCategoriesAsync()).Single(c => c.Id == created.Id);
        Assert.Equal("gpu", restored.IconKey);
        Assert.Equal(initialLabels, restored.PriceLabels);
    }

    [Fact]
    public async Task Media_cleanup_is_suspended_by_default_even_for_owner_with_step_up_and_preview_token()
    {
        await using var env = await StartAsync(orphanCleanupEnabled: false);
        using var auditRes = await env.Owner.GetAsync($"{CatalogAdminApi}/media-audit");
        Assert.Equal(HttpStatusCode.OK, auditRes.StatusCode);
        var audit = (await auditRes.Content.ReadFromJsonAsync<CatalogMediaAuditView>())!;
        Assert.False(string.IsNullOrWhiteSpace(audit.PreviewToken));

        var stepUpHeader = await env.OwnerStepUpHeaderAsync();
        using var res = await TestSignIn.SendJsonAsync(
            env.Owner,
            HttpMethod.Post,
            $"{CatalogAdminApi}/media-audit/cleanup",
            new CatalogMediaCleanupRequest(audit.PreviewToken),
            stepUpHeader);
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Legacy_warehouses_endpoints_are_disabled_by_default_and_enabled_only_when_feature_flag_is_on()
    {
        // Default: feature disabled -> 404 (both English and Arabic) while retail stock stays operational
        await using (var disabledEnv = await StartAsync(legacyWarehousesEnabled: false))
        {
            using var listOff = await disabledEnv.Admin.GetAsync("/api/v1/admin/inventory/warehouses");
            Assert.Equal(HttpStatusCode.NotFound, listOff.StatusCode);
            var enProblem = await listOff.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("The legacy warehouse directory is disabled.", enProblem.GetProperty("title").GetString());

            using var arReq = new HttpRequestMessage(HttpMethod.Get, "/api/v1/admin/inventory/warehouses");
            arReq.Headers.AcceptLanguage.ParseAdd("ar");
            using var arRes = await disabledEnv.Admin.SendAsync(arReq);
            Assert.Equal(HttpStatusCode.NotFound, arRes.StatusCode);
            var arProblem = await arRes.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Contains("دليل المخازن القديم", arProblem.GetProperty("title").GetString());

            using var stockRes = await disabledEnv.Admin.GetAsync($"{RetailApi}/stock-items");
            Assert.Equal(HttpStatusCode.OK, stockRes.StatusCode);
        }

        // Enabled via feature flag: endpoints work and preserve wildcard escaping
        await using (var enabledEnv = await StartAsync(legacyWarehousesEnabled: true))
        {
            await using (var invDb = new InventoryDbContext(
                new DbContextOptionsBuilder<InventoryDbContext>().UseNpgsql(enabledEnv.Database.ConnectionString).Options))
                await invDb.Database.MigrateAsync();

            using var createRes = await TestSignIn.PostJsonAsync(
                enabledEnv.Admin,
                "/api/v1/admin/inventory/warehouses",
                new WarehouseCreateRequest("CAI-1", "Cairo Legacy", "Cairo", null, null, null, true));
            Assert.Equal(HttpStatusCode.OK, createRes.StatusCode);

            using var listOn = await enabledEnv.Admin.GetAsync("/api/v1/admin/inventory/warehouses?search=Cairo");
            Assert.Equal(HttpStatusCode.OK, listOn.StatusCode);
            var found = (await listOn.Content.ReadFromJsonAsync<PagedResult<WarehouseView>>())!;
            Assert.Single(found.Items);

            using var wildcard = await enabledEnv.Admin.GetAsync("/api/v1/admin/inventory/warehouses?search=%25");
            Assert.Equal(HttpStatusCode.OK, wildcard.StatusCode);
            var none = (await wildcard.Content.ReadFromJsonAsync<PagedResult<WarehouseView>>())!;
            Assert.Empty(none.Items);
        }
    }

    [Fact]
    public async Task Catalog_product_photos_receive_watermark_on_upload_and_reapply_and_admin_products_paged_searches_safely()
    {
        await using var env = await StartAsync();
        CategoryView category;
        using (var res = await TestSignIn.PostJsonAsync(env.Admin, $"{CatalogAdminApi}/categories",
                   new CategoryInput("GPUs", "gpus-dec11", null, null, null, 0, true, null)))
        {
            Assert.Equal(HttpStatusCode.Created, res.StatusCode);
            category = (await res.Content.ReadFromJsonAsync<CategoryView>())!;
        }

        ProductDetailView product1;
        using (var res = await TestSignIn.PostJsonAsync(env.Admin, $"{CatalogAdminApi}/products",
                   new ProductInput("RTX 4070 Super", "rtx-4070-super", "SKU-4070S", "BAR-4070S", category.Id, null, null, null, 35000m,
                       CatalogProductStatus.Published, CatalogProductCondition.New, [], null)))
        {
            Assert.Equal(HttpStatusCode.Created, res.StatusCode);
            product1 = (await res.Content.ReadFromJsonAsync<ProductDetailView>())!;
        }
        using (var res = await TestSignIn.PostJsonAsync(env.Admin, $"{CatalogAdminApi}/products",
                   new ProductInput("Core i5 13400F", "core-i5-13400f", "SKU-13400F", null, category.Id, null, null, null, 9500m,
                       CatalogProductStatus.Draft, CatalogProductCondition.New, [], null)))
            Assert.Equal(HttpStatusCode.Created, res.StatusCode);

        // Enable store watermark with red logo at TopLeft
        using (var res = await TestSignIn.SendImageAsync(env.Admin, HttpMethod.Put, $"{SettingsApi}/logos/watermark", RedLogo))
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var settingsJson = await (await env.Admin.GetAsync(SettingsApi)).Content.ReadFromJsonAsync<JsonElement>();
        using (var res = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Put, $"{SettingsApi}/watermark", new
        {
            value = new { enabled = true, position = "TopLeft", opacityPercent = 100, sizePercent = 30, applyToArticles = false },
            rowVersion = settingsJson.GetProperty("rowVersion").GetInt64()
        }))
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        // Upload commercial catalog product photo -> must carry watermark while keeping untouched .original
        ProductImageView uploaded;
        using (var res = await TestSignIn.SendImageAsync(
                   env.Admin, HttpMethod.Post, $"{CatalogAdminApi}/products/{product1.Id}/images", BluePhoto,
                   ("altText", "RTX 4070 Super front"), ("isPrimary", "true")))
        {
            Assert.Equal(HttpStatusCode.Created, res.StatusCode);
            uploaded = (await res.Content.ReadFromJsonAsync<ProductImageView>())!;
        }
        var markedPixel = PixelOf(await File.ReadAllBytesAsync(env.PathOf(uploaded.StorageKey)), 69, 39);
        Assert.True(markedPixel.Red > 150 && markedPixel.Blue < 100, $"Expected red watermark on catalog product photo, got {markedPixel}");
        Assert.Equal(BluePhoto, await File.ReadAllBytesAsync(env.PathOf(CatalogMediaKeys.OriginalKeyFor(uploaded.StorageKey))));

        // Turn watermark off and run WatermarkReapplyService -> rotates catalog product image to new clean immutable key
        var refreshedSettings = await (await env.Admin.GetAsync(SettingsApi)).Content.ReadFromJsonAsync<JsonElement>();
        using (var res = await TestSignIn.SendJsonAsync(env.Admin, HttpMethod.Put, $"{SettingsApi}/watermark", new
        {
            value = new { enabled = false, position = "TopLeft", opacityPercent = 100, sizePercent = 30, applyToArticles = false },
            rowVersion = refreshedSettings.GetProperty("rowVersion").GetInt64()
        }))
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        using (var scope = env.Factory.Services.CreateScope())
        {
            var reapplyResult = await scope.ServiceProvider.GetRequiredService<WatermarkReapplyService>().RunAsync(CancellationToken.None);
            Assert.Equal(new WatermarkReapplyResult(1, 0, 0), reapplyResult);
        }

        var reloaded = (await (await env.Admin.GetAsync($"{CatalogAdminApi}/products/{product1.Id}")).Content.ReadFromJsonAsync<ProductDetailView>())!;
        var rotated = Assert.Single(reloaded.Images);
        Assert.NotEqual(uploaded.StorageKey, rotated.StorageKey);
        var cleanPixel = PixelOf(await File.ReadAllBytesAsync(env.PathOf(rotated.StorageKey)), 69, 39);
        Assert.True(cleanPixel.Blue > 200, $"Expected clean unwatermarked photo after reapply, got {cleanPixel}");
        Assert.True(File.Exists(env.PathOf(uploaded.StorageKey))); // Old key kept for historical references

        // DEC-11: Server-side search & pagination endpoint (/products/paged) works with LIKE escaping, while /products stays intact
        using (var pagedRes = await env.Admin.GetAsync($"{CatalogAdminApi}/products/paged?search=4070&status=published&page=1&pageSize=10"))
        {
            Assert.Equal(HttpStatusCode.OK, pagedRes.StatusCode);
            var paged = (await pagedRes.Content.ReadFromJsonAsync<PagedResult<ProductSummaryView>>())!;
            Assert.Equal(1, paged.Total);
            Assert.Equal(product1.Id, Assert.Single(paged.Items).Id);
        }
        using (var wildcardRes = await env.Admin.GetAsync($"{CatalogAdminApi}/products/paged?search=%25&page=1&pageSize=10"))
        {
            Assert.Equal(HttpStatusCode.OK, wildcardRes.StatusCode);
            var paged = (await wildcardRes.Content.ReadFromJsonAsync<PagedResult<ProductSummaryView>>())!;
            Assert.Equal(0, paged.Total);
        }
        using (var legacyListRes = await env.Admin.GetAsync($"{CatalogAdminApi}/products"))
        {
            Assert.Equal(HttpStatusCode.OK, legacyListRes.StatusCode);
            var all = (await legacyListRes.Content.ReadFromJsonAsync<List<ProductSummaryView>>())!;
            Assert.Equal(2, all.Count);
        }
    }
}
