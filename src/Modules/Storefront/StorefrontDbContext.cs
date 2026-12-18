using HardwareStore.Common.Infrastructure.Audit;
using HardwareStore.Common.Infrastructure.Trash;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Storefront;

public sealed class WishlistProductReference
{
    public Guid Id { get; set; }
    public Guid CategoryId { get; set; }
    public required string Name { get; set; }
    public required string Slug { get; set; }
    public required string Sku { get; set; }
    public decimal BasePrice { get; set; }
    public string Status { get; set; } = "Draft";
}

public sealed class WishlistCategoryReference
{
    public Guid Id { get; set; }
    public required string Slug { get; set; }
}

public sealed class WishlistProductImageReference
{
    public Guid Id { get; set; }
    public Guid ProductId { get; set; }
    public required string StorageKey { get; set; }
    public required string ThumbnailStorageKey { get; set; }
    public bool IsPrimary { get; set; }
}

public sealed class OfferStockItemReference
{
    public Guid Id { get; set; }
    public required string Code { get; set; }
    public required string ModelName { get; set; }
    public required string Slug { get; set; }
    public Guid? CategoryId { get; set; }
    public Guid? ProductId { get; set; }
    public decimal Price { get; set; }
    public decimal? AloneExtra { get; set; }
    public bool IsHidden { get; set; }
    public string? PhotosJson { get; set; }
}

public sealed class OfferAssemblyReference
{
    public Guid Id { get; set; }
    public required string Code { get; set; }
    public required string Name { get; set; }
    public string? PublicTitleAr { get; set; }
    public string? PublicTitleEn { get; set; }
    public decimal SalePrice { get; set; }
    public string Status { get; set; } = "Draft";
    public string StockMode { get; set; } = "Reserved";
    public int Copies { get; set; }
    public string? PhotosJson { get; set; }
    public string? PlannedPartsJson { get; set; }
}

public sealed class OfferInventoryUnitReference
{
    public Guid Id { get; set; }
    public Guid StockItemId { get; set; }
    public Guid? ProductId { get; set; }
    public decimal AcquisitionCost { get; set; }
    public required string Status { get; set; }
}

public sealed class OfferAssemblyUnitReference
{
    public Guid AssemblyId { get; set; }
    public Guid UnitId { get; set; }
}

public sealed class StorefrontDbContext(DbContextOptions<StorefrontDbContext> options) : DbContext(options)
{
    public DbSet<StoreSettings> StoreSettings => Set<StoreSettings>();
    public DbSet<Favourite> Favourites => Set<Favourite>();
    public DbSet<CustomerNotification> CustomerNotifications => Set<CustomerNotification>();
    public DbSet<WishlistProductReference> WishlistProducts => Set<WishlistProductReference>();
    public DbSet<WishlistProductImageReference> WishlistProductImages => Set<WishlistProductImageReference>();
    public DbSet<WishlistCategoryReference> WishlistCategories => Set<WishlistCategoryReference>();
    public DbSet<OfferStockItemReference> OfferStockItems => Set<OfferStockItemReference>();
    public DbSet<OfferAssemblyReference> OfferAssemblies => Set<OfferAssemblyReference>();
    public DbSet<OfferInventoryUnitReference> OfferInventoryUnits => Set<OfferInventoryUnitReference>();
    public DbSet<OfferAssemblyUnitReference> OfferAssemblyUnits => Set<OfferAssemblyUnitReference>();
    public DbSet<ContentArticle> ContentArticles => Set<ContentArticle>();
    public DbSet<ContentArticleRevision> ContentArticleRevisions => Set<ContentArticleRevision>();
    public DbSet<ContentFaq> ContentFaqs => Set<ContentFaq>();
    public DbSet<ContentPolicy> ContentPolicies => Set<ContentPolicy>();
    public DbSet<ContentBrandReference> ContentBrands => Set<ContentBrandReference>();
    public DbSet<Offer> Offers => Set<Offer>();
    public DbSet<OfferItem> OfferItems => Set<OfferItem>();
    public DbSet<StoreBanner> StoreBanners => Set<StoreBanner>();
    public DbSet<StorefrontLayoutState> StorefrontLayoutStates => Set<StorefrontLayoutState>();
    public DbSet<StorefrontLayoutRevision> StorefrontLayoutRevisions => Set<StorefrontLayoutRevision>();
    public DbSet<CustomerRequest> CustomerRequests => Set<CustomerRequest>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        CustomerRequestConfiguration.Configure(model);
        CustomerAccountConfiguration.Configure(model);
        model.Entity<WishlistProductReference>(entity =>
        {
            entity.ToTable("products", table => table.ExcludeFromMigrations());
            entity.HasKey(product => product.Id);
            entity.Property(product => product.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(product => product.CategoryId).HasColumnName("category_id");
            entity.Property(product => product.Name).HasColumnName("name");
            entity.Property(product => product.Slug).HasColumnName("slug");
            entity.Property(product => product.Sku).HasColumnName("sku");
            entity.Property(product => product.BasePrice).HasColumnName("base_price");
            entity.Property(product => product.Status).HasColumnName("status");
        });

        model.Entity<WishlistProductImageReference>(entity =>
        {
            entity.ToTable("product_images", table => table.ExcludeFromMigrations());
            entity.HasKey(image => image.Id);
            entity.Property(image => image.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(image => image.ProductId).HasColumnName("product_id");
            entity.Property(image => image.StorageKey).HasColumnName("storage_key");
            entity.Property(image => image.ThumbnailStorageKey).HasColumnName("thumbnail_storage_key");
            entity.Property(image => image.IsPrimary).HasColumnName("is_primary");
        });

        model.Entity<WishlistCategoryReference>(entity =>
        {
            entity.ToTable("categories", table => table.ExcludeFromMigrations());
            entity.HasKey(category => category.Id);
            entity.Property(category => category.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(category => category.Slug).HasColumnName("slug");
        });

        model.Entity<OfferStockItemReference>(entity =>
        {
            entity.ToTable("stock_items", table => table.ExcludeFromMigrations());
            entity.HasKey(item => item.Id);
            entity.Property(item => item.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(item => item.Code).HasColumnName("code");
            entity.Property(item => item.ModelName).HasColumnName("model_name");
            entity.Property(item => item.Slug).HasColumnName("slug");
            entity.Property(item => item.CategoryId).HasColumnName("category_id");
            entity.Property(item => item.ProductId).HasColumnName("product_id");
            entity.Property(item => item.Price).HasColumnName("price");
            entity.Property(item => item.AloneExtra).HasColumnName("alone_extra");
            entity.Property(item => item.IsHidden).HasColumnName("is_hidden");
            entity.Property(item => item.PhotosJson).HasColumnName("photos").HasColumnType("jsonb");
        });

        model.Entity<OfferAssemblyReference>(entity =>
        {
            entity.ToTable("assemblies", table => table.ExcludeFromMigrations());
            entity.HasKey(a => a.Id);
            entity.Property(a => a.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(a => a.Code).HasColumnName("code");
            entity.Property(a => a.Name).HasColumnName("name");
            entity.Property(a => a.PublicTitleAr).HasColumnName("public_title_ar");
            entity.Property(a => a.PublicTitleEn).HasColumnName("public_title_en");
            entity.Property(a => a.SalePrice).HasColumnName("sale_price");
            entity.Property(a => a.Status).HasColumnName("status");
            entity.Property(a => a.StockMode).HasColumnName("stock_mode");
            entity.Property(a => a.Copies).HasColumnName("copies");
            entity.Property(a => a.PhotosJson).HasColumnName("photos").HasColumnType("jsonb");
            entity.Property(a => a.PlannedPartsJson).HasColumnName("planned_parts").HasColumnType("jsonb");
        });

        model.Entity<OfferInventoryUnitReference>(entity =>
        {
            entity.ToTable("inventory_units", table => table.ExcludeFromMigrations());
            entity.HasKey(u => u.Id);
            entity.Property(u => u.Id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(u => u.StockItemId).HasColumnName("stock_item_id");
            entity.Property(u => u.ProductId).HasColumnName("product_id");
            entity.Property(u => u.AcquisitionCost).HasColumnName("acquisition_cost");
            entity.Property(u => u.Status).HasColumnName("status");
        });

        model.Entity<OfferAssemblyUnitReference>(entity =>
        {
            entity.ToTable("assembly_units", table => table.ExcludeFromMigrations());
            entity.HasKey(au => new { au.AssemblyId, au.UnitId });
            entity.Property(au => au.AssemblyId).HasColumnName("assembly_id");
            entity.Property(au => au.UnitId).HasColumnName("unit_id");
        });

        StoreSettingsConfiguration.Configure(model);
        StorefrontLayoutConfiguration.Configure(model);
        ContentModelConfiguration.Configure(model);
        OfferModelConfiguration.Configure(model);
        BannerModelConfiguration.Configure(model);
        model.ExcludeFromAudit(typeof(Favourite), typeof(CustomerNotification), typeof(ContentArticleRevision), typeof(StorefrontLayoutRevision));
        model.ApplySoftDelete();
    }
}
