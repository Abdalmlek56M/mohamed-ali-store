using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class ReviewsAndOffersPostgreSqlTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    [Fact]
    public async Task Launch_hides_published_reviews_and_rejects_writing_and_publication_even_when_a_legacy_setting_is_enabled()
    {
        var database = await fixture.CreateDatabaseAsync();
        var (productId, _) = await SeedProductAsync(database, "launch-reviews");
        var user = await EmailCodeSignInTests.CreateAccountAsync(database, "launch-reviewer@example.test",
            verified: true, active: true, roleCode: "Customer");
        var moderator = await EmailCodeSignInTests.CreateAccountAsync(database, "launch-moderator@example.test",
            verified: true, active: true, roleCode: "LaunchReviewModerator", "Catalog.ManageProducts");
        await using (var db = database.CreateStorefrontContext())
        {
            var settings = await db.StoreSettings.SingleOrDefaultAsync();
            if (settings is null)
            {
                settings = new StoreSettings();
                db.StoreSettings.Add(settings);
            }
            settings.Reviews = new ReviewSettings { Enabled = true };
            await db.SaveChangesAsync();
        }

        var reviews = new ReviewService(new CatalogFactory(database.ConnectionString), TimeProvider.System);
        var input = new ReviewInput(5, null, "A review from before the launch.", false);
        var product = await reviews.UpsertProductReviewAsync(user, productId, input);
        var store = await reviews.UpsertStoreReviewAsync(user, input);
        await reviews.ModerateAsync("Product", product.Id, new ModerationRequest("Publish", null, product.RowVersion), moderator);
        var published = await reviews.ModerateAsync("Store", store.Id, new ModerationRequest("Publish", null, store.RowVersion), moderator);

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var customer = await AdminApiFactory.SignedInAsync(factory, "launch-reviewer@example.test");
        using var admin = await AdminApiFactory.SignedInAsync(factory, "launch-moderator@example.test");
        using var moderationList = await admin.GetAsync("/api/v1/admin/reviews");
        Assert.Equal(HttpStatusCode.OK, moderationList.StatusCode);

        foreach (var path in new[] { $"/api/v1/catalog/products/{productId}/reviews", "/api/v1/content/store-reviews" })
        {
            using var response = await customer.GetAsync(path);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.True(response.Headers.CacheControl?.NoStore == true);
            using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            Assert.Equal(0, body.RootElement.GetProperty("items").GetArrayLength());
            Assert.Equal(0, body.RootElement.GetProperty("aggregate").GetProperty("publishedCount").GetInt32());
        }
        foreach (var path in new[] { $"/api/v1/reviews/products/{productId}", "/api/v1/reviews/store" })
        {
            using var response = await TestSignIn.SendJsonAsync(customer, HttpMethod.Put, path, input);
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }

        using var moderation = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/reviews/Store/{store.Id}/moderate",
            new ModerationRequest("Publish", null, published.RowVersion));
        Assert.Equal(HttpStatusCode.Forbidden, moderation.StatusCode);
        var mine = await customer.GetFromJsonAsync<MyReviewsResponse>("/api/v1/reviews/mine");
        Assert.Equal(product.Id, Assert.Single(mine!.ProductReviews).Id);
        Assert.Equal(published.RowVersion, Assert.Single(mine.StoreReview).RowVersion);
        var otherAccount = await admin.GetFromJsonAsync<MyReviewsResponse>("/api/v1/reviews/mine");
        Assert.Empty(otherAccount!.ProductReviews);
        Assert.Empty(otherAccount.StoreReview);
        using var deleted = await TestSignIn.SendJsonAsync(customer, HttpMethod.Delete, "/api/v1/reviews/store", null);
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        Assert.Empty((await reviews.GetMineAsync(user)).StoreReview);
    }

    [Fact]
    public async Task Admin_review_pages_have_stable_boundaries_across_both_types()
    {
        var database = await fixture.CreateDatabaseAsync();
        var (productId, _) = await SeedProductAsync(database, "page-reviews");
        var reviews = new ReviewService(new CatalogFactory(database.ConnectionString), new FrozenTimeProvider());
        var user = Guid.NewGuid();
        var input = new ReviewInput(4, null, "Review text for moderation.", false);
        var product = await reviews.UpsertProductReviewAsync(user, productId, input);
        var store = await reviews.UpsertStoreReviewAsync(user, input);

        var first = await reviews.ListAdminAsync(null, ReviewStatus.Pending, 1, 1);
        var second = await reviews.ListAdminAsync(null, ReviewStatus.Pending, 2, 1);
        Assert.Equal(2, first.Total);
        Assert.Equal(2, second.Total);
        Assert.Equal(product.Id, Assert.Single(first.Items).Id);
        Assert.Equal(store.Id, Assert.Single(second.Items).Id);
        Assert.Empty((await reviews.ListAdminAsync(null, null, int.MaxValue, 100)).Items);
        Assert.Single((await reviews.ListAdminAsync("Store", ReviewStatus.Pending, 1, 1)).Items);
    }

    [Fact]
    public async Task Delivery_freezes_catalog_product_identity_even_if_inventory_is_relinked_later()
    {
        var database = await fixture.CreateDatabaseAsync();
        var (original, _) = await SeedProductAsync(database, "original-review-product");
        var (replacement, _) = await SeedProductAsync(database, "replacement-review-product");
        var retail = database.CreateRetailServices();
        var item = await retail.ReceiveItemAsync(new ReceiptLine("Purchased model", "New", 1, 100m, 500m, ProductId: original));
        await retail.PublishAsync(item);
        var order = await retail.CheckoutAsync(Checkout([StockLine(item.Id)], OrderFulfillment.Pickup));
        await retail.StatusesAsync(order, OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered);

        await using var db = database.CreateRetailContext();
        await db.StockItems.Where(row => row.Id == item.Id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.ProductId, (Guid?)replacement));
        await db.Units.Where(row => row.StockItemId == item.Id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.ProductId, (Guid?)replacement));
        var snapshot = await db.OrderItemComponents.Where(row => row.OrderItem.OrderId == order.Id).SingleAsync();
        Assert.NotNull(snapshot.PartSnapshotCapturedAtUtc);
        using var json = JsonDocument.Parse(snapshot.PartSnapshot!);
        Assert.Equal(original, json.RootElement.GetProperty("catalogProductId").GetGuid());
    }

    private sealed class FrozenTimeProvider : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(2026, 12, 19, 12, 0, 0, TimeSpan.Zero);
    }

    [Fact]
    public async Task Product_and_store_reviews_require_moderation_before_publication()
    {
        var database = await fixture.CreateDatabaseAsync();
        var (productId, _) = await SeedProductAsync(database, "reviews");
        var reviews = new ReviewService(new CatalogFactory(database.ConnectionString), TimeProvider.System);
        var user = Guid.NewGuid();

        var product = await reviews.UpsertProductReviewAsync(
            user,
            productId,
            new ReviewInput(5, "Excellent", "Very solid component and fast delivery.", true));
        Assert.Equal(ReviewStatus.Pending, product.Status);
        Assert.Empty((await reviews.GetProductReviewsAsync(productId)).Items);

        var store = await reviews.UpsertStoreReviewAsync(
            user,
            new ReviewInput(4, null, "The store experience was clear and helpful.", false));
        Assert.Equal(ReviewStatus.Pending, store.Status);
        Assert.Empty((await reviews.GetStoreReviewsAsync()).Items);

        var moderated = await reviews.ModerateAsync(
            "Product",
            product.Id,
            new ModerationRequest("Publish", null, product.RowVersion),
            Guid.NewGuid());
        Assert.Equal(ReviewStatus.Published, moderated.Status);
        var storeModerated = await reviews.ModerateAsync(
            "Store",
            store.Id,
            new ModerationRequest("Publish", null, store.RowVersion),
            Guid.NewGuid());

        var productResponse = await reviews.GetProductReviewsAsync(productId);
        Assert.Single(productResponse.Items);
        Assert.Equal(5m, productResponse.Aggregate.AverageRating);
        Assert.Equal(1, productResponse.Aggregate.PublishedCount);
        Assert.Equal(1, productResponse.Aggregate.Distribution.Single(item => item.Stars == 5).Count);

        var storeResponse = await reviews.GetStoreReviewsAsync();
        Assert.Equal(4m, storeResponse.Aggregate.AverageRating);

        // Editing an existing review returns it to moderation instead of silently staying public.
        var edited = await reviews.UpsertProductReviewAsync(
            user,
            productId,
            new ReviewInput(3, null, "Updated opinion after more testing.", true));
        Assert.Equal(ReviewStatus.Pending, edited.Status);
        Assert.Equal(moderated.Id, edited.Id);
        Assert.Empty((await reviews.GetProductReviewsAsync(productId)).Items);

        await reviews.DeleteProductReviewAsync(user, productId);
        await reviews.DeleteStoreReviewAsync(user);
        var mine = await reviews.GetMineAsync(user);
        Assert.Empty(mine.ProductReviews);
        Assert.Empty(mine.StoreReview);
        Assert.Equal(ReviewStatus.Published, storeModerated.Status);
    }

    [Fact]
    public async Task Offer_requires_published_products_and_respects_active_window()
    {
        var database = await fixture.CreateDatabaseAsync();
        var (productId, basePrice) = await SeedProductAsync(database, "offer");
        var offers = new OfferService(new StorefrontFactory(database.ConnectionString), TimeProvider.System);

        var invalid = await Assert.ThrowsAsync<StorefrontException>(() =>
            offers.CreateAsync(
                new OfferInput(
                    "عرض", "Offer", null, null, DateTimeOffset.UtcNow.AddHours(-1), null, 0,
                    [new OfferItemInput(productId, basePrice)])));
        Assert.Equal(400, invalid.StatusCode);

        var created = await offers.CreateAsync(
            new OfferInput(
                "عرض", "Offer", "وصف", "Description",
                DateTimeOffset.UtcNow.AddHours(-1), DateTimeOffset.UtcNow.AddDays(2), 5,
                [new OfferItemInput(productId, Math.Round(basePrice - 10, 2))]));
        Assert.Equal(OfferStatus.Draft, created.Status);
        Assert.Empty(await offers.GetPublicAsync());

        var published = await offers.SetPublishedAsync(created.Id, true, created.RowVersion);
        Assert.Equal(OfferStatus.Published, published.Status);
        var publicOffers = await offers.GetPublicAsync();
        Assert.Single(publicOffers);
        Assert.Equal(basePrice - 10, publicOffers[0].Items[0].OfferPrice);

        var expired = await offers.CreateAsync(
            new OfferInput(
                "منتهي", "Expired", null, null,
                DateTimeOffset.UtcNow.AddDays(-3), DateTimeOffset.UtcNow.AddDays(-1), 0,
                [new OfferItemInput(productId, basePrice - 5)]));
        await offers.SetPublishedAsync(expired.Id, true, expired.RowVersion);
        Assert.Single(await offers.GetPublicAsync());

        var cancelled = await offers.CancelAsync(published.Id, published.RowVersion);
        Assert.Equal(OfferStatus.Cancelled, cancelled.Status);
        Assert.Empty(await offers.GetPublicAsync());
        await Assert.ThrowsAsync<StorefrontException>(() =>
            offers.UpdateAsync(
                cancelled.Id,
                new OfferUpdateRequest("x", "x", null, null, null, null, 0,
                    [new OfferItemInput(productId, basePrice - 1)], cancelled.RowVersion)));
    }

    private static async Task<(Guid ProductId, decimal BasePrice)> SeedProductAsync(
        OwnerBootstrapDatabase database,
        string prefix)
    {
        await using var catalog = database.CreateCatalogContext();
        var category = new CatalogCategory
        {
            Id = Guid.CreateVersion7(),
            Name = "Reviews Category",
            Slug = $"{prefix}-category-{Guid.NewGuid():N}",
            IsActive = true,
            CreatedAtUtc = DateTimeOffset.UtcNow,
            UpdatedAtUtc = DateTimeOffset.UtcNow
        };
        var product = new CatalogProduct
        {
            Id = Guid.CreateVersion7(),
            CategoryId = category.Id,
            Name = $"{prefix} product",
            Slug = $"{prefix}-product-{Guid.NewGuid():N}",
            Sku = $"{prefix.ToUpperInvariant()}-{Guid.NewGuid():N}",
            BasePrice = 2500m,
            Status = CatalogProductStatus.Published,
            Condition = CatalogProductCondition.New,
            CreatedAtUtc = DateTimeOffset.UtcNow,
            UpdatedAtUtc = DateTimeOffset.UtcNow
        };
        catalog.Categories.Add(category);
        catalog.Products.Add(product);
        await catalog.SaveChangesAsync();
        return (product.Id, product.BasePrice);
    }

    private sealed class CatalogFactory(string connectionString) : IDbContextFactory<CatalogDbContext>
    {
        public CatalogDbContext CreateDbContext() =>
            new(new DbContextOptionsBuilder<CatalogDbContext>().UseNpgsql(connectionString).Options);
    }

    private sealed class StorefrontFactory(string connectionString) : IDbContextFactory<StorefrontDbContext>
    {
        public StorefrontDbContext CreateDbContext() =>
            new(new DbContextOptionsBuilder<StorefrontDbContext>().UseNpgsql(connectionString).Options);
    }
}
