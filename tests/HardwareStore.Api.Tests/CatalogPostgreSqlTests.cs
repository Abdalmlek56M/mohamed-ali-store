using HardwareStore.Modules.Catalog;
using Microsoft.EntityFrameworkCore;
using SkiaSharp;
using Testcontainers.PostgreSql;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class CatalogPostgreSqlTests(CatalogPostgreSqlFixture fixture)
    : IClassFixture<CatalogPostgreSqlFixture>
{
    [Fact]
    public async Task Migration_creates_catalog_tables_and_storefront_hides_draft_products()
    {
        await using var db = fixture.CreateContext();
        var applied = await db.Database.GetAppliedMigrationsAsync();
        Assert.Contains("20261105162018_M4_Catalog", applied);

        var category = new CatalogCategory
        {
            Id = Guid.CreateVersion7(),
            Name = "Graphics Cards",
            Slug = "graphics-cards",
            CreatedAtUtc = DateTimeOffset.UtcNow,
            UpdatedAtUtc = DateTimeOffset.UtcNow
        };
        db.Categories.Add(category);
        db.Products.AddRange(
            NewProduct(category.Id, "Published GPU", "published-gpu", "GPU-001", CatalogProductStatus.Published),
            NewProduct(category.Id, "Draft GPU", "draft-gpu", "GPU-002", CatalogProductStatus.Draft));
        await db.SaveChangesAsync();

        var storefront = new ProductSearchService(new TestCatalogContextFactory(fixture.Options));
        var page = await storefront.GetProductsAsync(
            "graphics-cards", null, null, null, null, null, [], CatalogProductSort.Newest, 1, 20);
        Assert.Single(page.Items);
        Assert.Equal("published-gpu", page.Items[0].Slug);
    }

    [Fact]
    public async Task Search_suggestions_cover_name_sku_brand_and_category_without_private_fields()
    {
        await using var db = fixture.CreateContext();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var category = new CatalogCategory
        {
            Id = Guid.CreateVersion7(), Name = $"Suggest Cards {suffix}", Slug = $"suggest-cards-{suffix}",
            IsActive = true, CreatedAtUtc = DateTimeOffset.UtcNow, UpdatedAtUtc = DateTimeOffset.UtcNow
        };
        var brand = new CatalogBrand
        {
            Id = Guid.CreateVersion7(), Name = $"SuggestBrand{suffix}", Slug = $"suggest-brand-{suffix}",
            IsActive = true, CreatedAtUtc = DateTimeOffset.UtcNow, UpdatedAtUtc = DateTimeOffset.UtcNow
        };
        db.Categories.Add(category);
        db.Brands.Add(brand);
        var product = NewProduct(category.Id, $"Suggest GPU {suffix}", $"suggest-gpu-{suffix}",
            $"SUG-{suffix}", CatalogProductStatus.Published);
        product.BrandId = brand.Id;
        db.Products.Add(product);
        await db.SaveChangesAsync();

        var storefront = new ProductSearchService(new TestCatalogContextFactory(fixture.Options));
        Assert.Single(await storefront.SuggestAsync($"SuggestBrand{suffix}", 8));
        Assert.Single(await storefront.SuggestAsync($"SUG-{suffix}", 8));
        Assert.Single(await storefront.SuggestAsync($"Suggest Cards {suffix}", 8));
        var byName = await storefront.SuggestAsync($"Suggest GPU {suffix}", 8);
        Assert.Single(byName);
        Assert.Equal($"suggest-gpu-{suffix}", byName[0].Slug);
        Assert.Null(typeof(ProductSuggestionView).GetProperty("AcquisitionCost"));
    }

    [Fact]
    public async Task Storefront_applies_effective_hierarchy_price_filters_sorting_and_pagination()
    {
        await using var db = fixture.CreateContext();
        var inactiveParent = new CatalogCategory
        {
            Id = Guid.CreateVersion7(),
            Name = "Retired",
            Slug = "retired",
            IsActive = false,
            CreatedAtUtc = DateTimeOffset.UtcNow,
            UpdatedAtUtc = DateTimeOffset.UtcNow
        };
        var hiddenChild = new CatalogCategory
        {
            Id = Guid.CreateVersion7(),
            ParentId = inactiveParent.Id,
            Name = "Hidden child",
            Slug = "hidden-child",
            IsActive = true,
            CreatedAtUtc = DateTimeOffset.UtcNow,
            UpdatedAtUtc = DateTimeOffset.UtcNow
        };
        var activeCategory = new CatalogCategory
        {
            Id = Guid.CreateVersion7(),
            Name = "Active products",
            Slug = "active-products",
            CreatedAtUtc = DateTimeOffset.UtcNow,
            UpdatedAtUtc = DateTimeOffset.UtcNow
        };
        db.Categories.AddRange(inactiveParent, hiddenChild, activeCategory);
        var cheap = NewProduct(
            activeCategory.Id, "Cheap product", "cheap-product", "P-100", CatalogProductStatus.Published);
        cheap.CreatedAtUtc = DateTimeOffset.UtcNow.AddDays(-2);
        cheap.BasePrice = 50m;
        cheap.Specifications.Add(new CatalogProductSpecification
        {
            Id = Guid.CreateVersion7(),
            GroupName = "Memory",
            Name = "Capacity",
            Value = "8 GB"
        });
        var expensive = NewProduct(
            activeCategory.Id, "Expensive product", "expensive-product", "P-300", CatalogProductStatus.Published);
        expensive.BasePrice = 300m;
        expensive.CreatedAtUtc = DateTimeOffset.UtcNow.AddDays(-1);
        expensive.Specifications.Add(new CatalogProductSpecification
        {
            Id = Guid.CreateVersion7(),
            GroupName = "Platform",
            Name = "Socket",
            Value = "AM5"
        });
        expensive.Specifications.Add(new CatalogProductSpecification
        {
            Id = Guid.CreateVersion7(),
            GroupName = "Memory",
            Name = "Capacity",
            Value = "16 GB"
        });
        db.Products.AddRange(
            cheap,
            expensive,
            NewProduct(hiddenChild.Id, "Hidden product", "hidden-product", "P-HIDDEN", CatalogProductStatus.Published));
        await db.SaveChangesAsync();

        var storefront = new ProductSearchService(new TestCatalogContextFactory(fixture.Options));
        var filtered = await storefront.GetProductsAsync(
            "active-products", null, null, null, null, 100m, [], CatalogProductSort.PriceAscending, 1, 1);
        Assert.Equal(1, filtered.Total);
        Assert.Equal("cheap-product", filtered.Items.Single().Slug);
        Assert.Contains(filtered.Items.Single().Specifications,
            specification => specification.Name == "Capacity" && specification.Value == "8 GB");

        var allPublished = await storefront.GetProductsAsync(
            "active-products", null, null, null, null, null, [], CatalogProductSort.PriceAscending, 1, 10);
        Assert.Equal(["cheap-product", "expensive-product"], allPublished.Items.Select(item => item.Slug));
        Assert.DoesNotContain(allPublished.Items, item => item.Slug == "hidden-product");

        var newest = await storefront.GetProductsAsync(
            "active-products", null, null, null, null, null, [], CatalogProductSort.Newest, 1, 10);
        Assert.Equal(["expensive-product", "cheap-product"], newest.Items.Select(item => item.Slug));

        var oldest = await storefront.GetProductsAsync(
            "active-products", null, null, null, null, null, [], CatalogProductSort.Oldest, 1, 10);
        Assert.Equal(["cheap-product", "expensive-product"], oldest.Items.Select(item => item.Slug));

        var nameAscending = await storefront.GetProductsAsync(
            "active-products", null, null, null, null, null, [], CatalogProductSort.NameAscending, 1, 10);
        Assert.Equal(["cheap-product", "expensive-product"], nameAscending.Items.Select(item => item.Slug));

        var nameDescending = await storefront.GetProductsAsync(
            "active-products", null, null, null, null, null, [], CatalogProductSort.NameDescending, 1, 10);
        Assert.Equal(["expensive-product", "cheap-product"], nameDescending.Items.Select(item => item.Slug));

        var specificationFiltered = await storefront.GetProductsAsync(
            "active-products", null, null, null, null, null, ["Memory|Capacity|8 GB"],
            CatalogProductSort.NameAscending, 1, 10);
        Assert.Equal("cheap-product", specificationFiltered.Items.Single().Slug);

        var specificationFilters = await storefront.GetSpecificationFiltersAsync();
        var capacityFilter = Assert.Single(specificationFilters, filter =>
            filter.GroupName == "Memory" && filter.Name == "Capacity");
        Assert.Contains("8 GB", capacityFilter.Values);

        var details = await storefront.GetProductBySlugAsync("cheap-product");
        Assert.Equal(50m, details.BasePrice);
        Assert.Equal("8 GB", Assert.Single(details.Specifications).Value);
    }

    [Fact]
    public async Task Primary_image_is_automatic_and_promoted_after_deleting_current_primary()
    {
        var root = Path.Combine(Path.GetTempPath(), "hardware-store-catalog-tests", Guid.NewGuid().ToString("N"));
        try
        {
            await using var db = fixture.CreateContext();
            var category = new CatalogCategory
            {
                Id = Guid.CreateVersion7(),
                Name = "Media products",
                Slug = $"media-products-{Guid.NewGuid():N}",
                CreatedAtUtc = DateTimeOffset.UtcNow,
                UpdatedAtUtc = DateTimeOffset.UtcNow
            };
            db.Categories.Add(category);
            var product = NewProduct(
                category.Id, "Media product", $"media-product-{Guid.NewGuid():N}",
                $"MEDIA-{Guid.NewGuid():N}", CatalogProductStatus.Published);
            db.Products.Add(product);
            await db.SaveChangesAsync();

            var options = new CatalogMediaOptions { RootPath = root };
            var storage = new LocalCatalogMediaStorage(
                options, new SkiaCatalogImageProcessor(options));
            var management = new ProductImageService(
                new TestCatalogContextFactory(fixture.Options),
                storage,
                TimeProvider.System,
                []);
            var first = await management.AddImageAsync(
                product.Id, "First", false, CreatePngUpload());
            var second = await management.AddImageAsync(
                product.Id, "Second", true, CreatePngUpload());

            Assert.True(first.IsPrimary);
            Assert.True(second.IsPrimary);
            await management.DeleteImageAsync(product.Id, second.Id);
            await using var proof = fixture.CreateContext();
            var remaining = await proof.ProductImages.SingleAsync(image => image.ProductId == product.Id);
            Assert.Equal(first.Id, remaining.Id);
            Assert.True(remaining.IsPrimary);
            Assert.False(string.IsNullOrWhiteSpace(remaining.OriginalStorageKey));
            Assert.EndsWith(".original", remaining.OriginalStorageKey);
        }
        finally
        {
            if (Directory.Exists(root))
                Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public async Task A_category_keeps_its_sale_price_switches_and_at_least_one_stays_on()
    {
        var taxonomy = new TaxonomyService(new TestCatalogContextFactory(fixture.Options), TimeProvider.System);
        var slug = $"gpu-{Guid.NewGuid():N}"[..12];
        var created = await taxonomy.SaveCategoryAsync(null, new CategoryInput("GPU", slug, null, null, null, 0, true, null));
        Assert.Equal(new CategoryPriceOptions(), created.PriceOptions);

        var switched = await taxonomy.SaveCategoryAsync(created.Id,
            new CategoryInput("GPU", slug, null, null, null, 0, true, created.RowVersion, PriceOptions: new CategoryPriceOptions(WithBoard: false)));

        Assert.Equal(new CategoryPriceOptions(true, false, true), switched.PriceOptions);
        Assert.Equal(switched.PriceOptions, (await taxonomy.GetCategoriesAsync()).Single(category => category.Id == created.Id).PriceOptions);
        await Assert.ThrowsAsync<CatalogValidationException>(() => taxonomy.SaveCategoryAsync(created.Id,
            new CategoryInput("GPU", slug, null, null, null, 0, true, switched.RowVersion, PriceOptions: new CategoryPriceOptions(false, false, false))));
    }

    [Fact]
    public async Task Taxonomy_rules_enforce_hierarchy_slugs_versions_and_publish_guard()
    {
        var taxonomy = new TaxonomyService(new TestCatalogContextFactory(fixture.Options), TimeProvider.System);
        var products = new ProductManagementService(new TestCatalogContextFactory(fixture.Options), TimeProvider.System);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var parent = await taxonomy.SaveCategoryAsync(null,
            new CategoryInput("Parent", $"parent-{suffix}", null, null, null, 0, true, null));
        var child = await taxonomy.SaveCategoryAsync(null,
            new CategoryInput("Child", $"child-{suffix}", parent.Id, null, null, 1, true, null));
        Assert.True(child.IsEffectivelyActive);
        var named = await taxonomy.SaveCategoryAsync(child.Id,
            new CategoryInput("Child", $"child-{suffix}", parent.Id, null, null, 1, true, child.RowVersion, NameEn: " Child EN "));
        Assert.Equal("Child EN", named.NameEn);
        var iconed = await taxonomy.SaveCategoryAsync(child.Id,
            new CategoryInput("Child", $"child-{suffix}", parent.Id, null, null, 1, true, named.RowVersion, NameEn: "Child EN", IconKey: "RAM"));
        Assert.Equal("ram", iconed.IconKey);
        Assert.Equal("ram", (await taxonomy.GetCategoryTreeAsync()).SelectMany(root => root.Children).Single(item => item.Id == child.Id).IconKey);
        child = iconed;

        var cycle = await Assert.ThrowsAsync<CatalogValidationException>(() => taxonomy.SaveCategoryAsync(parent.Id,
            new CategoryInput("Parent", parent.Slug, child.Id, null, null, 0, true, parent.RowVersion)));
        Assert.Contains("parentId", cycle.Errors.Keys);
        await Assert.ThrowsAsync<CatalogConflictException>(() => taxonomy.SaveCategoryAsync(null,
            new CategoryInput("Duplicate", parent.Slug, null, null, null, 0, true, null)));
        await Assert.ThrowsAsync<CatalogConflictException>(() => taxonomy.SaveCategoryAsync(parent.Id,
            new CategoryInput("Parent", parent.Slug, null, null, null, 0, true, parent.RowVersion + 5)));

        var inactiveParent = await taxonomy.SaveCategoryAsync(parent.Id,
            new CategoryInput("Parent", parent.Slug, null, null, null, 0, false, parent.RowVersion));
        Assert.False(inactiveParent.IsEffectivelyActive);
        Assert.False((await taxonomy.GetCategoriesAsync()).Single(item => item.Id == child.Id).IsEffectivelyActive);

        var badUrl = await Assert.ThrowsAsync<CatalogValidationException>(() => taxonomy.SaveBrandAsync(null,
            new BrandInput("Brand", $"brand-{suffix}", null, null, "ftp://example.test", true, null)));
        Assert.Contains("supportUrl", badUrl.Errors.Keys);
        var brand = await taxonomy.SaveBrandAsync(null,
            new BrandInput("Brand", $"brand-{suffix}", null, null, "https://example.test", true, null));
        Assert.Contains(await taxonomy.GetBrandsAsync(), item => item.Id == brand.Id);

        var draft = await products.SaveProductAsync(null, new ProductInput("Guarded", $"guarded-{suffix}",
            $"GUARD-{suffix}", null, child.Id, brand.Id, null, null, 10m, CatalogProductStatus.Draft,
            CatalogProductCondition.New, [], null));
        var blocked = await Assert.ThrowsAsync<CatalogValidationException>(() =>
            products.SetProductStatusAsync(draft.Id, CatalogProductStatus.Published, draft.RowVersion));
        Assert.Contains("status", blocked.Errors.Keys);
    }

    [Fact]
    public async Task Product_names_are_found_by_text_of_any_status_and_wildcards_in_the_text_are_literal()
    {
        await using var db = fixture.CreateContext();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var category = new CatalogCategory
        {
            Id = Guid.CreateVersion7(), Name = "Name lookup", Slug = $"name-lookup-{suffix}",
            CreatedAtUtc = DateTimeOffset.UtcNow, UpdatedAtUtc = DateTimeOffset.UtcNow
        };
        db.Categories.Add(category);
        await db.SaveChangesAsync();
        var management = new ProductManagementService(new TestCatalogContextFactory(fixture.Options), TimeProvider.System);
        var names = new[] { $"Zeta{suffix} 100%", $"Zeta{suffix} 1000", $"Zeta{suffix}_x" };
        foreach (var (name, index) in names.Select((name, index) => (name, index)))
            await management.SaveProductAsync(null, new ProductInput(name, $"zeta-{suffix}-{index}", $"ZETA-{suffix}-{index}",
                null, category.Id, null, null, null, 10m, CatalogProductStatus.Draft, CatalogProductCondition.New, [], null));

        var all = await management.FindNamesAsync($"zeta{suffix}", 10);
        Assert.Equal(3, all.Count);
        Assert.All(all, match => Assert.Equal(category.Id, match.CategoryId));
        Assert.Equal(all.Select(match => match.Name).Order(StringComparer.Ordinal), all.Select(match => match.Name));

        Assert.Equal($"Zeta{suffix} 100%", Assert.Single(await management.FindNamesAsync($"{suffix} 100%", 10)).Name);
        Assert.Equal($"Zeta{suffix}_x", Assert.Single(await management.FindNamesAsync($"{suffix}_", 10)).Name);
        Assert.Equal(2, (await management.FindNamesAsync($"zeta{suffix}", 2)).Count);
    }

    [Fact]
    public async Task Product_management_persists_condition_and_specifications()
    {
        await using var db = fixture.CreateContext();
        var category = new CatalogCategory
        {
            Id = Guid.CreateVersion7(),
            Name = "Managed products",
            Slug = $"managed-products-{Guid.NewGuid():N}",
            CreatedAtUtc = DateTimeOffset.UtcNow,
            UpdatedAtUtc = DateTimeOffset.UtcNow
        };
        db.Categories.Add(category);
        await db.SaveChangesAsync();
        var management = new ProductManagementService(
            new TestCatalogContextFactory(fixture.Options),
            TimeProvider.System);

        var created = await management.SaveProductAsync(null, new ProductInput(
            "Managed product",
            $"managed-product-{Guid.NewGuid():N}",
            $"MANAGED-{Guid.NewGuid():N}",
            null,
            category.Id,
            null,
            "Management test",
            "Management CRUD test",
            100m,
            CatalogProductStatus.Draft,
            CatalogProductCondition.New,
            [new ProductSpecificationInput(null, "Capacity", "Capacity", "16 GB", 0)],
            null));

        Assert.Equal(CatalogProductCondition.New, created.Condition);
        Assert.Equal("16 GB", created.Specifications.Single().Value);

        var updated = await management.SaveProductAsync(created.Id, new ProductInput(
            created.Name,
            created.Slug,
            created.Sku,
            null,
            created.CategoryId,
            null,
            created.ShortDescription,
            created.Description,
            created.BasePrice,
            created.Status,
            CatalogProductCondition.Used,
            [new ProductSpecificationInput(null, "Capacity", "Capacity", "24 GB", 0)],
            created.RowVersion));

        Assert.Equal(CatalogProductCondition.Used, updated.Condition);
        Assert.Equal("24 GB", updated.Specifications.Single().Value);

        // Undefined enum values are rejected with 400
        await Assert.ThrowsAsync<CatalogValidationException>(() => management.SaveProductAsync(null, new ProductInput(
            "Bad Status", $"bad-status-{Guid.NewGuid():N}", $"BADST-{Guid.NewGuid():N}", null,
            category.Id, null, null, null, 10m, (CatalogProductStatus)99, CatalogProductCondition.New, [], null)));
        await Assert.ThrowsAsync<CatalogValidationException>(() => management.SaveProductAsync(null, new ProductInput(
            "Bad Cond", $"bad-cond-{Guid.NewGuid():N}", $"BADCN-{Guid.NewGuid():N}", null,
            category.Id, null, null, null, 10m, CatalogProductStatus.Draft, (CatalogProductCondition)99, [], null)));
        await Assert.ThrowsAsync<CatalogValidationException>(() =>
            management.SetProductStatusAsync(updated.Id, (CatalogProductStatus)99, updated.RowVersion));
    }

    [Fact]
    public async Task Public_product_search_and_suggestions_escape_like_wildcards_literally()
    {
        await using var db = fixture.CreateContext();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var category = new CatalogCategory
        {
            Id = Guid.CreateVersion7(), Name = $"WildCat {suffix}", Slug = $"wild-cat-{suffix}",
            IsActive = true, CreatedAtUtc = DateTimeOffset.UtcNow, UpdatedAtUtc = DateTimeOffset.UtcNow
        };
        db.Categories.Add(category);
        db.Products.AddRange(
            NewProduct(category.Id, $"Wild{suffix} 50% Off", $"wild-pct-{suffix}", $"WPCT-{suffix}", CatalogProductStatus.Published),
            NewProduct(category.Id, $"Wild{suffix} 500 Off", $"wild-num-{suffix}", $"WNUM-{suffix}", CatalogProductStatus.Published),
            NewProduct(category.Id, $"Wild{suffix}_exact", $"wild-und-{suffix}", $"WUND-{suffix}", CatalogProductStatus.Published));
        await db.SaveChangesAsync();

        var search = new ProductSearchService(new TestCatalogContextFactory(fixture.Options));
        var pctPage = await search.GetProductsAsync($"wild-cat-{suffix}", null, $"Wild{suffix} 50%", null, null, null, [], CatalogProductSort.Newest, 1, 20);
        Assert.Equal($"wild-pct-{suffix}", Assert.Single(pctPage.Items).Slug);

        var pctSuggest = await search.SuggestAsync($"Wild{suffix} 50%", 10);
        Assert.Equal($"wild-pct-{suffix}", Assert.Single(pctSuggest).Slug);

        var undPage = await search.GetProductsAsync($"wild-cat-{suffix}", null, $"Wild{suffix}_", null, null, null, [], CatalogProductSort.Newest, 1, 20);
        Assert.Equal($"wild-und-{suffix}", Assert.Single(undPage.Items).Slug);

        var undSuggest = await search.SuggestAsync($"Wild{suffix}_", 10);
        Assert.Equal($"wild-und-{suffix}", Assert.Single(undSuggest).Slug);
    }

    [Fact]
    public async Task Category_and_brand_slugs_over_160_chars_fail_with_400_validation_not_409()
    {
        var taxonomy = new TaxonomyService(new TestCatalogContextFactory(fixture.Options), TimeProvider.System);
        var tooLongSlug = new string('s', 161);

        var catErr = await Assert.ThrowsAsync<CatalogValidationException>(() =>
            taxonomy.SaveCategoryAsync(null, new CategoryInput("Long", tooLongSlug, null, null, null, 0, true, null)));
        Assert.Equal(400, catErr.StatusCode);

        var brandErr = await Assert.ThrowsAsync<CatalogValidationException>(() =>
            taxonomy.SaveBrandAsync(null, new BrandInput("Long", tooLongSlug, null, null, null, true, null)));
        Assert.Equal(400, brandErr.StatusCode);
    }

    [Fact]
    public async Task Product_image_primary_handles_concurrent_uploads_prevents_zero_primary_and_guards_thumbnail_on_delete()
    {
        var root = Path.Combine(Path.GetTempPath(), "hardware-store-catalog-tests", Guid.NewGuid().ToString("N"));
        try
        {
            await using var db = fixture.CreateContext();
            var suffix = Guid.NewGuid().ToString("N")[..8];
            var category = new CatalogCategory
            {
                Id = Guid.CreateVersion7(), Name = $"Conc {suffix}", Slug = $"conc-{suffix}",
                CreatedAtUtc = DateTimeOffset.UtcNow, UpdatedAtUtc = DateTimeOffset.UtcNow
            };
            db.Categories.Add(category);
            var product = NewProduct(category.Id, $"Conc GPU {suffix}", $"conc-gpu-{suffix}", $"CONC-{suffix}", CatalogProductStatus.Published);
            db.Products.Add(product);
            await db.SaveChangesAsync();

            var options = new CatalogMediaOptions { RootPath = root };
            var storage = new LocalCatalogMediaStorage(options, new SkiaCatalogImageProcessor(options));
            var blockedKey = string.Empty;
            var guard = new ThumbnailMatchGuard(() => blockedKey);
            var service = new ProductImageService(new TestCatalogContextFactory(fixture.Options), storage, TimeProvider.System, [guard]);

            // First image alone cannot have IsPrimary unset (400)
            var solo = await service.AddImageAsync(product.Id, "Solo", true, CreatePngUpload());
            Assert.True(solo.IsPrimary);
            await Assert.ThrowsAsync<CatalogValidationException>(() =>
                service.UpdateImageAsync(product.Id, solo.Id, "Solo", 0, isPrimary: false));

            // 4 concurrent primary uploads must serialize via product lock (no 23505) and leave exactly 1 primary
            var concurrent = await Task.WhenAll(Enumerable.Range(1, 4).Select(i =>
                service.AddImageAsync(product.Id, $"Img {i}", isPrimary: true, CreatePngUpload())));
            Assert.Equal(4, concurrent.Length);
            await using (var check = fixture.CreateContext())
            {
                var all = await check.ProductImages.Where(img => img.ProductId == product.Id).ToListAsync();
                Assert.Equal(5, all.Count);
                Assert.Single(all, img => img.IsPrimary);
            }

            // Swapping primary back to the oldest (smallest Id) image succeeds without 23505
            var swapped = await service.UpdateImageAsync(product.Id, solo.Id, "Solo primary", 0, isPrimary: true);
            Assert.True(swapped.IsPrimary);

            // Unsetting primary when other images exist promotes another image instead of leaving 0 primaries
            var demoted = await service.UpdateImageAsync(product.Id, solo.Id, "Solo demoted", 10, isPrimary: false);
            Assert.False(demoted.IsPrimary);
            await using (var check = fixture.CreateContext())
                Assert.Single(await check.ProductImages.Where(img => img.ProductId == product.Id && img.IsPrimary).ToListAsync());

            // DeleteImageAsync checks ThumbnailStorageKey against guards too
            blockedKey = solo.ThumbnailStorageKey;
            await Assert.ThrowsAsync<CatalogValidationException>(() => service.DeleteImageAsync(product.Id, solo.Id));
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }

    private sealed class ThumbnailMatchGuard(Func<string> getBlockedKey) : IMediaReferenceGuard
    {
        public Task<IReadOnlyList<MediaReferenceInfo>> FindReferencesAsync(string storageKey, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<MediaReferenceInfo>>(
                string.Equals(storageKey, getBlockedKey(), StringComparison.Ordinal)
                    ? [new MediaReferenceInfo("Retail", "OrderItem", Guid.NewGuid(), "Order snapshot uses thumbnail.")]
                    : []);
    }

    private static CatalogProduct NewProduct(
        Guid categoryId,
        string name,
        string slug,
        string sku,
        CatalogProductStatus status) =>
        new()
        {
            Id = Guid.CreateVersion7(),
            CategoryId = categoryId,
            Name = name,
            Slug = slug,
            Sku = sku,
            BasePrice = 100m,
            Status = status,
            CreatedAtUtc = DateTimeOffset.UtcNow,
            UpdatedAtUtc = DateTimeOffset.UtcNow
        };

    private static CatalogImageUpload CreatePngUpload()
    {
        using var bitmap = new SKBitmap(40, 30);
        using var canvas = new SKCanvas(bitmap);
        canvas.Clear(SKColors.SteelBlue);
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SKEncodedImageFormat.Png, 100)!;
        var bytes = data.ToArray();
        return new CatalogImageUpload(
            new MemoryStream(bytes), bytes.Length, "preview.png", "image/png");
    }

    private sealed class TestCatalogContextFactory(DbContextOptions<CatalogDbContext> options)
        : IDbContextFactory<CatalogDbContext>
    {
        public CatalogDbContext CreateDbContext() => new(options);
        public Task<CatalogDbContext> CreateDbContextAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(CreateDbContext());
    }
}

public sealed class CatalogPostgreSqlFixture : IAsyncLifetime
{
    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:17-alpine")
        .WithDatabase("catalog_m4_test")
        .WithUsername("catalog_test")
        .WithPassword("test-only-password")
        .Build();

    public DbContextOptions<CatalogDbContext> Options { get; private set; } = null!;

    public async Task InitializeAsync()
    {
        await _postgres.StartAsync();
        Options = new DbContextOptionsBuilder<CatalogDbContext>()
            .UseNpgsql(_postgres.GetConnectionString())
            .Options;
        await using var context = CreateContext();
        await context.Database.MigrateAsync();
    }

    public CatalogDbContext CreateContext() => new(Options);
    public Task DisposeAsync() => _postgres.DisposeAsync().AsTask();
}

